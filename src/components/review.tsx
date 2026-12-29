"use client";

import { useEffect, useState } from "react";
import { Check, ChevronDown, Download, Pencil, Quote, X } from "lucide-react";
import { Button } from "./ui/button";
import { Questionnaire, questionsFor } from "./questionnaire";
import {
  briefDocument,
  downloadBrief,
  sectionHeadings,
} from "@/lib/brief-document";
import { REVIEW_STORAGE_KEY } from "@/lib/workspace-session";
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
  const items = result.requirements.flatMap((r) =>
    (r.references ?? (r.evidence ? [r.evidence] : [])).map((evidence) => ({
      ...r,
      evidence,
    })),
  );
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

type SavedReview = {
  requestText: string;
  result: AnalysisResult;
  selected: string;
  sourceRequirements: ExtractedRequirement[];
  draftVersion: Record<string, number>;
  current: string;
  done: string[];
  editing: boolean;
  includePending: boolean;
  snapshot: {
    result: AnalysisResult;
    done: string[];
    source: ExtractedRequirement[];
  } | null;
  manualCategory: string;
  manualText: string;
};

function loadReview(initial: AnalysisResult): SavedReview | null {
  if (typeof window === "undefined") return null;
  try {
    const saved = JSON.parse(
      sessionStorage.getItem(REVIEW_STORAGE_KEY) ?? "null",
    ) as Partial<SavedReview> | null;
    if (!saved || saved.requestText !== initial.request.text) return null;
    if (
      !saved.result ||
      !Array.isArray(saved.result.requirements) ||
      !Array.isArray(saved.sourceRequirements) ||
      !Array.isArray(saved.done)
    )
      return null;
    return saved as SavedReview;
  } catch {
    return null;
  }
}

