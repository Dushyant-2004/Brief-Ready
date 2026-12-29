import { useEffect, useState } from "react";
import type {
  AnalysisResult,
  ClarificationQuestion,
  ExtractedRequirement,
} from "@/lib/models";
import { QUESTIONNAIRE_STORAGE_KEY } from "@/lib/workspace-session";
import { Button } from "./ui/button";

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
  record: (q: ClarificationQuestion, text: string, mode: string) => void;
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
      sessionStorage.setItem(QUESTIONNAIRE_STORAGE_KEY, JSON.stringify(drafts));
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
        : (answer.mode ?? "custom")
      : "",
    value: answer?.text ?? "",
  };
  function change(mode: string, value: string, currency = draft.currency) {
    setDrafts((prev) => ({ ...prev, [draftKey]: { mode, value, currency } }));
  }
  const type = q?.type;
  const inclusion = type === "feature";
  const binary = inclusion || type?.endsWith("_confirmation");
  const date = type === "date";
  const money = type === "budget";
  const subject =
    original.find((item) => item.id === r?.id)?.description ?? q?.subject;
  const choices = binary
    ? [
        ["yes", inclusion ? "Include in scope · " + subject : "Yes"],
        ["no", inclusion ? "Exclude from scope · " + subject : "No"],
        ...(inclusion ? [["later", "Decide later"]] : []),
      ]
    : type === "responsibility"
      ? ["Client team", "Project team", "Shared responsibility"].map((v) => [
          v,
          v,
        ])
      : [];
  const options = r?.conflict
    ? (r.references ?? []).map((e) => [e.quote, e.quote])
    : type === "multiple_choice"
      ? []
      : !binary && q?.options?.length
        ? q.options.map((v) => [v, v])
        : choices;
  const response =
    draft.mode === "pending"
      ? ""
      : draft.mode === "amount"
        ? draft.value + " " + (draft.currency ?? "")
        : draft.value.trim();
  const saved = Boolean(
    answer &&
    (draft.mode === "pending"
      ? answer.pending && !answer.text
      : answer.text === response &&
        answer.mode === draft.mode &&
        !(
          answer.pending &&
          answer.statement &&
          answer.state === "needs_review"
        )),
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
              record(q, response, draft.mode);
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
            {type === "multiple_choice" &&
              q.options?.map((option) => {
                const selected =
                  draft.mode === "multiple_choice"
                    ? draft.value.split("\n")
                    : [];
                return (
                  <label className="answer-option" key={option}>
                    <input
                      type="checkbox"
                      checked={selected.includes(option)}
                      onChange={(e) =>
                        change(
                          "multiple_choice",
                          (e.target.checked
                            ? [...selected, option]
                            : selected.filter((v) => v !== option)
                          ).join("\n"),
                        )
                      }
                    />
                    {option}
                  </label>
                );
              })}
            {[
              ...options,
              ...(type === "numeric" ? [["numeric", "Enter a number"]] : []),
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
                      ["custom", "amount", "date", "numeric"].includes(mode)
                        ? ""
                        : mode,
                    )
                  }
                />
                {inclusion && (mode === "yes" || mode === "no") && (
                  <span aria-hidden="true">
                    {mode === "yes" ? "Yes, " : "No, "}
                  </span>
                )}
                {label}
              </label>
            ))}
          </fieldset>
          {["custom", "amount", "date", "numeric"].includes(draft.mode) && (
            <div className="answer-field">
              <label htmlFor="client-value">Client’s answer</label>
              {draft.mode === "date" || draft.mode === "numeric" ? (
                <input
                  id="client-value"
                  type={draft.mode === "date" ? "date" : "number"}
                  required
                  value={draft.value}
                  onChange={(e) => change(draft.mode, e.target.value)}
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
            <div className="recorded">
              Recorded · {answer.text || "Decision pending"}
              {answer.state === "needs_review" && " · Needs review"}
              {!!answer.history?.length && (
                <details>
                  <summary>Response history</summary>
                  {answer.history.map((a, i) => (
                    <p key={i}>{a.text || "Decision pending"}</p>
                  ))}
                </details>
              )}
            </div>
          )}
          {answer &&
            r.classification === "confirmed" &&
            !excluded.has(r.id) &&
            !r.deferred && (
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
