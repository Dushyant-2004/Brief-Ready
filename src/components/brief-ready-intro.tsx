"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { motion } from "motion/react";
import "./brief-ready-intro.css";

export const INTRO_STORAGE_KEY = "briefready.intro.v1";
export const INTRO_REPLAY_EVENT = "briefready:intro-replay";

const ASK_TITLE = "I’m confused. Help me out.";
const TYPING_STEP_MS = 62;
const END_MS = 15700;
const FADE_MS = 400;
const FAILSAFE_MS = 8000;
const TYPE_SCENE = 2;

const SCENES = [
  { at: 0, art: 0, label: "CLIENT" },
  { at: 3400, art: 1, label: "FREELANCER" },
  { at: 6700, art: 1, label: "ASK BRIEFREADY" },
  { at: 9200, art: 2, label: "BRIEFREADY   /   DRAFT BRIEF" },
  { at: 13100, art: 2, label: "100 confusions. 1 solution." },
] as const;

const BOOT_SCRIPT = `(function(){try{var key=${JSON.stringify(INTRO_STORAGE_KEY)};var seen=false;try{seen=!!sessionStorage.getItem(key)}catch(e){}if(seen||window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;var root=document.documentElement;root.dataset.brIntro="pending";window.setTimeout(function(){if(root.dataset.brIntro==="pending"&&root.dataset.brIntroReady!=="1")delete root.dataset.brIntro},${FAILSAFE_MS})}catch(e){}})();`;

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

