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

const MAX_OUTPUT_TOKENS = 4096;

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

function evidenceFor(input: string, rawQuote: string): SourceEvidence | undefined {
  const quote = rawQuote.trim();
  if (!quote) return undefined;
  const start = input.indexOf(quote);
  if (start < 0) return undefined;
  return { quote, start, end: start + quote.length };
}

// Check the containing clause because a short quote can omit a condition or negation.
function commitmentContext(request: string, evidence: SourceEvidence) {
  const before = request.slice(0, evidence.start).split(/[.!?;\n]/).at(-1) ?? "";
  const after = /[.!?;]\s*$/.test(evidence.quote)
    ? ""
    : request.slice(evidence.end).match(/^[^.!?;\n]*[.!?]?/)?.[0] ?? "";
  const clause = (before + evidence.quote + after).trim();
  const lead = before + evidence.quote;
  const tentative = /\b(?:maybe|perhaps|might|could|possibly|optional|considering|tentative|nice to have|would like to explore|thinking about|if|unless|depending|subject to|provided that|not sure|undecided|not decided|still open|to be determined)\b/i;
  const uncertain = tentative.test(lead) || /\?|\b(?:if|unless|depending|subject to|provided that|is optional|is tentative|is undecided|is still open)\b/i.test(clause)
    || /^(?:can|could|would|is it possible|is there a way)\b/i.test(clause);
  const prefix = before.split(/\b(?:and|but)\b/i).at(-1) ?? "";
  const excluded = /\b(?:without|exclude|omit|no(?! later| earlier| more than| less than)|(?:do not|don['’]t|must not|won['’]t) (?:include|add|build|implement|support|need|want))\b/i.test(prefix + evidence.quote)
    || /^\s*(?:is|are)\s+(?:excluded|out of scope|not required)\b/i.test(after);
  return { clause, uncertain, excluded };
}

function providerErrorCode(error: unknown) {
  if (!(error instanceof APIError) || !error.error || typeof error.error !== "object")
    return undefined;
  const body = error.error as { code?: unknown; error?: { code?: unknown } };
  const code = body.error?.code ?? body.code;
  return typeof code === "string" ? code : undefined;
}

