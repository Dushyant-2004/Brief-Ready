import {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  APIUserAbortError,
  RateLimitError,
} from "groq-sdk";
import type {
  AnalysisResult,
  ExtractedRequirement,
  SourceEvidence,
} from "@/lib/models";
import {
  analysisResultSchema,
  providerAnalysisJsonSchema,
  providerAnalysisSchema,
  type ProviderAnalysis,
} from "./analysis-schema";
import { createGroqClient, readGroqConfig } from "./groq";
import { SYSTEM_PROMPT, buildUserPrompt } from "./prompts";

const MAX_ATTEMPTS = 3;
// gpt-oss spends part of max_completion_tokens on reasoning; 4096 often truncates
// realistic analyses, which strict JSON mode reports as json_validate_failed.
const TOKEN_BUDGETS = [8192, 12_288, 16_384];

export class AnalysisError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "AnalysisError";
  }
}

const cleanText = (value: string) => value.replace(/\s+/g, " ").trim();
const dedupeKey = (value: string) => cleanText(value).toLowerCase();

function evidenceFor(
  input: string,
  rawQuote: string,
): SourceEvidence | undefined {
  const quote = rawQuote.trim();
  if (!quote) return undefined;
  const start = input.indexOf(quote);
  if (start < 0) return undefined;
  return { quote, start, end: start + quote.length };
}

// Check the containing clause because a short quote can omit a condition or negation.
function commitmentContext(request: string, evidence: SourceEvidence) {
  const boundaries = /[!?;।\n]|(?<!\d)\.|\.(?!\d)/g;
  let clauseStart = 0;
  let clauseEnd = request.length;
  for (const match of request.matchAll(boundaries)) {
    if (match.index < evidence.start) clauseStart = match.index + 1;
    else if (match.index >= evidence.end - 1) {
      clauseEnd = match.index + 1;
      break;
    }
  }
  const before = request.slice(clauseStart, evidence.start);
  const after = request.slice(evidence.end, clauseEnd);
  const clause = request.slice(clauseStart, clauseEnd).trim();
  const lead = before + evidence.quote;
  const tentative =
    /\b(?:maybe|perhaps|might|could|possibly|optional|considering|tentative|nice to have|would like to explore|thinking about|if|unless|depending|subject to|provided that|not sure|undecided|not decided|still open|to be determined)\b/i;
  const preference =
    /\b(?:around|approximately|roughly|about to spend|prefer(?:red)?|ideally|hopefully|aiming|(?<!no )later(?! than)|eventually|next phase|shayad)\b/i;
  const uncertain =
    preference.test(lead) ||
    /^\s*(?:is preferred|later|eventually|in a future phase)\b/i.test(after) ||
    tentative.test(lead) ||
    /\?|\b(?:if|unless|depending|subject to|provided that|is optional|is tentative|is undecided|is still open)\b/i.test(
      clause,
    ) ||
    /^(?:can|could|would|is it possible|is there a way)\b/i.test(clause);
  const prefix =
    before
      .split(/\b(?:but|and (?=(?:we|i|also need|include|add|implement)\b))\b/i)
      .at(-1) ?? "";
  const excluded =
    /\b(?:without|exclude|omit|no(?! later| earlier| more than| less than)|(?:do not|don['’]t|must not|won['’]t) (?:include|add|build|implement|support|need|want))\b/i.test(
      prefix + evidence.quote,
    ) ||
    /^\s*(?:is|are)\s+(?:excluded|out of scope|not required)\b/i.test(after);
  const start = request.indexOf(clause, clauseStart);
  return {
    clause,
    uncertain,
    excluded,
    context: { quote: clause, start, end: start + clause.length },
  };
}

function providerErrorCode(error: unknown) {
  if (
    !(error instanceof APIError) ||
    !error.error ||
    typeof error.error !== "object"
  )
    return undefined;
  const body = error.error as { code?: unknown; error?: { code?: unknown } };
  const code = body.error?.code ?? body.code;
  return typeof code === "string" ? code : undefined;
}

function providerErrorMessage(error: unknown) {
  if (!(error instanceof APIError)) return "";
  const body = error.error;
  if (body && typeof body === "object") {
    const nested = body as { message?: unknown; error?: { message?: unknown } };
    const message = nested.error?.message ?? nested.message;
    if (typeof message === "string") return message;
  }
  return error.message;
}

