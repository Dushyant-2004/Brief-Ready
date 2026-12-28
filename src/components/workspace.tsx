"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ClipboardPaste,
  FileText,
  Plus,
  RotateCcw,
} from "lucide-react";
import { Brand } from "./brand";
import { Button } from "./ui/button";
import { Review } from "./review";
import { exampleRequests } from "@/lib/analysis";
import type { AnalysisResult } from "@/lib/models";

const MAX_REQUEST_LENGTH = 10_000;

export default function Workspace({ exampleId }: { exampleId?: string }) {
  const [text, setText] = useState(
    exampleRequests.find((r) => r.id === exampleId)?.text ?? "",
  );
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const editor = useRef<HTMLTextAreaElement>(null);
  const activeRequest = useRef<AbortController | null>(null);
  const dirty = Boolean(text || result);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    if (!dirty) return;
    const leave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [dirty]);
  useEffect(() => () => activeRequest.current?.abort(), []);
  function stopAnalysis() {
    activeRequest.current?.abort();
    activeRequest.current = null;
    setWorking(false);
  }
  function replace(next: string) {
    if (
      dirty &&
      !window.confirm("Discard this request and any unsaved review changes?")
    )
      return;
    stopAnalysis();
    setText(next);
    setResult(null);
    setNotice("");
    setError("");
    requestAnimationFrame(() => editor.current?.focus());
  }
  async function analyse() {
    const clientRequest = text.trim();
    if (!clientRequest || working) return;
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
      setResult(data as AnalysisResult);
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
          <Button variant="outline" onClick={() => replace("")}>
            <Plus size={16} />
            New analysis
          </Button>
        </div>
      </header>
      <main id="main" className="wrap work">
        <div className="eyebrow">
          <b />
          Analysis workspace
        </div>
        <div className="work-heading">
          <div>
            <h1>
              {result ? (
                result.request.title
              ) : (
                <>
                  Analyse a <em>request.</em>
                </>
              )}
            </h1>
            <p>
              {result
                ? result.summary ||
                  "Review the evidence, resolve open questions and prepare your brief."
                : "Start with the client's original message. Choose an example or paste your own request for AI analysis."}
            </p>
          </div>
          {result && (
            <Button variant="outline" onClick={() => replace("")}>
              <RotateCcw size={15} />
              Reset analysis
            </Button>
          )}
        </div>
        {!result ? (
          <section className="editor">
            <div className="sheet-head">
              <span>
                <FileText size={18} />
                <label htmlFor="request">Original request</label>
              </span>
              <small>AI ANALYSIS</small>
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
                  Sent to Groq for AI analysis. Do not include confidential or
                  personal information.
                </small>
                <Button disabled={!text.trim() || working} onClick={analyse}>
                  {working ? "Analysing…" : "Analyse request"}
                  <ArrowRight size={16} />
                </Button>
              </div>
            </div>
          </section>
        ) : (
          <Review initial={result} notify={setNotice} />
        )}
        <p className="notice" role="status" aria-live="polite">
          {notice}
        </p>
      </main>
    </>
  );
}