function InlineScript({ html }: { html: string }) {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

function hasSeenIntro() {
  try {
    return Boolean(sessionStorage.getItem(INTRO_STORAGE_KEY));
  } catch {
    return false;
  }
}

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function sceneAt(time: number) {
  let index = 0;
  for (let i = 0; i < SCENES.length; i++) {
    if (SCENES[i].at <= time) index = i;
  }
  return index;
}

function sceneStep(index: number) {
  return String(index + 1).padStart(2, "0") + " / 05";
}

export default function BriefReadyIntro() {
  const [active, setActive] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [sceneIndex, setSceneIndex] = useState(0);
  const [typedCount, setTypedCount] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);

  const overlayRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef(0);
  const sceneIndexRef = useRef(0);
  const typedRef = useRef(0);
  const closingRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);

  const finish = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    try {
      sessionStorage.setItem(INTRO_STORAGE_KEY, "seen");
    } catch {
      // Storage can be blocked; the intro still closes safely.
    }
    delete document.documentElement.dataset.brIntro;
    if (prefersReducedMotion()) {
      setActive(false);
      setLeaving(false);
      closingRef.current = false;
      return;
    }
    setLeaving(true);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setActive(false);
      setLeaving(false);
      closingRef.current = false;
    }, FADE_MS);
  }, []);

  useIsomorphicLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.brIntroReady = "1";
    const reduce = prefersReducedMotion();
    setReduced(reduce);
    const pending = root.dataset.brIntro === "pending";

    if (pending) {
      if (reduce || hasSeenIntro()) {
        delete root.dataset.brIntro;
        return;
      }
      setActive(true);
      return;
    }

    if (!reduce && !hasSeenIntro()) setActive(true);
  }, []);

  useEffect(
    () => () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      delete document.documentElement.dataset.brIntro;
      delete document.documentElement.dataset.brIntroReady;
    },
    [],
  );

  useEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    const body = document.body;
    const previousOverflow = body.style.overflow;
    body.style.overflow = "hidden";

    const background = document.querySelectorAll<HTMLElement>(
      "body > .skip, .site-head, #main, body > footer",
    );
    background.forEach((element) => {
      element.inert = true;
      element.setAttribute("aria-hidden", "true");
    });
    overlayRef.current?.focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        finish();
      }
    };
    document.addEventListener("keydown", onKeyDown);

    return () => {
      body.style.overflow = previousOverflow;
      background.forEach((element) => {
        element.inert = false;
        element.removeAttribute("aria-hidden");
      });
      document.removeEventListener("keydown", onKeyDown);
      if (root.dataset.brIntro === "pending") delete root.dataset.brIntro;
    };
  }, [active, finish]);

  useEffect(() => {
    if (!active || paused || leaving) return;
    let frame = 0;
    let last = performance.now();

    const tick = (now: number) => {
      if (!document.hidden) {
        timeRef.current += Math.min(100, now - last);
        const time = timeRef.current;
        const bar = barRef.current;

        if (time >= END_MS) {
          if (bar) bar.style.width = "100%";
          finish();
          return;
        }
        if (bar) bar.style.width = (time / END_MS) * 100 + "%";

        const nextScene = sceneAt(time);
        if (nextScene !== sceneIndexRef.current) {
          sceneIndexRef.current = nextScene;
          setSceneIndex(nextScene);
        }
        if (nextScene === TYPE_SCENE) {
          const count = Math.min(
            ASK_TITLE.length,
            1 +
              Math.floor(
                (time - SCENES[TYPE_SCENE].at) / TYPING_STEP_MS,
              ),
          );
          if (count !== typedRef.current) {
            typedRef.current = count;
            setTypedCount(count);
          }
        }
      }
      last = now;
      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, paused, leaving, finish]);

  useEffect(() => {
    const replay = () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      closingRef.current = false;
      const reduce = prefersReducedMotion();
      timeRef.current = 0;
      sceneIndexRef.current = 0;
      typedRef.current = 0;
      if (barRef.current) barRef.current.style.width = "0%";
      setReduced(reduce);
      setPaused(reduce);
      setSceneIndex(0);
      setTypedCount(0);
      setLeaving(false);
      setActive(true);
    };
    window.addEventListener(INTRO_REPLAY_EVENT, replay);
    return () => window.removeEventListener(INTRO_REPLAY_EVENT, replay);
  }, []);

  function togglePause() {
    if (reduced) return;
    setPaused((value) => !value);
  }

  function nextScene() {
    if (sceneIndex >= SCENES.length - 1) {
      finish();
      return;
    }
    const next = sceneIndex + 1;
    sceneIndexRef.current = next;
    timeRef.current = SCENES[next].at;
    const typed =
      next === TYPE_SCENE ? (reduced ? ASK_TITLE.length : 1) : 0;
    typedRef.current = typed;
    setTypedCount(typed);
    setSceneIndex(next);
    if (barRef.current) {
      barRef.current.style.width = (SCENES[next].at / END_MS) * 100 + "%";
    }
  }

  const isReveal = sceneIndex === SCENES.length - 1;
  const scene = SCENES[sceneIndex];

  return (
    <>
      <InlineScript html={BOOT_SCRIPT} />
      <motion.div
        ref={overlayRef}
        className="br-intro"
        data-open={active ? "true" : undefined}
        role="dialog"
        aria-modal="true"
        aria-label="Welcome to BriefReady"
        tabIndex={-1}
        data-reveal={isReveal ? "true" : undefined}
        data-leaving={leaving ? "true" : undefined}
        initial={false}
        animate={{ opacity: leaving ? 0 : 1 }}
        transition={{
          duration: reduced ? 0 : FADE_MS / 1000,
          ease: "easeOut",
        }}
      >
        <header>
          <b className="br-logo">
            Brief<i>Ready</i>
          </b>
          <button type="button" className="br-btn" onClick={finish}>
            Skip Intro
          </button>
        </header>
        <main>
          <div className="br-art" data-id={scene.art} aria-hidden="true" />
          <motion.article
            key={sceneIndex}
            className="br-article"
            initial={
              sceneIndex === 0 || reduced
                ? false
                : { opacity: 0, translateY: 14 }
            }
            animate={{ opacity: 1, translateY: 0 }}
            transition={{ duration: reduced ? 0 : 0.35, ease: "easeOut" }}
          >
            <small className="br-label">
              {isReveal ? (
                <>
                  100 confusions. <em>1 solution.</em>
                </>
              ) : (
                scene.label
              )}
            </small>
            {isReveal ? (
              <h1 className="br-reveal-title">
                <span>Welcome to</span> Brief<i>Ready</i>
              </h1>
            ) : sceneIndex === TYPE_SCENE ? (
              <h1 className="br-typed">
                {ASK_TITLE.slice(0, typedCount)}
              </h1>
            ) : sceneIndex === 0 ? (
              <h1>
                “We need a new website.{" "}
                <i>Maybe add a client portal?</i>”
              </h1>
            ) : sceneIndex === 1 ? (
              <h1>
                “I can build the site.{" "}
                <i>Is the portal part of the quote?</i>”
              </h1>
            ) : (
              <h1>Here’s what to ask.</h1>
            )}
            {sceneIndex === 0 && <p>Could we launch by Friday?</p>}
            {sceneIndex === 1 && <p>And is Friday a firm deadline?</p>}
            {sceneIndex === 3 && (
              <>
                <p>
                  <strong>Confirmed</strong> · New website.
                </p>
                <p>
                  <i>Ask the client</i> · Do you need the portal at launch? Is
                  Friday flexible?
                </p>
              </>
            )}
          </motion.article>
        </main>
        <footer>
          <span>{sceneStep(sceneIndex)}</span>
          <div className="br-track">
            <div ref={barRef} className="br-bar" />
          </div>
          {!reduced && (
            <button
              type="button"
              className="br-btn"
              onClick={togglePause}
            >
              {paused ? "Play" : "Pause"}
            </button>
          )}
          {paused && (
            <button
              type="button"
              className="br-btn br-next"
              onClick={nextScene}
            >
              {isReveal ? "Finish" : "Next →"}
            </button>
          )}
        </footer>
      </motion.div>
    </>
  );
}