export function Review({ initial, step, navigate, reset, notify }: Props) {
  const [saved] = useState<SavedReview | null>(() => loadReview(initial));
  const [result, setResult] = useState<AnalysisResult>(
    () =>
      saved?.result ?? {
        ...initial,
        questions: questionsFor(initial),
      },
  );
  const [selected, setSelected] = useState(saved?.selected ?? "");
  const [sourceRequirements, setSourceRequirements] = useState(
    saved?.sourceRequirements ?? initial.requirements,
  );
  const [draftVersion, setDraftVersion] = useState<Record<string, number>>(
    saved?.draftVersion ?? {},
  );
  const [current, setCurrent] = useState(saved?.current ?? "");
  const [done, setDone] = useState<string[]>(saved?.done ?? []);
  const [editing, setEditing] = useState(saved?.editing ?? false);
  const [exporting, setExporting] = useState(false);
  const [includePending, setIncludePending] = useState(
    saved?.includePending ?? true,
  );
  const [snapshot, setSnapshot] = useState<{
    result: AnalysisResult;
    done: string[];
    source: ExtractedRequirement[];
  } | null>(saved?.snapshot ?? null);
  const [manualCategory, setManualCategory] = useState(
    saved?.manualCategory ?? "scope",
  );
  const [manualText, setManualText] = useState(saved?.manualText ?? "");
  useEffect(() => {
    try {
      sessionStorage.setItem(
        REVIEW_STORAGE_KEY,
        JSON.stringify({
          requestText: initial.request.text,
          result,
          selected,
          sourceRequirements,
          draftVersion,
          current,
          done,
          editing,
          includePending,
          snapshot,
          manualCategory,
          manualText,
        } satisfies SavedReview),
      );
    } catch {
      // Storage can be unavailable in private or restricted contexts.
    }
  }, [
    initial.request.text,
    result,
    selected,
    sourceRequirements,
    draftVersion,
    current,
    done,
    editing,
    includePending,
    snapshot,
    manualCategory,
    manualText,
  ]);
  if (editing && step !== 3) {
    setEditing(false);
    setSnapshot(null);
  }
  const questions = questionsFor(result);
  const excluded = new Set(
    result.requirements.filter((r) => r.excluded).map((r) => r.id),
  );
  const doc = briefDocument(result, done);
  const active = result.requirements.filter((r) => !r.rejected);
  function update(id: string, patch: Partial<ExtractedRequirement>) {
    const item = result.requirements.find((r) => r.id === id);
    if (patch.description && item) {
      patch = {
        generatedWording: item.generatedWording ?? item.description,
        checklistWording: undefined,
        ...patch,
      };
    }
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
      answers:
        patch.classification === "confirmed"
          ? prev.answers.filter(
              (a) =>
                !prev.questions.some(
                  (q) => q.id === a.questionId && q.requirementId === id,
                ),
            )
          : prev.answers,
      requirements: prev.requirements.map((r) =>
        r.id === id ? { ...r, ...patch } : r,
      ),
    }));
    if (patch.description || patch.rejected || patch.deliverable === false)
      setDone((prev) => prev.filter((v) => v !== id));
  }
  function reopen(item: ExtractedRequirement) {
    const baseline = sourceRequirements.find((r) => r.id === item.id) ?? item;
    const reopened: ExtractedRequirement = {
      ...item,
      description: baseline.description,
      excluded: false,
      classification:
        baseline.classification === "missing" ? "missing" : "unclear",
      checklistWording: undefined,
    };
    setSourceRequirements((prev) =>
      prev.map((r) => (r.id === item.id ? reopened : r)),
    );
    setResult((prev) => {
      const related = prev.questions.filter((q) => q.requirementId === item.id);
      const requirements = prev.requirements.map((r) =>
        r.id === item.id ? reopened : r,
      );
      const answers = prev.answers.filter(
        (a) => !related.some((q) => q.id === a.questionId),
      );
      const next = { ...prev, requirements, answers };
      return {
        ...next,
        questions: related.length
          ? prev.questions
          : [
              ...prev.questions,
              ...questionsFor(next).filter((q) => q.requirementId === item.id),
            ],
      };
    });
    setDone((prev) => prev.filter((id) => id !== item.id));
    setDraftVersion((prev) => ({
      ...prev,
      [item.id]: (prev[item.id] ?? 0) + 1,
    }));
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      notify("Copied to clipboard.");
    } catch {
      notify("Clipboard access failed. Select the text to copy manually.");
    }
  }
  function record(
    q: ClarificationQuestion,
    text: string,
    exclude: boolean,
    custom: boolean,
  ) {
    const requirement = sourceRequirements.find(
      (r) => r.id === q.requirementId,
    )!;
    const pending =
      !text ||
      (custom &&
        (text.includes("?") ||
          (requirement.category === "budget" && !/\d/.test(text)) ||
          /\b(?:maybe|might|possibly|later|pending|undecided|tbd|not decided|not sure|not yet|not now|unsure|possibly|depending|up to|unknown|depends|perhaps|approximately|around|if|unless|tentative|probably|shayad)\b/i.test(
            text,
          )));
    setResult((prev) => {
      const answers = prev.answers.filter((a) => a.questionId !== q.id);
      if (text || pending)
        answers.push({ questionId: q.id, text, excluded: exclude, pending });
      const related = prev.questions.filter(
        (entry) => entry.requirementId === q.requirementId,
      );
      const complete = related.every((entry) =>
        answers.some((a) => a.questionId === entry.id && !a.pending),
      );
      const original = requirement;
      const description = related
        .map((entry) => {
          const response = answers.find((a) => a.questionId === entry.id)?.text;
          if (!response) return "";
          if (
            response.startsWith(entry.prompt) ||
            response.startsWith("Excluded from scope · ") ||
            response === original.description
          )
            return response;
          if (related.length > 1) return entry.prompt + " — " + response;
          if (original.conflict) return response;
          const label =
            original.classification === "missing"
              ? original.description
              : (sectionHeadings[original.category ?? ""] ?? "Client decision");
          return label + " — " + response;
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
                generatedWording: undefined,
                checklistWording: undefined,
                excluded:
                  complete &&
                  related.some((entry) =>
                    answers.some(
                      (a) => a.questionId === entry.id && a.excluded,
                    ),
                  ),
                deliverable: original.deliverable,
              },
        ),
      };
    });
    setDone((prev) => prev.filter((id) => id !== q.requirementId));
    notify(pending ? "Decision left open." : "Client response recorded.");
  }
  function selectSource(id: string) {
    setSelected(id);
    requestAnimationFrame(() => document.getElementById("req-" + id)?.focus());
  }
  return (
    <>
      <div hidden={step !== 1} className="stage">
        {active.some(
          (r) => r.classification === "confirmed" && !r.excluded,
        ) && (
          <p className="analysis-summary">
            {active
              .filter((r) => r.classification === "confirmed" && !r.excluded)
              .map((r) => r.description)
              .join(" ")}
          </p>
        )}
        <div className="scope-counts">
          {groups.map(([key, name]) => (
            <div key={key}>
              <i className={"dot " + key} />
              <strong>
                {
                  active.filter((r) => r.classification === key && !r.excluded)
                    .length
                }
              </strong>
              <span>{name}</span>
            </div>
          ))}
        </div>
        <Button
          variant="quiet"
          onClick={() =>
            copy(
              "Confirmed requirements\n" +
                active
                  .filter(
                    (r) => r.classification === "confirmed" && !r.excluded,
                  )
                  .map((r, i) => i + 1 + ". " + r.description)
                  .join("\n"),
            )
          }
        >
          Copy confirmed requirements
        </Button>
        <div className="review-grid">
          <Source result={result} selected={selected} select={selectSource} />
          <section className="review-panel" aria-label="Requirements">
            {groups.map(([key, name, description]) => (
              <section className="group" key={key}>
                <h2>{name}</h2>
                <p>{description}</p>
                {!result.requirements.some(
                  (r) =>
                    r.classification === key && (!r.excluded || r.rejected),
                ) && <p className="empty">No items in this section.</p>}
                {result.requirements
                  .filter(
                    (r) =>
                      r.classification === key && (!r.excluded || r.rejected),
                  )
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
                        {(r.references ?? (r.evidence ? [r.evidence] : [])).map(
                          (e) => (
                            <blockquote key={e.start}>“{e.quote}”</blockquote>
                          ),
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
                              {key === "unclear" && !r.conflict && (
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
                              {key === "confirmed" && (
                                <Button
                                  variant="quiet"
                                  onClick={() => reopen(r)}
                                >
                                  Mark pending
                                </Button>
                              )}
                              {(key === "missing" || r.conflict) && (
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
            {!!(
              (result.exclusions?.length ?? 0) +
              active.filter((r) => r.excluded).length
            ) && (
              <section className="group">
                <h2>Explicit exclusions</h2>
                {[
                  ...(result.exclusions ?? []),
                  ...active.filter((r) => r.excluded),
                ].map((x) => (
                  <p key={x.id}>
                    {x.description} {x.evidence && <>· “{x.evidence.quote}”</>}
                    {"classification" in x && (
                      <Button
                        variant="quiet"
                        onClick={() =>
                          reopen(active.find((r) => r.id === x.id)!)
                        }
                      >
                        Mark pending
                      </Button>
                    )}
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
          draftVersion={draftVersion}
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
              onClick={() => {
                setSnapshot(
                  editing ? null : { result, done, source: sourceRequirements },
                );
                setEditing(!editing);
              }}
            >
              <Pencil size={15} />
              {editing ? "Finish Editing" : "Edit Brief"}
            </Button>
            {editing && snapshot && (
              <Button
                variant="quiet"
                onClick={() => {
                  setResult(snapshot.result);
                  setDone(snapshot.done);
                  setSourceRequirements(snapshot.source);
                  setEditing(false);
                  setSnapshot(null);
                }}
              >
                Cancel brief edits
              </Button>
            )}
            <Button variant="quiet" onClick={() => copy(doc.text)}>
              Copy Brief
            </Button>
            <Button
              variant="quiet"
              disabled={!doc.listText}
              onClick={() => copy("Deliverables checklist\n" + doc.listText)}
            >
              Copy Checklist
            </Button>
          </div>
          <Button
            disabled={exporting}
            onClick={async () => {
              setExporting(true);
              try {
                await downloadBrief(
                  briefDocument(result, done, includePending),
                );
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
        <label className="checkrow">
          <input
            type="checkbox"
            checked={includePending}
            onChange={(e) => setIncludePending(e.target.checked)}
          />
          Include pending decisions in PDF
        </label>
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
                heading === "Pending Client Decisions" ? "open-decisions" : ""
              }
            >
              <h3>{heading}</h3>
              <button
                className="textlink"
                onClick={() =>
                  copy(
                    heading +
                      "\n" +
                      rows
                        .map((r, i) => i + 1 + ". " + r.description)
                        .join("\n"),
                  )
                }
              >
                Copy section
              </button>
              <ul>
                {rows.map((row) => (
                  <li key={row.id}>
                    {row.description}
                    {editing &&
                      result.exclusions?.some((x) => x.id === row.id) && (
                        <>
                          <Wording
                            item={{
                              ...row,
                              classification: "confirmed",
                              deliverable: false,
                            }}
                            label="Edit exclusion"
                            save={(description) =>
                              setResult((prev) => ({
                                ...prev,
                                exclusions: prev.exclusions?.map((x) =>
                                  x.id === row.id ? { ...x, description } : x,
                                ),
                              }))
                            }
                          />
                          <button
                            className="textlink"
                            onClick={() =>
                              setResult((prev) => ({
                                ...prev,
                                exclusions: prev.exclusions?.filter(
                                  (x) => x.id !== row.id,
                                ),
                              }))
                            }
                          >
                            Remove exclusion
                          </button>
                        </>
                      )}
                    {result.requirements.find((r) => r.id === row.id)
                      ?.manual ? (
                      <small> · Manually confirmed</small>
                    ) : result.requirements.find((r) => r.id === row.id)
                        ?.generatedWording ? (
                      <small> · Reviewed wording</small>
                    ) : null}
                    {editing &&
                      result.requirements.some(
                        (r) =>
                          r.id === row.id && r.classification === "confirmed",
                      ) && (
                        <>
                          <button
                            className="textlink"
                            onClick={() => update(row.id, { rejected: true })}
                          >
                            Remove from brief
                          </button>
                          {result.requirements.find((r) => r.id === row.id)
                            ?.generatedWording && (
                            <button
                              className="textlink"
                              onClick={() =>
                                update(row.id, {
                                  description: result.requirements.find(
                                    (r) => r.id === row.id,
                                  )!.generatedWording,
                                  generatedWording: undefined,
                                })
                              }
                            >
                              Restore generated wording
                            </button>
                          )}
                        </>
                      )}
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
            {!!doc.checklist.length && (
              <p>
                {doc.checklist.filter((r) => r.done).length} of{" "}
                {doc.checklist.length} complete
              </p>
            )}
            {doc.checklist.length ? (
              doc.checklist.map((row) => (
                <div key={row.id}>
                  <label className="checkrow">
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
                  {editing && (
                    <div className="actions">
                      <Wording
                        item={{
                          ...result.requirements.find((r) => r.id === row.id)!,
                          description: row.description,
                        }}
                        label="Edit checklist item"
                        save={(description) =>
                          update(row.id, { checklistWording: description })
                        }
                      />
                      {result.requirements.find((r) => r.id === row.id)
                        ?.checklistWording && (
                        <button
                          className="textlink"
                          onClick={() =>
                            update(row.id, { checklistWording: undefined })
                          }
                        >
                          Restore checklist wording
                        </button>
                      )}
                      <button
                        className="textlink"
                        onClick={() => update(row.id, { deliverable: false })}
                      >
                        Remove checklist item
                      </button>
                    </div>
                  )}
                </div>
              ))
            ) : (
              <p>No confirmed deliverables yet.</p>
            )}
          </section>
          {editing && (
            <section>
              <label>
                Brief section
                <select
                  value={manualCategory}
                  onChange={(e) => setManualCategory(e.target.value)}
                >
                  {Object.entries(sectionHeadings).map(([key, heading]) => (
                    <option key={key} value={key}>
                      {heading}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Manually confirmed information
                <textarea
                  maxLength={1500}
                  value={manualText}
                  onChange={(e) => setManualText(e.target.value)}
                />
              </label>
              <div className="actions">
                {[false, true].map((deliverable) => (
                  <Button
                    key={String(deliverable)}
                    variant="outline"
                    disabled={!manualText.trim()}
                    onClick={() => {
                      const description = manualText.trim();
                      const prior = active.find(
                        (r) =>
                          r.description.toLowerCase() ===
                          description.toLowerCase(),
                      );
                      if (
                        (result.exclusions ?? []).some(
                          (x) =>
                            x.description.toLowerCase() ===
                            description.toLowerCase(),
                        )
                      ) {
                        notify("This item is listed as an explicit exclusion.");
                        return;
                      }
                      if (prior) {
                        if (
                          deliverable &&
                          !prior.excluded &&
                          prior.classification === "confirmed"
                        )
                          update(prior.id, { deliverable: true });
                        else {
                          notify("This item already exists in the review.");
                          return;
                        }
                      } else {
                        const item: ExtractedRequirement = {
                          id: crypto.randomUUID(),
                          description,
                          classification: "confirmed",
                          category: manualCategory,
                          manual: true,
                          deliverable,
                        };
                        setResult((prev) => ({
                          ...prev,
                          requirements: [...prev.requirements, item],
                        }));
                        setSourceRequirements((prev) => [...prev, item]);
                      }
                      setManualText("");
                    }}
                  >
                    {deliverable
                      ? "Add checklist item"
                      : "Add confirmed requirement"}
                  </Button>
                ))}
              </div>
              <button
                className="textlink"
                onClick={() =>
                  setResult((prev) => ({
                    ...prev,
                    request: { ...prev.request, title: initial.request.title },
                  }))
                }
              >
                Restore generated title
              </button>
            </section>
          )}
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