function isSchemaValidationFailure(error: unknown) {
  if (!(error instanceof APIError) || error.status !== 400) return false;
  return (
    providerErrorCode(error) === "json_validate_failed" ||
    /generated json does not match|schema validation/i.test(
      providerErrorMessage(error),
    )
  );
}

function mapProviderError(error: unknown): AnalysisError {
  if (error instanceof AnalysisError) return error;
  if (
    error instanceof APIConnectionTimeoutError ||
    error instanceof APIUserAbortError ||
    (error instanceof Error && /timeout|aborted/i.test(error.name))
  )
    return new AnalysisError(
      504,
      "The AI analysis timed out. Please try again.",
    );
  if (
    error instanceof RateLimitError ||
    (error instanceof APIError && error.status === 429)
  )
    return new AnalysisError(
      429,
      "Too many analysis requests right now. Please wait a moment and try again.",
    );
  if (error instanceof APIConnectionError)
    return new AnalysisError(
      503,
      "Could not reach the AI service. Please try again in a moment.",
    );
  if (error instanceof APIError) {
    if (error.status === 401 || error.status === 403)
      return new AnalysisError(
        503,
        "AI analysis is not configured correctly. Please try again later.",
      );
    if (
      error.status === 404 ||
      (error.status === 400 && /model/i.test(JSON.stringify(error.error ?? "")))
    )
      return new AnalysisError(
        503,
        "The configured AI model is unavailable. Please try again later.",
      );
    if (error.status === 400)
      return new AnalysisError(
        502,
        "The AI service could not process this request. Please try again.",
      );
    if (error.status && error.status >= 500)
      return new AnalysisError(
        503,
        "The AI service is temporarily unavailable. Please try again in a moment.",
      );
  }
  return new AnalysisError(
    502,
    "The AI service returned an unexpected response. Please try again.",
  );
}

function parseProviderContent(content: unknown): ProviderAnalysis {
  if (typeof content !== "string" || !content.trim())
    throw new AnalysisError(502, "The AI service returned an unreadable response. Please try again.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new AnalysisError(502, "The AI service returned an unreadable response. Please try again.");
  }
  const result = providerAnalysisSchema.safeParse(parsed);
  const invalid = () => new AnalysisError(502, "The AI service returned an unexpected response. Please try again.");
  if (!result.success) throw invalid();
  const sections = Object.entries(result.data).filter(([, value]) => Array.isArray(value));
  const raw = parsed as Record<string, unknown>;
  if (!sections.some(([key]) => key !== "clarificationQuestions" && Object.hasOwn(raw, key)))
    throw invalid();
  for (const [key, rows] of sections) {
    const supplied = raw[key];
    if (supplied !== undefined && (!Array.isArray(supplied) || supplied.length !== rows.length))
      throw invalid();
  }
  return result.data;
}

async function requestGeminiAnalysis(clientRequest: string, apiKey: string, signal: AbortSignal) {
  const base = process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta/openai";
  const timeout = AbortSignal.timeout(25_000);
  try {
    const response = await fetch(base + "/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.any([signal, timeout]),
      body: JSON.stringify({
        model: process.env.GEMINI_MODEL?.trim() || "gemini-3.1-flash-lite",
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: buildUserPrompt(clientRequest) },
        ],
        response_format: {
          type: "json_schema",
          json_schema: { name: "briefready_analysis", strict: true, schema: providerAnalysisJsonSchema },
        },
        max_tokens: 8192,
      }),
    });
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 429)
        throw new AnalysisError(429, "Too many analysis requests right now. Please wait a moment and try again.");
      if (response.status === 504 || response.status === 408)
        throw new AnalysisError(504, "The AI analysis timed out. Please try again.");
      throw new AnalysisError(503, "The AI service is temporarily unavailable. Please try again in a moment.");
    }
    const choice = (await response.json())?.choices?.[0];
    if (choice?.finish_reason === "content_filter" || choice?.message?.refusal)
      throw new AnalysisError(422, "The AI service declined this request.");
    if (choice?.finish_reason !== "stop")
      throw new AnalysisError(502, "The AI response was incomplete. Please try again.");
    return parseProviderContent(choice.message?.content);
  } catch (error) {
    if (timeout.aborted || signal.aborted)
      throw new AnalysisError(504, "The AI analysis timed out. Please try again.");
    throw mapProviderError(error);
  }
}

