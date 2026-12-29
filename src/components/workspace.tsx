"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import {
  ArrowRight,
  ClipboardPaste,
  FileText,
  Plus,
  Check,
  LoaderCircle,
} from "lucide-react";
import { Brand } from "./brand";
import { Button } from "./ui/button";
import { Review } from "./review";
import { exampleRequests } from "@/lib/analysis";
import { analysisResultSchema } from "@/server/ai/analysis-schema";
import {
  WORKSPACE_STORAGE_KEY,
  clearStoredWorkspace,
} from "@/lib/workspace-session";
import type { AnalysisResult } from "@/lib/models";

import "./workspace.css";

const steps = [
  "Project Request",
  "Review Analysis",
  "Client Clarification",
  "Final Brief",
];
const MAX_REQUEST_LENGTH = 10_000;
type StoredWorkspace = {
  text: string;
  result: AnalysisResult | null;
  step: number;
  furthest: number;
};

function loadWorkspace(): StoredWorkspace | null {
  if (typeof window === "undefined") return null;
  try {
    const saved = JSON.parse(
      sessionStorage.getItem(WORKSPACE_STORAGE_KEY) ?? "null",
    ) as {
      text?: unknown;
      result?: unknown;
      step?: unknown;
      furthest?: unknown;
    } | null;
    if (!saved || typeof saved !== "object") return null;
    const text = typeof saved.text === "string" ? saved.text : "";
    const result =
      saved.result &&
      typeof saved.result === "object" &&
      "request" in saved.result &&
      Array.isArray((saved.result as { requirements?: unknown }).requirements)
        ? (saved.result as AnalysisResult)
        : null;
    if (!result)
      return text ? { text, result: null, step: 0, furthest: 0 } : null;
    const step =
      typeof saved.step === "number" && Number.isInteger(saved.step)
        ? Math.min(3, Math.max(0, saved.step))
        : 1;
    const furthest =
      typeof saved.furthest === "number" && Number.isInteger(saved.furthest)
        ? Math.min(3, Math.max(step, saved.furthest))
        : step;
    return { text, result, step, furthest };
  } catch {
    return null;
  }
}

const subscribeHydration = () => () => {};
const getClientHydration = () => true;
const getServerHydration = () => false;

