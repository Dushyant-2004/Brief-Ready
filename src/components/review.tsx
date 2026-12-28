"use client";

import { useState } from "react";
import { Check, ChevronDown, Download, Pencil, Quote, X } from "lucide-react";
import { Button } from "./ui/button";
import { Questionnaire, questionsFor } from "./questionnaire";
import { briefDocument, downloadBrief } from "@/lib/brief-document";
import type {
  AnalysisResult,
  ClarificationQuestion,
  ExtractedRequirement,
} from "@/lib/models";

function Wording({
  item,
  save,
  label,
}: {
  item: ExtractedRequirement;
  save: (text: string) => void;
  label: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  if (!editing)
    return (
      <button
        className="textlink"
        onClick={() => {
          setDraft(item.description);
          setEditing(true);
        }}
      >
        <Pencil size={13} />
        {label}
      </button>
    );
  return (
    <form
      className="mini-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (draft.trim()) {
          save(draft.trim());
          setEditing(false);
        }
      }}
    >
      <label>
        Reviewed wording
        <textarea
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          required
          maxLength={1500}
        />
      </label>
      <div className="actions">
        <Button variant="outline" disabled={!draft.trim()}>
          {item.classification === "confirmed"
            ? "Confirm wording"
            : "Save wording"}
        </Button>
        <button type="button" onClick={() => setEditing(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

const groups = [
  [
    "confirmed",
    "Confirmed Requirements",
    "Details explicitly requested by your client.",
  ],
  [
    "unclear",
    "Needs Clarification",
    "Details mentioned by your client that still need confirmation.",
  ],
  [
    "missing",
    "Missing Decisions",
    "Important information your client has not provided yet.",
  ],
] as const;

function Source({
  result,
  selected,
  select,
}: {
  result: AnalysisResult;
  selected: string;
  select: (id: string) => void;
}) {
  const items = result.requirements.filter((r) => r.evidence);
  const boundaries = [
    ...new Set([
      0,
      result.request.text.length,
      ...items.flatMap((r) => [r.evidence!.start, r.evidence!.end]),
    ]),
  ].sort((a, b) => a - b);
  return (
    <aside className="source">
      <div className="sheet-head">
        <span>
          <Quote size={18} />
          Original client request
        </span>
      </div>
      <blockquote>
        {boundaries.slice(1).map((end, i) => {
          const start = boundaries[i],
            text = result.request.text.slice(start, end);
          const matches = items.filter(
            (r) => r.evidence!.start <= start && r.evidence!.end >= end,
          );
          const item = matches.find((r) => r.id === selected) ?? matches[0];
          return item ? (
            <button
              key={start}
              className={"source-phrase " + item.classification}
              aria-pressed={selected === item.id}
              onClick={() => select(item.id)}
            >
              {text}
            </button>
          ) : (
            text
          );
        })}
      </blockquote>
      <div className="source-note">
        Select a highlighted phrase to review its requirement.
      </div>
    </aside>
  );
}

interface Props {
  initial: AnalysisResult;
  step: number;
  navigate: (step: number) => void;
  reset: () => void;
  notify: (message: string) => void;
}

export function Review({ initial, step, navigate, reset, notify }: Props) {
  const [result, setResult] = useState<AnalysisResult>(() => ({
    ...initial,
    questions: questionsFor(initial),
  }));
  const [selected, setSelected] = useState("");
  const [sourceRequirements, setSourceRequirements] = useState(
    initial.requirements,
  );
  const [current, setCurrent] = useState("");
  const [done, setDone] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const questions = questionsFor(result);
  const [excludedAnswers, setExcludedAnswers] = useState<string[]>([]);
  const excluded = new Set(
    result.questions
      .filter((q) => excludedAnswers.includes(q.id))
      .map((q) => q.requirementId),
  );
  const doc = briefDocument(result, done, excluded);
  const active = result.requirements.filter((r) => !r.rejected);
  function update(id: string, patch: Partial<ExtractedRequirement>) {
    const description = patch.description;
    if (
      description &&
      !result.answers.some((a) =>
        result.questions.some(
          (q) => q.id === a.questionId && q.requirementId === id,
        ),
      )
    ) {
      setSourceRequirements((prev) =>
        prev.map((r) => (r.id === id ? { ...r, description } : r)),
      );
    }
    setResult((prev) => ({
      ...prev,
      requirements: prev.requirements.map((r) =>
        r.id === id ? { ...r, ...patch } : r,
      ),
    }));
    setDone((prev) => prev.filter((v) => v !== id));
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      notify("Copied to clipboard.");
    } catch {
      notify("Clipboard access failed. Select the text to copy manually.");
    }
  }
  function record(q: ClarificationQuestion, text: string, exclude: boolean) {
    if (
      /^(?:decision pending|pending|undecided|tbd|not decided|not sure|unknown)[.!]?$/i.test(
        text,
      )
    )
      text = "";
    setExcludedAnswers((prev) => [
      ...prev.filter((id) => id !== q.id),
      ...(exclude ? [q.id] : []),
    ]);
    setResult((prev) => {
      const answers = prev.answers.filter((a) => a.questionId !== q.id);
      if (text) answers.push({ questionId: q.id, text });
      const related = prev.questions.filter(
        (entry) => entry.requirementId === q.requirementId,
      );
      const complete = related.every((entry) =>
        answers.some((a) => a.questionId === entry.id),
      );
      const original = sourceRequirements.find(
        (r) => r.id === q.requirementId,
      )!;
      const description = related
        .map((entry) => {
          const response = answers.find((a) => a.questionId === entry.id)?.text;
          return response?.startsWith(entry.prompt) ||
            response?.startsWith("Excluded from scope · ") ||
            response === original.description
            ? response
            : entry.prompt + " — " + response;
        })
        .join(" ");
      return {
        ...prev,
        answers,
        requirements: prev.requirements.map((r) =>
          r.id !== q.requirementId
            ? r
            : {
                ...r,
                classification: complete
                  ? "confirmed"
                  : original.classification,
                description: complete ? description : original.description,
                deliverable: false,
              },
        ),
      };
    });
    setDone((prev) => prev.filter((id) => id !== q.requirementId));
    notify(text ? "Client response recorded." : "Decision left open.");
  }
  function selectSource(id: string) {
    setSelected(id);
    requestAnimationFrame(() => document.getElementById("req-" + id)?.focus());
  }
  return (
    <>
      <div hidden={step !== 1} className="stage">
        {initial.summary && (
          <p className="analysis-summary">{initial.summary}</p>
        )}
        <div className="scope-counts">
          {groups.map(([key, name]) => (
            <div key={key}>
              <i className={"dot " + key} />
              <strong>
                {active.filter((r) => r.classification === key).length}
              </strong>
              <span>{name}</span>
            </div>
          ))}
        </div>
        <div className="review-grid">
          <Source result={result} selected={selected} select={selectSource} />
          <section className="review-panel" aria-label="Requirements">
            {groups.map(([key, name, description]) => (
              <section className="group" key={key}>
                <h2>{name}</h2>
                <p>{description}</p>
                {!result.requirements.some((r) => r.classification === key) && (
                  <p className="empty">No items in this section.</p>
                )}
                {result.requirements
                  .filter((r) => r.classification === key)
                  .map((r) => (
                    <article
                      className={"req " + (selected === r.id ? "selected" : "")}
                      key={r.id}
                    >
                      <button
                        className="req-title"
                        id={"req-" + r.id}
                        aria-expanded={selected === r.id}
                        onClick={() => {
                          setSelected(selected === r.id ? "" : r.id);
                          if (selected !== r.id)
                            requestAnimationFrame(() => {
                              const source =
                                document.querySelector<HTMLElement>(
                                  ".source blockquote",
                                );
                              const phrase = source?.querySelector<HTMLElement>(
                                '[aria-pressed="true"]',
                              );
                              if (source && phrase)
                                source.scrollTop +=
                                  phrase.getBoundingClientRect().top -
                                  source.getBoundingClientRect().top -
                                  32;
                            });
                        }}
                      >
                        {r.description}
                        {r.rejected && " · Rejected"}
                        <ChevronDown size={17} />
                      </button>
                      <div hidden={selected !== r.id} className="req-details">
                        <p>
                          {r.reason ||
                            r.impact ||
                            (r.evidence
                              ? "Supported by the highlighted client quotation."
                              : "No direct quotation is available.")}
                        </p>
                        {r.evidence && (
                          <blockquote>“{r.evidence.quote}”</blockquote>
                        )}
                        <div className="actions">
                          <Wording
                            item={r}
                            label="Edit"
                            save={(description) =>
                              update(r.id, { description })
                            }
                          />
                          {r.rejected ? (
                            <Button
                              variant="outline"
                              onClick={() => update(r.id, { rejected: false })}
                            >
                              Restore
                            </Button>
                          ) : (
                            <>
                              {key === "unclear" && (
                                <Button
                                  variant="outline"
                                  onClick={() =>
                                    update(r.id, {
                                      classification: "confirmed",
                                    })
                                  }
                                >
                                  <Check size={16} />
                                  Confirm
                                </Button>
                              )}
                              {key === "missing" && (
                                <Button
                                  variant="outline"
                                  onClick={() => {
                                    setCurrent(
                                      questions.find(
                                        (q) => q.requirementId === r.id,
                                      )?.id ?? "",
                                    );
                                    navigate(2);
                                  }}
                                >
                                  Answer question
                                </Button>
                              )}
                              <Button
                                variant="quiet"
                                onClick={() => update(r.id, { rejected: true })}
                              >
                                <X size={16} />
                                Reject
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    </article>
                  ))}
              </section>
            ))}
            {!!result.exclusions?.length && (
              <section className="group">
                <h2>Explicit exclusions</h2>
                {result.exclusions.map((x) => (
                  <p key={x.id}>
                    {x.description} · “{x.evidence?.quote}”
                  </p>
                ))}
              </section>
            )}
          </section>
        </div>
        <div className="stage-footer">
          <Button onClick={() => navigate(2)}>
            Continue to Client Questions →
          </Button>
        </div>
      </div>
      <div hidden={step !== 2} className="stage">
        <Questionnaire
          result={result}
          excluded={excluded}
          original={sourceRequirements}
          questions={questions}
          current={current}
          select={setCurrent}
          record={record}
          proceed={() => navigate(3)}
          copy={copy}
          deliverable={(r, checked) => update(r.id, { deliverable: checked })}
        />
      </div>
      <div hidden={step !== 3} className="stage final-stage">
        <div className="toolbar">
          <div className="actions">
            <Button
              variant="outline"
              aria-pressed={editing}
              onClick={() => setEditing(!editing)}
            >
              <Pencil size={15} />
              {editing ? "Finish Editing" : "Edit Brief"}
            </Button>
            <Button variant="quiet" onClick={() => copy(doc.text)}>
              Copy Brief
            </Button>
            <Button
              variant="quiet"
              disabled={!doc.listText}
              onClick={() => copy(doc.listText)}
            >
              Copy Checklist
            </Button>
          </div>
          <Button
            disabled={exporting}
            onClick={async () => {
              setExporting(true);
              try {
                await downloadBrief(doc);
              } catch {
                notify("PDF export failed. Please try again.");
              } finally {
                setExporting(false);
              }
            }}
          >
            <Download size={16} />
            {exporting ? "Preparing PDF…" : "Download PDF"}
          </Button>
        </div>
        <article className="brief-paper">
          <div className="eyebrow">
            <b />
            Project brief
          </div>
          {editing ? (
            <label>
              Project title
              <input
                maxLength={120}
                value={result.request.title}
                onChange={(e) =>
                  setResult({
                    ...result,
                    request: { ...result.request, title: e.target.value },
                  })
                }
                onBlur={() => {
                  if (!result.request.title.trim())
                    setResult({
                      ...result,
                      request: {
                        ...result.request,
                        title: initial.request.title,
                      },
                    });
                }}
              />
            </label>
          ) : (
            <h2>{doc.title}</h2>
          )}
          {!active.some((r) => r.classification === "confirmed") && (
            <p>No requirements confirmed yet.</p>
          )}
          {doc.groups.map(([heading, rows]) => (
            <section
              key={heading}
              className={
                heading === "Unresolved decisions" ? "open-decisions" : ""
              }
            >
              <h3>{heading}</h3>
              <ul>
                {rows.map((row) => (
                  <li key={row.id}>
                    {row.description}
                    {editing &&
                      result.requirements.some((r) => r.id === row.id) && (
                        <Wording
                          item={result.requirements.find(
                            (r) => r.id === row.id,
                          )!}
                          label="Edit wording"
                          save={(description) =>
                            update(row.id, { description })
                          }
                        />
                      )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <section>
            <h3>Deliverables checklist</h3>
            {doc.checklist.length ? (
              doc.checklist.map((row) => (
                <label key={row.id} className="checkrow">
                  <input
                    type="checkbox"
                    checked={row.done}
                    onChange={(e) =>
                      setDone(
                        e.target.checked
                          ? [...done, row.id]
                          : done.filter((id) => id !== row.id),
                      )
                    }
                  />
                  {row.description}
                </label>
              ))
            ) : (
              <p>No confirmed deliverables yet.</p>
            )}
          </section>
        </article>
        <div className="toolbar stage-footer">
          <Button variant="outline" onClick={() => navigate(2)}>
            Back to Clarification
          </Button>
          <Button variant="quiet" onClick={reset}>
            Start New Analysis
          </Button>
        </div>
      </div>
    </>
  );
}