async function requestGroqAnalysis(
  clientRequest: string,
  signal: AbortSignal,
): Promise<ProviderAnalysis> {
  const config = readGroqConfig();
  if (!config)
    throw new AnalysisError(
      503,
      "AI analysis is not configured yet. Please try again later.",
    );
  const groq = createGroqClient(config);
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(config.timeoutMs)]);
  const userPrompt = buildUserPrompt(clientRequest);

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const lastAttempt = attempt === MAX_ATTEMPTS - 1;
    const useJsonObject = lastAttempt;
    const canRetry = attempt < MAX_ATTEMPTS - 1;
    let completion;
    try {
      completion = await groq.chat.completions.create({
        model: config.model,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content: useJsonObject
              ? `${userPrompt}\n\nReturn concise JSON matching the schema exactly.\nSchema: ${JSON.stringify(providerAnalysisJsonSchema)}`
              : attempt === 0
                ? userPrompt
                : `${userPrompt}\n\nKeep the JSON concise and return only the required fields.`,
          },
        ],
        response_format: useJsonObject
          ? { type: "json_object" }
          : {
              type: "json_schema",
              json_schema: {
                name: "briefready_analysis",
                strict: true,
                schema: providerAnalysisJsonSchema,
              },
            },
        temperature: 0,
        max_completion_tokens: TOKEN_BUDGETS[attempt],
        reasoning_effort: "low",
      }, { signal: deadline });
    } catch (error) {
      if (isSchemaValidationFailure(error)) {
        if (canRetry) continue;
        throw new AnalysisError(
          502,
          "The AI service could not process this request. Please try again.",
        );
      }
      throw mapProviderError(error);
    }

    const choice = completion?.choices?.[0];
    if (String(choice?.finish_reason) === "content_filter")
      throw new AnalysisError(422, "The AI service declined this request.");
    if (choice?.finish_reason === "length") {
      if (canRetry) continue;
      throw new AnalysisError(
        502,
        "The AI response was incomplete. Please try again.",
      );
    }
    try {
      return parseProviderContent(choice?.message?.content);
    } catch (error) {
      if (canRetry) continue;
      throw error;
    }
  }
  throw new AnalysisError(
    502,
    "The AI service returned an unexpected response. Please try again.",
  );
}

