import type {
  AnalysisResult,
  ClarificationAnswer,
  ClarificationQuestion,
  DecisionState,
  DecisionType,
  ExtractedRequirement,
} from "./models";

const work = (r: ExtractedRequirement) =>
  ["feature", "integration", "deliverable"].includes(r.category ?? "");
const sentence = (s: string) =>
  s.charAt(0).toUpperCase() + s.slice(1).replace(/[.!]+$/, "") + ".";
const ambiguous =
  /\?|\b(maybe|might|possibly|pending|undecided|tbd|not sure|not yet|not decided|unknown|uncertain|don[’\x27]t know|unsure|depends?|perhaps|if|unless|tentative|probably|shayad|around|approximately|later)\b/i;

export function optionalFeature(r: ExtractedRequirement) {
  if (r.classification !== "unclear" || (!work(r) && r.category !== "scope"))
    return undefined;
  return r.evidence?.quote.match(
    /^maybe (?:add|include) (.+?)(?: later)?[.!]?$/i,
  )?.[1];
}

export function normalizeQuestion(
  q: ClarificationQuestion,
  r: ExtractedRequirement,
): ClarificationQuestion {
  const binary = /^(?:do|does|is|are|should|can|will|would|must|could)\b/i.test(
    q.prompt,
  );
  const inclusion =
    binary &&
    /\b(include[ds]?|want|need(?:ed)?|require[ds]?|support|able to|offer|add)\b/i.test(
      q.prompt,
    );
  let type: DecisionType = q.type ?? "free_text";
  if (r.conflict) type = "single_choice";
  else if (r.category === "budget")
    type =
      binary && (q.type === "budget_confirmation" || /\d/.test(q.prompt))
        ? "budget_confirmation"
        : "budget";
  else if (r.category === "deadline")
    type =
      binary && /fixed|firm|hard|non.negotiable/i.test(q.prompt)
        ? "deadline_confirmation"
        : /flexib/i.test(q.prompt)
          ? "single_choice"
          : "date";
  else if (r.category === "responsibility" || /^who\b/i.test(q.prompt))
    type =
      binary && /\bclient\b/i.test(q.prompt)
        ? "responsibility_confirmation"
        : "responsibility";
  else if (
    (!q.type || q.type === "feature") &&
    work(r) &&
    inclusion &&
    !/\b(?:not|without|exclude)\b/i.test(q.prompt.split(/\bor\b/i)[0])
  )
    type = "feature";
  else if (!q.type && q.options?.length) type = "single_choice";
  if (
    type === "feature" &&
    ((!work(r) && r.category !== "scope") ||
      (!binary && !/^whether\b/i.test(q.prompt)))
  )
    type = "free_text";
  const optionalSubject = optionalFeature(r);
  // A choice about launch versus a later phase is a scope decision even if the provider mislabeled it.
  if (
    optionalSubject &&
    !r.conflict &&
    (inclusion ||
      /\b(?:at launch|initial launch|defer|later phase)\b/i.test(q.prompt))
  )
    type = "feature";
  const subject = (
    (type === "feature" && optionalSubject) ||
    q.subject ||
    r.description
  )
    .replace(
      /^(?:maybe\s+)?(?:add|include|implement|support|offer|integrate)\s+/i,
      "",
    )
    .replace(/\s+(?:later|at launch)[.!]?$/i, "")
    .replace(/[?.!]+$/, "")
    .trim();
  let prompt = q.prompt;
  if (type === "responsibility" && (binary || /\bor\b/i.test(prompt)))
    prompt =
      "Who will provide the required " +
      (/content|schedules|images|photos/i.test(subject)
        ? "content"
        : "resources") +
      "?";
  if (type === "budget" && binary)
    prompt = "What budget and currency has the client approved?";
  if (type === "single_choice" && !r.conflict && binary)
    prompt = "Which " + subject + " do you prefer?";
  if (type === "multiple_choice" && binary)
    prompt = "Which options should be selected for " + subject + "?";
  if (
    type === "feature" &&
    ((optionalSubject && q.type && q.type !== "feature") || /\bor\b|\bnot\b|without|exclude|[?].*\S/i.test(prompt))
  )
    prompt = "Should the project include " + subject + " at launch?";
  if (type === "date" && binary)
    prompt = "What launch date is the client targeting?";
  if (type === "budget_confirmation" && /\bnot\b|\bor\b/i.test(prompt)) {
    type = "budget";
    prompt = "What budget has the client approved?";
  }
  if (type === "deadline_confirmation" && /\bnot\b|\bor\b/i.test(prompt)) {
    type = "date";
    prompt = "What date has the client approved?";
  }
  if (
    type === "responsibility_confirmation" &&
    /\bnot\b|\bor\b/i.test(prompt)
  ) {
    type = "responsibility";
    prompt = "Who will provide " + subject + "?";
  }
  const options =
    type === "single_choice" &&
    !q.options?.length &&
    r.category === "deadline" &&
    /flexib/i.test(prompt)
      ? ["Fixed deadline", "Flexible deadline"]
      : q.options;
  return { ...q, type, subject, prompt, options };
}

