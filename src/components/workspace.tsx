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
import { demoService, exampleRequests } from "@/lib/analysis";
import type { AnalysisResult } from "@/lib/models";

export default function Workspace({ exampleId }: { exampleId?: string }) {
  const [text, setText] = useState(
    exampleRequests.find((r) => r.id === exampleId)?.text ?? "",
  );
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const editor = useRef<HTMLTextAreaElement>(null);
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
  function replace(next: string) {
    if (
      dirty &&
      !window.confirm("Discard this request and any unsaved review changes?")
    )
      return;
    setText(next);
    setResult(null);
    setNotice("");
    setError("");
    requestAnimationFrame(() => editor.current?.focus());
  }
  async function analyse() {
    setWorking(true);
    setError("");
    setNotice("");
    try {
      setResult(await demoService.analyse(text));
      setNotice("Local example ready for review.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Analysis could not be opened.",
      );
    } finally {
      setWorking(false);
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
                ? "Review the evidence, resolve open questions and prepare your brief."
                : "Start with the client's original message. Choose an example to try the local demonstration."}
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
              <small>LOCAL DEMO</small>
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
                      if (pasted && pasted.length <= 12000) replace(pasted);
                      else
                        setNotice(
                          pasted
                            ? "Request exceeds 12,000 characters."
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
                maxLength={12000}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setError("");
                  setNotice("");
                }}
                placeholder="Paste the client's project request here…"
              />
              <div className="counter">
                <small>
                  {text.length.toLocaleString("en-US")} / 12,000 characters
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
                <small>Phase 1 · Three local examples</small>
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
