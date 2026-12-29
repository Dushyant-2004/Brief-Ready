import { useEffect, useState } from "react";
import type {
  AnalysisResult,
  ClarificationQuestion,
  ExtractedRequirement,
} from "@/lib/models";
import { QUESTIONNAIRE_STORAGE_KEY } from "@/lib/workspace-session";
import { Button } from "./ui/button";

export function questionsFor(result: AnalysisResult) {
  const questions: ClarificationQuestion[] = [];
  for (const q of result.questions) {
    const r = result.requirements.find((item) => item.id === q.requirementId);
    if (
      r &&
      !r.rejected &&
      (r.classification !== "confirmed" ||
        result.answers.some((a) => a.questionId === q.id))
    )
      questions.push(q);
  }
  for (const r of result.requirements) {
    if (
      !r.rejected &&
      r.classification !== "confirmed" &&
      !questions.some((q) => q.requirementId === r.id)
    ) {
      const budget = r.category === "budget";
      const deadline = r.category === "deadline";
      const inclusion =
        r.classification === "unclear" &&
        ["deliverable", "feature", "integration"].includes(r.category ?? "");
      questions.push({
        id: "review-" + r.id,
        requirementId: r.id,
        prompt: budget
          ? "What budget and currency has the client approved?"
          : deadline
            ? "What date has the client confirmed for “" + r.description + "”?"
            : inclusion
              ? "Should the project include “" + r.description + "”?"
              : "What has the client decided about “" + r.description + "”?",
        priority: budget || deadline || inclusion ? "high" : "medium",
        reason: r.reason ?? r.impact,
      });
    }
  }
  const rank = { high: 0, medium: 1, low: 2 };
  return questions.sort((a, b) => rank[a.priority] - rank[b.priority]);
}

const currencies = [
  ["USD", "Dollars ($)"],
  ["INR", "INR (₹)"],
  ["EUR", "Euros (€)"],
  ["GBP", "Pounds (£)"],
  ["JPY", "Yen (¥)"],
  ["AED", "Dirhams (د.إ)"],
] as const;
type Draft = { mode: string; value: string; currency?: string };
function loadDrafts(): Record<string, Draft> {
  if (typeof window === "undefined") return {};
  try {
    const saved = JSON.parse(
      sessionStorage.getItem(QUESTIONNAIRE_STORAGE_KEY) ?? "null",
    );
    return saved && typeof saved === "object" && !Array.isArray(saved)
      ? (saved as Record<string, Draft>)
      : {};
  } catch {
    return {};
  }
}
interface Props {
  result: AnalysisResult;
  questions: ClarificationQuestion[];
  current: string;
  select: (id: string) => void;
  record: (
    q: ClarificationQuestion,
    text: string,
    exclude: boolean,
    custom: boolean,
  ) => void;
  excluded: Set<string>;
  proceed: () => void;
  copy: (text: string) => void;
  original: ExtractedRequirement[];
  draftVersion: Record<string, number>;
  deliverable: (r: ExtractedRequirement, checked: boolean) => void;
}