function isSchemaValidationFailure(error: unknown) {
  return (
    error instanceof APIError &&
    error.status === 400 &&
    providerErrorCode(error) === "json_validate_failed"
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

async function requestProviderAnalysis(
  clientRequest: string,
): Promise<ProviderAnalysis> {
  const config = readGroqConfig();
  if (!config)
    throw new AnalysisError(
      503,
      "AI analysis is not configured yet. Please try again later.",
    );
  const groq = createGroqClient(config);
  const userPrompt = buildUserPrompt(clientRequest);
  let retryWithJsonObject = false;
  let tokenBudget = MAX_OUTPUT_TOKENS;

  for (let attempt = 0; attempt < 2; attempt++) {
    let completion;
    try {
      completion = await groq.chat.completions.create({
        model: config.model,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content:
              attempt === 0
                ? userPrompt
                : `${userPrompt}\n\nReturn concise JSON matching the schema exactly.${retryWithJsonObject ? "\nSchema: " + JSON.stringify(providerAnalysisJsonSchema) : ""}`,
          },
        ],
        response_format: retryWithJsonObject ? { type: "json_object" } : {
          type: "json_schema",
          json_schema: {
            name: "briefready_analysis",
            strict: true,
            schema: providerAnalysisJsonSchema,
          },
        },
        temperature: 0,
        max_completion_tokens: tokenBudget,
        reasoning_effort: "low",
      });
    } catch (error) {
      if (isSchemaValidationFailure(error)) {
        if (attempt === 0) {
          retryWithJsonObject = true;
          continue;
        }
        throw new AnalysisError(502, "The AI service could not process this request. Please try again.");
      }
      throw mapProviderError(error);
    }

    const choice = completion.choices[0];
    if (choice?.finish_reason === "length") {
      if (attempt === 0) {
        tokenBudget = MAX_OUTPUT_TOKENS * 2;
        continue;
      }
      throw new AnalysisError(
        502,
        "The AI response was incomplete. Please try again.",
      );
    }
    const content = choice?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      if (attempt === 0) continue;
      throw new AnalysisError(
        502,
        "The AI service returned an unreadable response. Please try again.",
      );
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      if (attempt === 0) continue;
      throw new AnalysisError(
        502,
        "The AI service returned an unreadable response. Please try again.",
      );
    }
    const validated = providerAnalysisSchema.safeParse(parsed);
    if (!validated.success) {
      if (attempt === 0) continue;
      throw new AnalysisError(
        502,
        "The AI service returned an unexpected response. Please try again.",
      );
    }
    return validated.data;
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
      if (input.providerId) providerIds.set(input.providerId, existing);
      return;
    }
    const prefix =
      input.classification === "missing"
        ? "m"
        : input.classification === "unclear"
          ? "u"
          : "r";
    const samePrefix = requirements.filter(
      (r) => r.id.startsWith(prefix),
    ).length;
    const id = `${prefix}${samePrefix + 1}`;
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

  const deliverableCategories = new Set(["deliverable", "feature", "integration"]);

  const exclusions: NonNullable<AnalysisResult["exclusions"]> = [];
  const exclusionKeys = new Set<string>();

  for (const item of provider.confirmedRequirements) {
    const evidence = evidenceFor(clientRequest, item.sourceQuote);
    if (!evidence) continue;
    const { clause, uncertain, excluded } = commitmentContext(clientRequest, evidence);
    if (!uncertain && excluded) {
      if (!provider.exclusions.some(x => x.sourceQuote && clause.includes(x.sourceQuote))) {
        const description = clause.trim();
        if (!exclusionKeys.has(dedupeKey(description))) {
          exclusionKeys.add(dedupeKey(description));
          exclusions.push({ id: 'x' + (exclusions.length + 1), description, evidence });
        }
      }
      continue;
    }
    addRequirement({
      providerId: item.id,
      description: item.description,
      classification: uncertain ? "unclear" : "confirmed",
      ...(uncertain ? { reason: "The source raises a possibility or condition that needs client confirmation." } : {}),
      evidence: uncertain ? evidenceFor(clientRequest, clause.trim()) ?? evidence : evidence,
      category: item.category,
      deliverable: deliverableCategories.has(item.category),
    });
  }

  for (const item of provider.unclearRequirements) {
    const evidence = evidenceFor(clientRequest, item.sourceQuote);
    if (!evidence) continue;
    addRequirement({
      providerId: item.id,
      description: item.description,
      classification: "unclear",
      evidence,
      category: item.category,
      deliverable: deliverableCategories.has(item.category),
      reason: cleanText(item.reason) || undefined,
    });
  }

  for (const item of provider.missingInformation) {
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
  for (const item of provider.contradictions) {
    const description = cleanText(item.description);
    if (!description) continue;
    const evidence = item.sourceQuotes
      .map((quote) => evidenceFor(clientRequest, quote))
      .filter((entry): entry is SourceEvidence => Boolean(entry));
    if (!evidence.length) continue;
    addRequirement({
      providerId: item.id,
      description,
      classification: "unclear",
      evidence: evidence[0],
      category: "other",
      deliverable: false,
      reason:
        cleanText(item.reason) || "Conflicting statements require confirmation.",
    });
    contradictions.push({
      id: `ct${contradictions.length + 1}`,
      description,
      evidence,
    });
  }

  for (const item of provider.exclusions) {
    const description = cleanText(item.description);
    const evidence = evidenceFor(clientRequest, item.sourceQuote);
    if (!description || !evidence) continue;
    const key = dedupeKey(description);
    if (exclusionKeys.has(key)) continue;
    exclusionKeys.add(key);
    exclusions.push({
      id: `x${exclusions.length + 1}`,
      description,
      evidence,
    });
  }

  const questions: AnalysisResult["questions"] = [];
  const questionKeys = new Set<string>();
  for (const item of provider.clarificationQuestions) {
    const prompt = cleanText(item.question);
    if (!prompt) continue;
    const key = dedupeKey(prompt);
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
      priority: item.priority,
    });
  }

  const title = cleanText(provider.projectTitle).slice(0, 120) || "Project request";
  const summary = cleanText(provider.summary);
  return analysisResultSchema.parse({
    request: { id: "ai-request", title, text: clientRequest },
    ...(summary ? { summary } : {}),
    requirements,
    questions,
    answers: [],
    ...(exclusions.length ? { exclusions } : {}),
    ...(contradictions.length ? { contradictions } : {}),
  });
}

export async function analyseRequest(clientRequest: string): Promise<AnalysisResult> {
  const provider = await requestProviderAnalysis(clientRequest);
  return buildAnalysisResult(clientRequest, provider);
}