export function questionsFor(result: AnalysisResult) {
  const questions: ClarificationQuestion[] = [];
  for (const r of result.requirements) {
    if (r.rejected) continue;
    const supplied = result.questions.filter((q) => q.requirementId === r.id);
    if (
      r.classification === "confirmed" &&
      !supplied.some((q) => result.answers.some((a) => a.questionId === q.id))
    )
      continue;
    if (!supplied.length) {
      const feature = r.classification === "unclear" && work(r);
      const type =
        r.category === "budget"
          ? "budget"
          : r.category === "deadline"
            ? "date"
            : feature
              ? "feature"
              : "free_text";
      supplied.push({
        id: "review-" + r.id,
        requirementId: r.id,
        type,
        prompt:
          type === "budget"
            ? "What budget and currency has the client approved?"
            : type === "date"
              ? "What date has the client approved?"
              : feature
                ? "Should the project include " +
                  r.description.replace(/[.!?]+$/, "") +
                  "?"
                : "What has the client decided about " +
                  r.description.replace(/[.!?]+$/, "") +
                  "?",
        priority: type === "free_text" ? "medium" : "high",
        reason: r.reason ?? r.impact,
      });
    }
    for (const q of supplied)
      questions.push(q.type && q.subject ? q : normalizeQuestion(q, r));
  }
  const rank = { high: 0, medium: 1, low: 2 };
  const order = new Map(result.questions.map((q, index) => [q.id, index]));
  return questions.sort(
    (a, b) =>
      rank[a.priority] - rank[b.priority] ||
      (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity),
  );
}