export function Questionnaire({
  result,
  questions,
  current,
  select,
  record,
  excluded,
  proceed,
  copy,
  deliverable,
  original,
  draftVersion,
}: Props) {
  const [drafts, setDrafts] = useState<Record<string, Draft>>(loadDrafts);
  const [all, setAll] = useState(false);
  const [openCurrencyFor, setOpenCurrencyFor] = useState<string | null>(null);
  useEffect(() => {
    try {
      sessionStorage.setItem(
        QUESTIONNAIRE_STORAGE_KEY,
        JSON.stringify(drafts),
      );
    } catch {
      // Storage can be unavailable in private or restricted contexts.
    }
  }, [drafts]);
  const index = Math.max(
    0,
    questions.findIndex((q) => q.id === current),
  );
  const q = questions[index];
  const r = result.requirements.find((item) => item.id === q?.requirementId);
  const answer = result.answers.find((a) => a.questionId === q?.id);
  const answered = questions.filter((q) =>
    result.answers.some((a) => a.questionId === q.id && !a.pending),
  ).length;
  const draftKey = q?.id + "/" + (draftVersion[q?.requirementId] ?? 0);
  const currencyOpen = openCurrencyFor === draftKey;
  const draft = drafts[draftKey] ?? {
    mode: answer
      ? answer.pending && !answer.text
        ? "pending"
        : "custom"
      : "",
    value: answer?.text ?? "",
  };
  function change(mode: string, value: string, currency = draft.currency) {
    setDrafts((prev) => ({ ...prev, [draftKey]: { mode, value, currency } }));
  }
  const binary = /^(?:do|does|is|are|should|can|will|would|must|could)\b/i.test(
    q?.prompt ?? "",
  );
  const date =
    !binary &&
    /\b(?:what date|calendar date|when|which date|by what date)\b/i.test(
      q?.prompt ?? "",
    );
  const money = !binary && r?.category === "budget";
  const source = original.find((item) => item.id === r?.id);
  const subject = source?.description ?? "";
  const inclusion =
    binary &&
    source?.classification === "unclear" &&
    ["deliverable", "feature", "integration"].includes(source.category ?? "") &&
    /^(should|do|does|is|are|will|would)\b/i.test(q.prompt) &&
    /\b(include|included|want|need(?:ed)?|require(?:d)?|support|able to|offer)\b/i.test(
      q.prompt,
    ) &&
    !/\b(not|without|exclude|or)\b/i.test(q.prompt);
  const choices: [string, string][] = binary
    ? [
        ["yes", inclusion ? "Include in scope · " + subject : "Yes"],
        ["no", inclusion ? "Exclude from scope · " + subject : "No"],
      ]
    : r?.category === "responsibility" && /^who\b/i.test(q?.prompt ?? "")
      ? [
          ["Client team", "Client team"],
          ["Project team", "Project team"],
          ["Shared responsibility", "Shared responsibility"],
        ]
      : /flexib/i.test(q?.prompt ?? "")
        ? [
            ["Fixed deadline", "Fixed deadline"],
            ["Flexible deadline", "Flexible deadline"],
          ]
        : [];
  const options =
    r?.conflict && r.references?.length
      ? r.references.map((e) => [e.quote, e.quote])
      : !binary && q?.options?.length
        ? q.options.map((v) => [v, v])
        : choices;
  function responseText() {
    if (draft.mode === "pending") return "";
    if (draft.mode === "amount")
      return draft.value + " " + (draft.currency ?? "").trim();
    const mode =
      draft.mode === "custom" &&
      inclusion &&
      /^(yes|no)[.!]?$/i.test(draft.value.trim())
        ? draft.value.trim().toLowerCase().replace(/[.!]/g, "")
        : draft.mode;
    if (mode !== "yes" && mode !== "no") return draft.value.trim();
    if (inclusion)
      return mode === "yes" ? subject : "Excluded from scope · " + subject;
    return q.prompt + " — " + (draft.mode === "yes" ? "Yes." : "No.");
  }
  const response = responseText();
  const saved = Boolean(
    answer &&
      (draft.mode === "pending"
        ? answer.pending && !answer.text
        : answer.text === response),
  );
  const next = () =>
    index < questions.length - 1 ? select(questions[index + 1].id) : proceed();
  return (
    <section className="questionnaire">
      <div className="toolbar">
        <strong>
          {answered} answered · {questions.length - answered} pending
        </strong>
        <div className="actions">
          <Button
            variant="quiet"
            disabled={answered === questions.length}
            onClick={() =>
              copy(
                "Pending Client Decisions\n" +
                  questions
                    .filter(
                      (q) =>
                        !result.answers.some(
                          (a) => a.questionId === q.id && !a.pending,
                        ),
                    )
                    .map((q, i) => i + 1 + ". " + q.prompt)
                    .join("\n"),
              )
            }
          >
            Copy All Questions
          </Button>
          <Button
            variant="outline"
            disabled={!q}
            aria-expanded={all}
            onClick={() => setAll(!all)}
          >
            View All Questions
          </Button>
        </div>
      </div>
      {all && (
        <ol className="question-index">
          {questions.map((entry, i) => (
            <li key={entry.id}>
              <button
                onClick={() => {
                  select(entry.id);
                  setAll(false);
                }}
              >
                {i + 1}. {entry.prompt} ·{" "}
                {result.answers.some(
                  (a) => a.questionId === entry.id && !a.pending,
                )
                  ? "Answered"
                  : "Pending"}
              </button>
            </li>
          ))}
        </ol>
      )}
      {q && r ? (
        <form
          className="question-page"
          key={q.id}
          onSubmit={(e) => {
            e.preventDefault();
            if (response || draft.mode === "pending")
              record(
                q,
                response,
                (inclusion &&
                  (response.startsWith("Excluded from scope · ") ||
                    (draft.mode === "custom" &&
                      /^(?:no\b|exclude\b|not required\b|do not include\b)/i.test(
                        response,
                      )))) ||
                  Boolean(r.negativeOptions?.includes(response)),
                draft.mode === "custom",
              );
          }}
        >
          <div className="toolbar">
            <strong>
              Question {index + 1} of {questions.length}
            </strong>
            <span className="priority">{q.priority} priority</span>
          </div>
          <progress
            aria-label="Question position"
            value={index + 1}
            max={questions.length}
          />
          <h2 aria-live="polite">{q.prompt}</h2>
          <p>
            {q.reason ||
              r.reason ||
              r.impact ||
              "This decision defines what belongs in the agreed project scope."}
          </p>
          {(r.references ?? (r.evidence ? [r.evidence] : [])).map((e) => (
            <blockquote key={e.start}>“{e.quote}”</blockquote>
          ))}
          <fieldset>
            <legend>Client response</legend>
            {[
              ...options,
              ["pending", "Decision pending"],
              ...(date ? [["date", "Enter a date"]] : []),
              ...(money ? [["amount", "Enter amount and currency"]] : []),
              ["custom", "Enter a custom response"],
            ].map(([mode, label]) => (
              <label key={mode} className="answer-option">
                <input
                  type="radio"
                  name="response"
                  checked={draft.mode === mode}
                  onChange={() =>
                    change(
                      mode,
                      ["custom", "amount", "date"].includes(mode) ? "" : mode,
                    )
                  }
                />
                {label}
              </label>
            ))}
          </fieldset>
          {["custom", "amount", "date"].includes(draft.mode) && (
            <div className="answer-field">
              <label htmlFor="client-value">Client’s answer</label>
              {draft.mode === "date" ? (
                <input
                  id="client-value"
                  type="date"
                  required
                  value={draft.value}
                  onChange={(e) => change("date", e.target.value)}
                />
              ) : draft.mode === "amount" ? (
                <>
                  <span className="amount-fields">
                    <button
                      type="button"
                      className="currency-trigger"
                      aria-label="Currency"
                      aria-haspopup="listbox"
                      aria-expanded={currencyOpen}
                      aria-controls="currency-options"
                      onClick={() =>
                        setOpenCurrencyFor((open) =>
                          open === draftKey ? null : draftKey,
                        )
                      }
                    >
                      <span>
                        {currencies.find(
                          ([code]) => code === draft.currency,
                        )?.[1] ?? "Select currency"}
                      </span>
                      <span aria-hidden="true">▾</span>
                    </button>
                    <input
                      id="client-value"
                      aria-label="Budget amount"
                      type="number"
                      min="0"
                      step="any"
                      required
                      value={draft.value}
                      onChange={(e) => change("amount", e.target.value)}
                    />
                  </span>
                  {currencyOpen && (
                    <div
                      id="currency-options"
                      className="currency-menu"
                      role="listbox"
                      aria-label="Currency options"
                      onKeyDown={(e) => {
                        if (e.key === "Escape") setOpenCurrencyFor(null);
                      }}
                    >
                      {currencies.map(([code, label]) => (
                        <button
                          key={code}
                          type="button"
                          role="option"
                          aria-selected={draft.currency === code}
                          onClick={() => {
                            change("amount", draft.value, code);
                            setOpenCurrencyFor(null);
                          }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <textarea
                  id="client-value"
                  required
                  maxLength={1500}
                  value={draft.value}
                  onChange={(e) => change("custom", e.target.value)}
                />
              )}
            </div>
          )}
          <div className="actions">
            <Button
              disabled={
                saved ||
                !draft.mode ||
                !draft.value.trim() ||
                (draft.mode === "amount" && !draft.currency?.trim())
              }
            >
              Record Client Response
            </Button>
            <Button type="button" variant="quiet" onClick={next}>
              Skip for now
            </Button>
          </div>
          {answer && (
            <p className="recorded">
              Recorded · {answer.text || "Decision pending"}
            </p>
          )}
          {answer &&
            r.classification === "confirmed" &&
            !excluded.has(r.id) && (
              <label className="checkrow">
                <input
                  type="checkbox"
                  checked={r.deliverable}
                  onChange={(e) => deliverable(r, e.target.checked)}
                />
                Include as a deliverable
              </label>
            )}
        </form>
      ) : (
        <div className="question-page">
          <h2>No client questions remain</h2>
          <p>Your reviewed scope is ready for the brief.</p>
        </div>
      )}
      <div className="toolbar stage-footer">
        <div className="actions">
          <Button
            variant="outline"
            disabled={!index}
            onClick={() => select(questions[index - 1].id)}
          >
            Previous
          </Button>
          <Button
            variant={saved ? "primary" : "outline"}
            disabled={index >= questions.length - 1}
            onClick={next}
          >
            Next
          </Button>
        </div>
        <Button
          variant={
            !q || (saved && index === questions.length - 1)
              ? "primary"
              : "outline"
          }
          onClick={proceed}
        >
          Continue to Final Brief →
        </Button>
      </div>
    </section>
  );
}
