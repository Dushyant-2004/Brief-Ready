"use client";

import { useState } from "react";
import { Check, ClipboardCopy, FileText, Pencil, Quote } from "lucide-react";
import { Button } from "./ui/button";
import type { AnalysisResult, ExtractedRequirement } from "@/lib/models";
import { output } from "@/lib/analysis";

interface Props {
  initial: AnalysisResult;
  notify: (message: string) => void;
}
function Copy({
  label,
  value,
  notify,
}: {
  label: string;
  value: string;
  notify: Props["notify"];
}) {
  return (
    <Button
      variant="outline"
      disabled={!value}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          notify(label + " copied.");
        } catch {
          notify(
            "Clipboard access failed. Select the output and copy it manually.",
          );
        }
      }}
    >
      <ClipboardCopy size={15} />
      Copy {label.toLowerCase()}
    </Button>
  );
}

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

export function Review({ initial, notify }: Props) {
  const [result, setResult] = useState(initial);
  const [selected, setSelected] = useState(initial.requirements[0]?.id ?? "");
  const [tab, setTab] = useState("Requirements");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [done, setDone] = useState<string[]>([]);
  const item = result.requirements.find((r) => r.id === selected);
  const evidence = item?.evidence;
  const { brief, checklist } = output(result, done);
  const briefText = brief.items.length
    ? [brief.title, ...brief.items.map((row) => "• " + row.description)].join(
        "\n",
      )
    : "";
  const listText = checklist
    .map((row) => (row.done ? "[x] " : "[ ] ") + row.description)
    .join("\n");
  function update(id: string, patch: Partial<ExtractedRequirement>) {
    setResult((prev) => ({
      ...prev,
      requirements: prev.requirements.map((r) =>
        r.id === id ? { ...r, ...patch } : r,
      ),
    }));
    setDone((prev) => prev.filter((value) => value !== id));
  }
  function edit(id: string, description: string) {
    update(id, { description });
    notify("Reviewed wording saved.");
  }
  return (
    <div className="review-grid">
      <aside className="source">
        <div className="sheet-head">
          <span>
            <Quote size={16} />
            Original request
          </span>
          <small>SOURCE</small>
        </div>
        <blockquote>
          {evidence ? (
            <>
              {result.request.text.slice(0, evidence.start)}
              <mark>{evidence.quote}</mark>
              {result.request.text.slice(evidence.end)}
            </>
          ) : (
            result.request.text
          )}
        </blockquote>
        <div className="source-note">
          {evidence
            ? "Highlighted source for the selected requirement."
            : "This detail has no direct source quote."}
        </div>
      </aside>
      <section className="review-panel" aria-label="Review analysis">
        <nav aria-label="Review sections" className="tabs">
          {["Requirements", "Questions", "Brief & checklist"].map((name) => (
            <button
              key={name}
              aria-pressed={tab === name}
              onClick={() => setTab(name)}
            >
              {name}
            </button>
          ))}
        </nav>
        <div hidden={tab !== "Requirements"}>
          {(["confirmed", "unclear", "missing"] as const).map((category) => (
            <section className="group" key={category}>
              <h3>
                <i className={"dot " + category} />
                {category === "missing"
                  ? "Missing information"
                  : category + " requirements"}
              </h3>
              {result.requirements.filter((r) => r.classification === category)
                .length === 0 && <p>No items in this section.</p>}
              {result.requirements
                .filter((r) => r.classification === category)
                .map((r) => (
                  <article
                    key={r.id}
                    className={"req " + (r.id === selected ? "selected" : "")}
                  >
                    <button
                      className="req-title"
                      aria-pressed={selected === r.id}
                      onClick={() => setSelected(r.id)}
                    >
                      {r.description}
                    </button>
                    {r.id === selected && r.evidence && (
                      <div className="mobile-quote">
                        Source · “{r.evidence.quote}”
                      </div>
                    )}
                    {r.rejected && <small>Rejected</small>}
                    {r.reason && <small>{r.reason}</small>}
                    {r.impact && <small>{r.impact}</small>}
                    <div className="actions compact">
                      <Wording
                        item={r}
                        label="Edit"
                        save={(text) => edit(r.id, text)}
                      />
                      {r.rejected ? (
                        <button
                          onClick={() => update(r.id, { rejected: false })}
                        >
                          Restore
                        </button>
                      ) : (
                        <>
                          {category === "unclear" && (
                            <button
                              onClick={() =>
                                update(r.id, { classification: "confirmed" })
                              }
                            >
                              Confirm
                            </button>
                          )}
                          {category === "missing" && (
                            <button
                              onClick={() => {
                                setSelected(r.id);
                                setTab("Questions");
                                document
                                  .getElementById("answer-" + r.id)
                                  ?.focus();
                                requestAnimationFrame(() =>
                                  document
                                    .getElementById("answer-" + r.id)
                                    ?.focus(),
                                );
                              }}
                            >
                              Answer
                            </button>
                          )}
                          <button
                            onClick={() => update(r.id, { rejected: true })}
                          >
                            Reject
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                ))}
            </section>
          ))}
          {result.exclusions && result.exclusions.length > 0 && (
            <section className="group">
              <h3>Explicit exclusions</h3>
              {result.exclusions.map((exclusion) => (
                <article className="req" key={exclusion.id}>
                  <p>{exclusion.description}</p>
                  {exclusion.evidence && (
                    <small>Source · “{exclusion.evidence.quote}”</small>
                  )}
                </article>
              ))}
            </section>
          )}
        </div>
        <div hidden={tab !== "Questions"} className="group">
          <h3>Client questions</h3>
          <p>
            Record each answer as a complete scope statement, then confirm it
            for the brief.
          </p>
          {result.questions
            .filter((q) => {
              const requirement = result.requirements.find(
                (r) => r.id === q.requirementId,
              );
              return requirement && !requirement.rejected;
            })
            .map((q) => {
              const answer = result.answers.find((a) => a.questionId === q.id);
              const target = result.requirements.find(
                (r) => r.id === q.requirementId,
              )!;
              const draft = drafts[q.id] ?? answer?.text ?? "";
              return (
                <form
                  className="question"
                  key={q.id}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const text = draft.trim();
                    if (!text) return;
                    setResult((prev) => ({
                      ...prev,
                      answers: [
                        ...prev.answers.filter((a) => a.questionId !== q.id),
                        { questionId: q.id, text },
                      ],
                      requirements: prev.requirements.map((r) =>
                        r.id === q.requirementId
                          ? {
                              ...r,
                              description: text,
                              classification: "confirmed",
                              deliverable:
                                initial.requirements.find(
                                  (orig) => orig.id === r.id,
                                )?.classification === "unclear"
                                  ? false
                                  : r.deliverable,
                            }
                          : r,
                      ),
                    }));
                    setDone((prev) =>
                      prev.filter((id) => id !== q.requirementId),
                    );
                    notify("Answer confirmed in the project brief.");
                  }}
                >
                  <span className="kicker">
                    {q.priority} priority
                    {target.classification === "confirmed" ? " · Resolved" : ""}
                  </span>
                  <label htmlFor={"answer-" + q.requirementId}>
                    {q.prompt}
                  </label>
                  <textarea
                    id={"answer-" + q.requirementId}
                    value={draft}
                    maxLength={1500}
                    onFocus={() => setSelected(q.requirementId)}
                    onChange={(e) =>
                      setDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))
                    }
                  />
                  <Button variant="outline" disabled={!draft.trim()}>
                    <Check size={14} />
                    Confirm answer
                  </Button>
                  {answer && (
                    <label className="checkrow">
                      <input
                        type="checkbox"
                        checked={target.deliverable}
                        onChange={(e) =>
                          update(target.id, { deliverable: e.target.checked })
                        }
                      />
                      Include as a deliverable
                    </label>
                  )}
                </form>
              );
            })}
          <Copy
            label="Questions"
            value={result.questions
              .filter((q) => {
                const r = result.requirements.find(
                  (r) => r.id === q.requirementId,
                );
                return r && !r.rejected && r.classification !== "confirmed";
              })
              .map((q) => q.priority.toUpperCase() + " — " + q.prompt)
              .join("\n")}
            notify={notify}
          />
        </div>
        <div hidden={tab !== "Brief & checklist"} className="group">
          <div className="kicker">
            <FileText size={14} />
            Confirmed scope
          </div>
          <h3>{brief.title}</h3>
          {brief.items.length ? (
            brief.items.map((row) => (
              <div className="output-line" key={row.id}>
                <p>{row.description}</p>
                <Wording
                  item={result.requirements.find((r) => r.id === row.id)!}
                  label="Edit brief item"
                  save={(text) => edit(row.id, text)}
                />
              </div>
            ))
          ) : (
            <p>Confirm a requirement to start the brief.</p>
          )}
          <Copy label="Brief" value={briefText} notify={notify} />
          <hr />
          <h3>Deliverables checklist</h3>
          {checklist.length ? (
            checklist.map((row) => (
              <label className="checkrow" key={row.id}>
                <input
                  type="checkbox"
                  checked={row.done}
                  onChange={(e) =>
                    setDone((prev) =>
                      e.target.checked
                        ? [...prev, row.id]
                        : prev.filter((id) => id !== row.id),
                    )
                  }
                />
                {row.description}
              </label>
            ))
          ) : (
            <p>No confirmed deliverables yet.</p>
          )}
          <div className="actions">
            <Copy label="Checklist" value={listText} notify={notify} />
            <Copy
              label="Complete brief"
              value={
                briefText &&
                [briefText, listText && "Deliverables checklist\n" + listText]
                  .filter(Boolean)
                  .join("\n\n")
              }
              notify={notify}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