export function resolveAnswer(
  q: ClarificationQuestion,
  r: ExtractedRequirement,
  mode: string,
  raw: string,
): ClarificationAnswer {
  const text = raw.trim();
  const { type, subject = r.description } = q;
  const choice =
    mode === "custom" ? text.toLowerCase().replace(/[.!]$/, "") : mode;
  let state: DecisionState = "needs_review";
  let statement: string | undefined;
  let checklist: string | undefined;
  const template = (s?: string) =>
    s && !/[?\n]/.test(s) && !/ — /.test(s) ? s : undefined;
  const affirmative = (s?: string) => {
    const value = template(s);
    return value &&
      !ambiguous.test(value) &&
      !/\b(?:defer(?:red)?|future phase|next phase|excluded|not required|do not|should not|not included)\b/i.test(
        value,
      ) &&
      !value.includes("{value}")
      ? value
      : undefined;
  };
  if (mode === "pending" || !text) state = "pending";
  else if (r.conflict && r.references?.some((e) => e.quote === text)) {
    state = r.negativeOptions?.includes(text) ? "excluded" : "confirmed";
    statement = text;
  } else if (type === "feature") {
    const inclusionAnswer =
      /^(?:yes(?:,? please)?|include at launch)[.!]?$/i.test(choice);
    const exclusionAnswer =
      /^(?:no(?:,? thanks)?|exclude from (?:launch|scope))[.!]?$/i.test(choice);
    const exclusion = sentence(
      subject +
        (/s$/i.test(subject) ? " are" : " is") +
        " excluded from the current scope",
    );
    if (inclusionAnswer) {
      state = "confirmed";
      statement =
        affirmative(q.requirementTemplate) ??
        (/^(build|create|implement|offer|support|include|enable|integrate|develop|add|produce|design|edit|deliver)\b/i.test(
          r.description,
        ) && affirmative(r.description)
          ? sentence(r.description)
          : sentence("Implement " + subject));
      checklist = affirmative(q.checklistTemplate) ?? statement;
    } else if (
      exclusionAnswer ||
      choice === "later" ||
      text.toLowerCase() === exclusion.toLowerCase()
    ) {
      state = choice === "later" ? "deferred" : "excluded";
      statement =
        state === "excluded"
          ? exclusion
          : sentence(subject + " — deferred to a future phase");
    }
  } else if (type?.endsWith("_confirmation")) {
    if (choice === "yes") {
      state = "confirmed";
      statement =
        type === "budget_confirmation"
          ? "Approved maximum budget: " + subject
          : type === "deadline_confirmation"
            ? "Fixed deadline: " + subject
            : "Client supplies " + subject + ".";
    } else if (choice === "no") {
      state = type === "deadline_confirmation" ? "confirmed" : "pending";
      statement =
        type === "deadline_confirmation"
          ? "Timeline is flexible. " + subject + " is not a fixed commitment."
          : type === "responsibility_confirmation"
            ? "The client will not supply " + subject + ". An owner is needed."
            : "Maximum budget requires confirmation.";
    }
  } else if (
    !ambiguous.test(text) &&
    !/^(?:yes|no)[.!]?$|^(?:no[, ]|not\b|none\b|do not\b)|\b(?:not approved|not confirmed|not providing)\b/i.test(
      text,
    ) &&
    !r.conflict
  ) {
    const valid =
      type === "budget"
        ? /\d/.test(text) &&
          /[$€£₹¥]|\b(?:USD|INR|EUR|GBP|JPY|AED|dollars?|rupees?)\b/i.test(text)
        : type === "date"
          ? /^\d{4}-\d\d-\d\d$/.test(text) &&
            Number.isFinite(Date.parse(text)) &&
            new Date(text).toISOString().startsWith(text)
          : type === "numeric"
            ? /^-?\d+(?:\.\d+)?$/.test(text) && Number.isFinite(Number(text))
            : true;
    if (
      valid &&
      (mode !== "multiple_choice" ||
        text.split("\n").every((v) => q.options?.includes(v)))
    ) {
      state = "confirmed";
      const valueStatement = (s?: string) =>
        template(s)?.includes("{value}")
          ? s!.replace("{value}", () => text.replaceAll("\n", ", "))
          : undefined;
      const label =
        type === "budget"
          ? "Budget"
          : type === "date"
            ? "Launch date"
            : subject;
      statement = valueStatement(q.requirementTemplate) ?? label + ": " + text;
      if (work(r)) checklist = valueStatement(q.checklistTemplate);
    }
  }
  return {
    questionId: q.id,
    mode,
    text,
    state,
    statement,
    checklist,
    pending: state === "pending" || state === "needs_review",
    excluded: state === "excluded",
  };
}

// Dependencies refer to requirement IDs. Missing parents and cycles cannot authorize work.
export function reviewedState(result: AnalysisResult): AnalysisResult {
  const byId = new Map(result.requirements.map((r) => [r.id, r]));
  function active(r: ExtractedRequirement, visiting: Set<string>): boolean {
    if (
      visiting.has(r.id) ||
      result.exclusions?.some((x) => x.id === r.blockedBy)
    )
      return false;
    const path = new Set(visiting).add(r.id);
    return (r.dependsOn ?? []).every((id) => {
      const parent = byId.get(id);
      return (
        parent &&
        !parent.rejected &&
        !parent.excluded &&
        !parent.deferred &&
        parent.classification === "confirmed" &&
        active(parent, path)
      );
    });
  }
  const requirements = result.requirements.filter((r) => active(r, new Set()));
  const questions = questionsFor({ ...result, requirements });
  const answers = result.answers.filter((a) =>
    questions.some((q) => q.id === a.questionId),
  );
  const summary = requirements
    .filter(
      (r) =>
        r.classification === "confirmed" &&
        !r.excluded &&
        !r.rejected &&
        !r.deferred,
    )
    .map((r) => r.description)
    .join(" ");
  return { ...result, requirements, questions, answers, summary };
}