export default function Workspace({ exampleId }: { exampleId?: string }) {
  const [saved] = useState(loadWorkspace);
  const [text, setText] = useState(
    () =>
      saved?.text ??
      exampleRequests.find((r) => r.id === exampleId)?.text ??
      "",
  );
  const [result, setResult] = useState<AnalysisResult | null>(
    () => saved?.result ?? null,
  );
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [startingNewAnalysis, setStartingNewAnalysis] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const activeRequest = useRef<AbortController | null>(null);
  const [step, setStep] = useState(() => saved?.step ?? 0);
  const [furthest, setFurthest] = useState(() => saved?.furthest ?? 0);
  const hydrated = useSyncExternalStore(
    subscribeHydration,
    getClientHydration,
    getServerHydration,
  );
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!hydrated) return;
    try {
      if (!text && !result && step === 0 && furthest === 0)
        sessionStorage.removeItem(WORKSPACE_STORAGE_KEY);
      else
        sessionStorage.setItem(
          WORKSPACE_STORAGE_KEY,
          JSON.stringify({ text, result, step, furthest }),
        );
    } catch {
      // Storage can be unavailable in private or restricted contexts.
    }
  }, [hydrated, text, result, step, furthest]);
  function navigate(next: number) {
    setStep(next);
    setFurthest((previous) => Math.max(previous, next));
    setNotice("");
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    });
  }
  const dirty = Boolean(text || result);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    if (!startingNewAnalysis) return;
    const timer = window.setTimeout(() => {
      activeRequest.current?.abort();
      activeRequest.current = null;
      setWorking(false);
      clearStoredWorkspace();
      setText("");
      setResult(null);
      setStep(0);
      setFurthest(0);
      setNotice("");
      setError("");
      setStartingNewAnalysis(false);
      requestAnimationFrame(() => {
        heading.current?.focus({ preventScroll: true });
        window.scrollTo(0, 0);
      });
    }, 700);
    return () => window.clearTimeout(timer);
  }, [startingNewAnalysis]);
  useEffect(() => () => activeRequest.current?.abort(), []);
  function stopAnalysis() {
    activeRequest.current?.abort();
    activeRequest.current = null;
    setWorking(false);
  }
  function replace(next: string) {
    if (next === text && next !== "") return;
    if (
      dirty &&
      !window.confirm("Discard this request and any unsaved review changes?")
    )
      return;
    stopAnalysis();
    clearStoredWorkspace();
    setText(next);
    setResult(null);
    setStep(0);
    setFurthest(0);
    setNotice("");
    setError("");
    requestAnimationFrame(() => editor.current?.focus());
  }
  async function analyse() {
    const clientRequest = text;
    if (!clientRequest.trim() || working) return;
    if (result?.request.text === clientRequest) return navigate(1);
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ request: clientRequest }),
        signal: controller.signal,
      });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message =
          data &&
          typeof data === "object" &&
          "error" in data &&
          typeof data.error === "string"
            ? data.error
            : "Analysis could not be completed. Please try again.";
        throw new Error(message);
      }
      if (activeRequest.current !== controller) return;
      const parsed = analysisResultSchema.safeParse(data);
      if (!parsed.success)
        throw new Error(
          "The analysis service returned an invalid result. Please try again.",
        );
      navigate(1);
      setResult(parsed.data);
      setNotice("AI analysis ready for review.");
    } catch (err) {
      if (controller.signal.aborted) return;
      if (err instanceof TypeError) {
        setError(
          "Could not reach the analysis service. Check your connection and try again.",
        );
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : "Analysis could not be completed. Please try again.",
      );
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null;
        setWorking(false);
      }
    }
  }
  if (!hydrated) return null;
  return (
    <>
      <header className="site-head">
        <div className="wrap navbar">
          <Link
            href="/"
            aria-label="BriefReady home"
            onNavigate={(event) => {
              if (
                dirty &&
                !window.confirm("Discard this request and leave the workspace?")
              )
                event.preventDefault();
            }}
          >
            <Brand />
          </Link>
          <span className="workspace-label">Workspace</span>
          <Button variant="outline" onClick={() => setStartingNewAnalysis(true)}>
            <Plus size={16} />
            New analysis
          </Button>
        </div>
      </header>
      <main id="main" className="wrap work">
        <nav className="journey" aria-label="Workspace progress">
          {steps.map((name, i) => (
            <button
              key={name}
              disabled={i > furthest}
              aria-current={step === i ? "step" : undefined}
              data-complete={i < furthest}
              onClick={() => navigate(i)}
            >
              <span className="step-number">
                {i < furthest && i !== step ? (
                  <Check size={16} />
                ) : (
                  String(i + 1).padStart(2, "0")
                )}
              </span>
              <span>{name}</span>
            </button>
          ))}
        </nav>
        <div className="stage-heading" key={step}>
          <div className="eyebrow">
            <b /> Step 0{step + 1} of 04
          </div>
          <h1 tabIndex={-1} ref={heading}>
            {
              [
                "What does your client need?",
                "Review the analysis",
                "Clarify with your client",
                "Final project brief",
              ][step]
            }
          </h1>
          <p>
            {
              [
                "Paste your client’s message or choose an example. We’ll identify the scope and the decisions to discuss.",
                "Check each requirement against the words your client used.",
                "Ask your client these questions before recording their answers. You can leave decisions open and prepare a partial brief.",
                "Review the confirmed scope and outstanding decisions before sharing.",
              ][step]
            }
          </p>
        </div>
        {step === 0 && (
          <section className="editor">
            <div className="sheet-head">
              <span>
                <FileText size={18} />
                <label htmlFor="request">Original request</label>
              </span>
            </div>
            <div className="editor-body">
              <div className="editor-tools">
                <label>
                  Example request
                  <select
                    value={
                      exampleRequests.find((r) => r.text === text)?.id ?? ""
                    }
                    onChange={(e) => {
                      const req = exampleRequests.find(
                        (r) => r.id === e.target.value,
                      );
                      if (req) replace(req.text);
                    }}
                  >
                    <option value="" disabled>
                      Select an example
                    </option>
                    {exampleRequests.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title}
                      </option>
                    ))}
                  </select>
                </label>
                <Button
                  variant="quiet"
                  onClick={async () => {
                    try {
                      const pasted = await navigator.clipboard.readText();
                      if (pasted && pasted.length <= MAX_REQUEST_LENGTH)
                        replace(pasted);
                      else
                        setNotice(
                          pasted
                            ? `Request exceeds ${MAX_REQUEST_LENGTH.toLocaleString("en-US")} characters.`
                            : "Clipboard is empty.",
                        );
                    } catch {
                      setNotice(
                        "Clipboard unavailable. Paste directly into the editor.",
                      );
                    }
                  }}
                >
                  <ClipboardPaste size={16} />
                  Paste
                </Button>
              </div>
              <textarea
                id="request"
                ref={editor}
                maxLength={MAX_REQUEST_LENGTH}
                value={text}
                onChange={(e) => {
                  if (result) {
                    replace(e.target.value);
                    return;
                  }
                  if (working) stopAnalysis();
                  setText(e.target.value);
                  setError("");
                  setNotice("");
                }}
                placeholder="Paste the client's project request here…"
              />
              <div className="counter">
                <small>
                  {text.length.toLocaleString("en-US")} /{" "}
                  {MAX_REQUEST_LENGTH.toLocaleString("en-US")} characters
                </small>
                <button disabled={!text} onClick={() => replace("")}>
                  Clear input
                </button>
              </div>
              {error && (
                <p role="alert" className="error">
                  {error}
                </p>
              )}
              <div className="editor-bottom">
                <small>
                  Sent to Groq for analysis, with Gemini as a fallback. Do not include confidential or
                  personal information.
                </small>
                <Button disabled={!text.trim() || working} onClick={analyse}>
                  {working ? (
                    <>
                      <LoaderCircle className="spin" size={16} /> Analysing your
                      request…
                    </>
                  ) : result ? (
                    "Review analysis"
                  ) : (
                    "Analyse request"
                  )}
                  <ArrowRight size={16} />
                </Button>
              </div>
            </div>
          </section>
        )}
        {working && (
          <p role="status">
            Checking the request for requirements, evidence and open decisions…
          </p>
        )}
        {result && (
          <Review
            initial={result}
            step={step}
            navigate={navigate}
            notify={setNotice}
            reset={() => setStartingNewAnalysis(true)}
          />
        )}
        {startingNewAnalysis && (
          <div className="new-analysis-overlay" role="dialog" aria-modal="true">
            <div className="new-analysis-window" role="status" aria-live="polite">
              <LoaderCircle className="spin" size={18} />
              <span>Starting New Analysis...</span>
            </div>
          </div>
        )}
        <p className="notice" role="status" aria-live="polite">
          {notice}
        </p>
      </main>
    </>
  );
}