export function buildAnalysisResult(
  clientRequest: string,
  provider: ProviderAnalysis,
): AnalysisResult {
  const requirements: ExtractedRequirement[] = [];
  const byDescription = new Map<string, string>();
  const providerIds = new Map<string, string>();

  const counts = { r: 0, u: 0, m: 0 };
  function addRequirement(input: {
    providerId: string;
    description: string;
    classification: "confirmed" | "unclear" | "missing";
    evidence?: SourceEvidence;
    category: ExtractedRequirement["category"];
    deliverable: boolean;
    reason?: string;
    impact?: string;
  }) {
    const description = cleanText(input.description);
    if (!description) return;
    const key = dedupeKey(description);
    const existing = byDescription.get(key);
    if (existing) {
      const prior = requirements.find((r) => r.id === existing)!;
      if (
        input.evidence &&
        prior.evidence &&
        !(prior.references ?? [prior.evidence]).some(
          (e) =>
            e.start === input.evidence!.start && e.end === input.evidence!.end,
        )
      ) {
        prior.references = [
          ...(prior.references ?? [prior.evidence]),
          input.evidence,
        ];
      }
      if (input.classification === "unclear") prior.classification = "unclear";
      if (input.providerId) providerIds.set(input.providerId, existing);
      return;
    }
    const prefix =
      input.classification === "missing"
        ? "m"
        : input.classification === "unclear"
          ? "u"
          : "r";
    const id = prefix + ++counts[prefix];
    const requirement: ExtractedRequirement = {
      id,
      description,
      classification: input.classification,
      deliverable: input.deliverable,
      ...(input.evidence ? { evidence: input.evidence } : {}),
      ...(input.category ? { category: input.category } : {}),
      ...(input.reason ? { reason: input.reason } : {}),
      ...(input.impact ? { impact: input.impact } : {}),
    };
    requirements.push(requirement);
    byDescription.set(key, id);
    if (input.providerId) providerIds.set(input.providerId, id);
  }

  const deliverableCategories = new Set([
    "deliverable",
    "feature",
    "integration",
  ]);

  const exclusions: NonNullable<AnalysisResult["exclusions"]> = [];
  const exclusionKeys = new Set<string>();
  let exclusionCount = 0;

  function uniqueEvidence(raw: string, occurrence?: number | null) {
    const match = evidenceFor(clientRequest, raw);
    if (!match) return;
    if (!occurrence)
      return clientRequest.indexOf(match.quote, match.start + 1) < 0
        ? match
        : undefined;
    let start = match.start;
    for (let i = 1; i < occurrence; i++) {
      start = clientRequest.indexOf(match.quote, start + match.quote.length);
      if (start < 0) return;
    }
    return { quote: match.quote, start, end: start + match.quote.length };
  }
  for (const item of [
    ...provider.confirmedRequirements,
    ...provider.unclearRequirements,
  ]) {
    const evidence = uniqueEvidence(item.sourceQuote, item.sourceOccurrence);
    if (!evidence) continue;
    const { clause, uncertain, excluded, context } = commitmentContext(
      clientRequest,
      evidence,
    );
    const proposed = "reason" in item;
    if (!uncertain && excluded) {
      const split = evidence.quote.match(
        /^((?:(?:we|i) (?:need|want)|build|create|design|develop|implement|include)\b.+?)\s+(without\b.+)$/i,
      );
      if (split && !proposed) {
        addRequirement({
          providerId: item.id,
          description: split[1],
          classification: "confirmed",
          evidence: {
            quote: split[1],
            start: evidence.start,
            end: evidence.start + split[1].length,
          },
          category: item.category,
          deliverable: deliverableCategories.has(item.category),
        });
      }
      if (
        !provider.exclusions.some(
          (x) => x.sourceQuote && clause.includes(x.sourceQuote),
        )
      ) {
        const description = split?.[2] ?? clause;
        const key = dedupeKey(description);
        if (!exclusionKeys.has(key)) {
          exclusionKeys.add(key);
          exclusions.push({
            id: "x" + ++exclusionCount,
            description,
            evidence: split
              ? {
                  quote: description,
                  start: evidence.end - description.length,
                  end: evidence.end,
                }
              : context,
          });
        }
      }
      continue;
    }
    const preserveValue =
      /[\d₹$€£]/.test(evidence.quote + item.description) ||
      ["deadline", "budget", "milestone"].includes(item.category);
    addRequirement({
      providerId: item.id,
      description: preserveValue ? (uncertain ? clause : evidence.quote) : item.description,
      classification: proposed || uncertain ? "unclear" : "confirmed",
      reason:
        proposed && typeof item.reason === "string"
          ? cleanText(item.reason)
          : uncertain
            ? "The source raises a possibility or condition that needs client confirmation."
            : undefined,
      evidence: uncertain && !proposed ? context : evidence,
      category: item.category,
      deliverable: deliverableCategories.has(item.category),
    });
  }

  // Recover explicit optional additions that a provider omitted from its extraction.
  for (const match of clientRequest.matchAll(/(?:^|(?<=[.!?;।\n]))[^\S\n]*(maybe\s+(?:add|include)\s+)/gi)) {
    const end = match.index + match[0].length;
    const { context } = commitmentContext(clientRequest, {
      start: end - match[1].length, end, quote: match[1],
    });
    if (!context.quote.slice(match[1].length).replace(/[.!?;।]/g, "").trim()) continue;
    if (requirements.some(r => (r.references ?? (r.evidence ? [r.evidence] : []))
      .some(e => e.start < context.end && e.end > context.start))) continue;
    addRequirement({
      providerId: "",
      description: context.quote,
      classification: "unclear",
      evidence: context,
      category: "feature",
      deliverable: true,
      reason: "The client presented this addition as optional.",
    });
  }

  for (const item of provider.missingInformation) {
    if (
      item.category === "budget" &&
      /^(?:(?:approved|fixed|total|project|confirmed) )*budget(?: amount| range)?[.?]?$/i.test(
        item.description.trim(),
      ) &&
      requirements.some(
        (r) =>
          r.category === "budget" &&
          r.classification === "confirmed" &&
          /\d/.test(r.evidence?.quote ?? ""),
      )
    )
      continue;
    addRequirement({
      providerId: item.id,
      description: item.description,
      classification: "missing",
      category: item.category,
      deliverable: false,
      impact: cleanText(item.impact) || undefined,
    });
  }

  const contradictions: NonNullable<AnalysisResult["contradictions"]> = [];
  const conflicts = [...provider.contradictions];
  const positiveSubject =
    /^(?:(?:we|i)\s+)?(?:need|require|include|add|support|enable)\s+(.+?)[.!]?$/i;
  const negativeSubject =
    /^(?:(?:we|i)\s+)?(?:do not include|do not add|exclude|omit|no|without)\s+(.+?)[.!]?$/i;
  for (const negative of [
    ...provider.exclusions,
    ...exclusions.map((x) => ({ sourceQuote: x.description })),
  ]) {
    const subject = negative.sourceQuote.trim().match(negativeSubject)?.[1];
    if (!subject) continue;
    for (const r of requirements) {
      const quote = r.evidence?.quote;
      if (
        !quote ||
        r.classification !== "confirmed" ||
        positiveSubject.exec(quote)?.[1]?.toLowerCase() !==
          subject.toLowerCase()
      )
        continue;
      if (!conflicts.some((c) => c.sourceQuotes.includes(negative.sourceQuote)))
        conflicts.push({
          id: "",
          description: "Confirm whether to include " + subject + ".",
          sourceQuotes: [quote, negative.sourceQuote],
          reason: "The request both includes and excludes the same work.",
        });
    }
  }
  const decisions = new Map<string, ExtractedRequirement[]>();
  for (const r of requirements) {
    if (
      r.classification !== "confirmed" ||
      !r.evidence ||
      !["deadline", "budget"].includes(r.category ?? "")
    )
      continue;
    const template = dedupeKey(r.evidence.quote)
      .replace(
        /\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b|\d[\d,./-]*/gi,
        "#",
      )
      .replace(/^(?:actually|instead)[, ]+/i, "");
    if (!template.includes("#")) continue;
    const key = r.category + template;
    decisions.set(key, [...(decisions.get(key) ?? []), r]);
  }
  for (const rows of decisions.values()) {
    const quotes = [...new Set(rows.map((r) => r.evidence!.quote))];
    if (
      quotes.length < 2 ||
      conflicts.some((c) =>
        c.sourceQuotes.some((q) =>
          quotes.some((v) => v.includes(q) || q.includes(v)),
        ),
      )
    )
      continue;
    conflicts.push({
      id: "",
      description:
        "Conflicting " +
        rows[0].category +
        " statements: " +
        quotes.join(" / "),
      sourceQuotes: quotes,
      reason:
        "The same project decision has different stated values. Confirm which value applies.",
    });
  }
  for (const item of conflicts) {
    const description = cleanText(item.description);
    if (!description) continue;
    const evidence = [...new Set(item.sourceQuotes)]
      .map((q) => uniqueEvidence(q))
      .filter((entry): entry is SourceEvidence => Boolean(entry));
    if (evidence.length < 2) continue;
    const overlaps = (ref?: SourceEvidence) =>
      ref && evidence.some((e) => e.start < ref.end && e.end > ref.start);
    const category = /\bbudget\b/i.test(description)
      ? "budget"
      : /\b(?:deadline|launch date)\b/i.test(description)
        ? "deadline"
        : (requirements.find((r) => overlaps(r.evidence))?.category ?? "other");
    const negativeOptions = evidence
      .filter((e) => commitmentContext(clientRequest, e).excluded)
      .map((e) => e.quote);
    for (let i = requirements.length - 1; i >= 0; i--) {
      const row = requirements[i];
      const valueDecision = category === "budget" || category === "deadline";
      const sameDecision =
        !valueDecision ||
        row.category === category ||
        (row.evidence && evidence.some((e) => e.quote === row.evidence?.quote));
      if (sameDecision && overlaps(row.evidence)) {
        byDescription.delete(dedupeKey(requirements[i].description));
        requirements.splice(i, 1);
      }
    }
    for (let i = exclusions.length - 1; i >= 0; i--) {
      if (overlaps(exclusions[i].evidence)) exclusions.splice(i, 1);
    }
    addRequirement({
      providerId: item.id,
      description,
      classification: "unclear",
      evidence: evidence[0],
      category,
      deliverable: deliverableCategories.has(category),
      reason:
        cleanText(item.reason) ||
        "Conflicting statements require confirmation.",
    });
    const conflict = requirements.find(
      (r) => r.id === byDescription.get(dedupeKey(description)),
    );
    if (conflict) {
      conflict.references = evidence;
      conflict.conflict = true;
      conflict.negativeOptions = negativeOptions;
    }
    contradictions.push({
      id: `ct${contradictions.length + 1}`,
      description,
      evidence,
    });
  }

  for (const item of provider.exclusions) {
    const description = cleanText(item.description);
    const evidence = uniqueEvidence(item.sourceQuote, item.sourceOccurrence);
    if (
      !description ||
      !evidence ||
      contradictions.some((c) =>
        c.evidence?.some(
          (e) => e.start < evidence.end && e.end > evidence.start,
        ),
      )
    )
      continue;
    const key = dedupeKey(description);
    if (exclusionKeys.has(key)) continue;
    exclusionKeys.add(key);
    exclusions.push({
      id: "x" + ++exclusionCount,
      description,
      evidence,
    });
  }

  const questions: AnalysisResult["questions"] = [];
  const questionKeys = new Set<string>();
  for (const item of provider.clarificationQuestions) {
    const prompt = cleanText(item.question);
    if (!prompt) continue;
    const key = dedupeKey(prompt).replace(/[?.!]+$/g, "");
    if (questionKeys.has(key)) continue;
    const requirementId = providerIds.get(item.relatedRequirementId);
    if (!requirementId) continue;
    const target = requirements.find((r) => r.id === requirementId);
    if (!target || target.classification === "confirmed") continue;
    questionKeys.add(key);
    questions.push({
      id: `q${questions.length + 1}`,
      requirementId,
      prompt,
      priority: target.conflict ? "high" : item.priority,
      options: [
        ...new Set(
          item.options
            .map(cleanText)
            .filter((v) => v && clientRequest.includes(v)),
        ),
      ].slice(0, 5),
      reason: cleanText(item.reason),
    });
  }

  for (const conflict of requirements.filter((r) => r.conflict)) {
    if (!questions.some((q) => q.requirementId === conflict.id))
      questions.push({
        id: "q" + (questions.length + 1),
        requirementId: conflict.id,
        priority: "high",
        prompt:
          "Which statement should govern the brief? " +
          conflict.references!.map((e) => e.quote).join(" / "),
        reason: conflict.reason,
      });
  }
  const title =
    cleanText(provider.projectTitle).slice(0, 120) || "Project request";
  const summary = requirements
    .filter((r) => r.classification === "confirmed")
    .map((r) => r.evidence?.quote)
    .join(" ");
  const result = analysisResultSchema.parse({
    request: { id: "ai-request", title, text: clientRequest },
    ...(summary ? { summary } : {}),
    requirements,
    questions,
    answers: [],
    ...(exclusions.length ? { exclusions } : {}),
    ...(contradictions.length ? { contradictions } : {}),
  });
  const references = [
    ...requirements.flatMap(
      (r) => r.references ?? (r.evidence ? [r.evidence] : []),
    ),
    ...exclusions.flatMap((x) => (x.evidence ? [x.evidence] : [])),
  ];
  if (
    references.some(
      (e) => e.start < 0 || clientRequest.slice(e.start, e.end) !== e.quote,
    ) ||
    requirements.some(
      (r) => (r.classification === "missing") === Boolean(r.evidence),
    ) ||
    questions.some(
      (q) =>
        !requirements.some(
          (r) => r.id === q.requirementId && r.classification !== "confirmed",
        ),
    )
  )
    throw new AnalysisError(
      502,
      "The analysis contained invalid source references. Please try again.",
    );
  return result;
}

export async function analyseRequest(
  clientRequest: string,
  signal: AbortSignal,
): Promise<AnalysisResult> {
  try {
    return buildAnalysisResult(clientRequest, await requestGroqAnalysis(clientRequest, signal));
  } catch (error) {
    const key = process.env.GEMINI_API_KEY?.trim() || process.env.Gemini_API_Key?.trim();
    if (!key || signal.aborted || !(error instanceof AnalysisError) || error.status === 422)
      throw error;
    return buildAnalysisResult(clientRequest, await requestGeminiAnalysis(clientRequest, key, signal));
  }
}