export function recordDecision(
  result: AnalysisResult,
  q: ClarificationQuestion,
  source: ExtractedRequirement,
  mode: string,
  text: string,
): AnalysisResult {
  const answer = resolveAnswer(q, source, mode, text);
  const prior = result.answers.find((a) => a.questionId === q.id);
  if (prior)
    answer.history = [
      ...(prior.history ?? []),
      { text: prior.text, mode: prior.mode },
    ];
  const answers = [
    ...result.answers.filter((a) => a.questionId !== q.id),
    answer,
  ];
  const related = result.questions
    .filter((entry) => entry.requirementId === source.id)
    .map((entry) => answers.find((a) => a.questionId === entry.id));
  const complete = related.length > 0 && related.every((a) => a && !a.pending);
  const excluded = related.some((a) => a?.state === "excluded");
  const deferred = related.some((a) => a?.state === "deferred");
  const decision =
    related.find((a) => a?.excluded || a?.state === "deferred") ??
    related.find((a) => a?.checklist) ??
    answer;
  const description = complete || excluded || deferred
    ? (decision.statement ?? source.description)
    : answer.pending && answer.statement
      ? answer.statement
      : source.description;
  const requirements = result.requirements.map((r) => {
    if (r.id !== source.id) return r;
    const note =
      r.reviewNote ??
      (r.generatedWording ||
      (r.checklistWording &&
        r.checklistWording !== prior?.checklist &&
        r.checklistWording !== source.checklistWording)
        ? [r.generatedWording && r.description, r.checklistWording]
            .filter(Boolean)
            .join(" / ")
        : undefined);
    return {
      ...r,
      excluded,
      deferred,
      classification: complete
        ? ("confirmed" as const)
        : source.classification === "missing"
          ? ("missing" as const)
          : ("unclear" as const),
      description,
      pendingDescription: !complete && (excluded || deferred) ? source.description : undefined,
      deliverable:
        (complete && !excluded && !deferred && !!decision.checklist) ||
        !!(complete && source.conflict && source.deliverable && !excluded),
      generatedWording: undefined,
      checklistWording: decision.checklist,
      reviewNote: note,
    };
  });
  return revalidateRestored(result, { ...result, answers, requirements });
}

export function revalidateRestored(
  result: AnalysisResult,
  next: AnalysisResult,
): AnalysisResult {
  const before = new Set(reviewedState(result).requirements.map((r) => r.id));
  for (const restored of reviewedState(next).requirements) {
    if (before.has(restored.id)) continue;
    const questionIds = new Set(
      next.questions
        .filter((entry) => entry.requirementId === restored.id)
        .map((entry) => entry.id),
    );
    if (!next.answers.some((a) => questionIds.has(a.questionId))) continue;
    const label =
      next.questions.find((q) => questionIds.has(q.id))?.subject ??
      "Restored decision";
    next.answers = next.answers.map((a) =>
      questionIds.has(a.questionId)
        ? { ...a, pending: true, state: "needs_review" }
        : a,
    );
    next.requirements = next.requirements.map((r) =>
      r.id === restored.id
        ? {
            ...r,
            reviewNote:
              r.reviewNote ?? (r.generatedWording ? r.description : undefined),
            description: label + " requires confirmation.",
            classification: "unclear",
            excluded: false,
            deferred: false,
            deliverable: false,
          }
        : r,
    );
  }
  return next;
}

// Replay older saved responses against their original evidence before exposing any output.
export function restoreReview(
  result: AnalysisResult,
  sources: ExtractedRequirement[],
): AnalysisResult {
  let next = result;
  for (const old of result.answers.filter((a) => !a.state)) {
    const original = result.questions.find((q) => q.id === old.questionId);
    const source = sources.find((r) => r.id === original?.requirementId);
    if (!original || !source) continue;
    const question = normalizeQuestion(original, source);
    const transcript = old.text.startsWith(original.prompt + " — ")
      ? old.text.slice(original.prompt.length + 3)
      : "";
    const choice = old.excluded
      ? "no"
      : old.text === source.description && question.type === "feature"
        ? "yes"
        : transcript.toLowerCase().replace(/[.!]$/, "");
    const mode = old.pending
      ? "pending"
      : ["yes", "no"].includes(choice)
        ? choice
        : "custom";
    next = {
      ...next,
      questions: next.questions.map((q) =>
        q.id === original.id ? question : q,
      ),
    };
    next = recordDecision(
      next,
      question,
      source,
      mode,
      mode === "custom" ? old.text : mode,
    );
  }
  return next;
}
