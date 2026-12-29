"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import "./brief-ready-intro.css";

export const INTRO_REPLAY_EVENT = "briefready:intro-replay";

const ASK_TITLE = "I’m confused. Help me out.";
const TYPING_STEP_MS = 62;
const END_MS = 15700;
const TYPE_SCENE = 2;

const SCENES = [
  { at: 0, art: 0, label: "CLIENT" },
  { at: 3400, art: 1, label: "FREELANCER" },
  { at: 6700, art: 1, label: "ASK BRIEFREADY" },
  { at: 9200, art: 2, label: "BRIEFREADY   /   DRAFT BRIEF" },
  { at: 13100, art: 2, label: "100 Confusions. 1 Solution." },
] as const;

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
  const player = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef(0);
  const [sceneIndex, setSceneIndex] = useState(0);
  const [typedCount, setTypedCount] = useState(0);
  const [visible, setVisible] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [paused, setPaused] = useState(true);
  const [finished, setFinished] = useState(false);
  const [reduced, setReduced] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const playing = visible && !paused && !finished;

  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      setReduced(media.matches);
      setPaused(media.matches);
    };
    update();
    media.addEventListener("change", update);
    const onFullscreen = () => setFullscreen(document.fullscreenElement === player.current);
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => {
      media.removeEventListener("change", update);
      document.removeEventListener("fullscreenchange", onFullscreen);
    };
  }, []);

  useEffect(() => {
    const element = player.current!;
    const target = fullscreen || expanded ? element : element.closest("section")!;
    const topInset = fullscreen || expanded ? "0px" : getComputedStyle(document.documentElement).scrollPaddingTop;
    const observer = new IntersectionObserver(([entry]) => {
      const height = entry.intersectionRect.height;
      if (!height) setVisible(false);
      else {
        setLoaded(true);
        // On short screens, use the portion of the section the viewport can fit.
        const required = entry.boundingClientRect.height * 0.6;
        const viewport = entry.rootBounds?.height ?? innerHeight;
        if (height >= (required <= viewport ? required : viewport * 0.6)) setVisible(true);
      }
    }, { rootMargin: `-${topInset} 0px 0px`, threshold: Array.from({ length: 101 }, (_, i) => i / 100) });
    observer.observe(target);
    return () => observer.disconnect();
  }, [expanded, fullscreen]);

  useEffect(() => {
    if (!expanded) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [expanded]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = performance.now();

    const tick = (now: number) => {
      if (!document.hidden) {
        timeRef.current += Math.min(100, now - last);
        const time = timeRef.current;
        const bar = barRef.current;

        if (time >= END_MS) {
          if (bar) bar.style.width = "100%";
          setFinished(true);
          return;
        }
        if (bar) bar.style.width = (time / END_MS) * 100 + "%";

        const nextScene = sceneAt(time);
        setSceneIndex(nextScene);
        if (nextScene === TYPE_SCENE) {
          const count = Math.min(
            ASK_TITLE.length,
            1 +
              Math.floor(
                (time - SCENES[TYPE_SCENE].at) / TYPING_STEP_MS,
              ),
          );
          setTypedCount(reduced ? ASK_TITLE.length : count);
        }
      }
      last = now;
      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, reduced]);

  function replay() {
    timeRef.current = 0;
    if (barRef.current) barRef.current.style.width = "0%";
    setSceneIndex(0);
    setTypedCount(0);
    setFinished(false);
    setPaused(false);
  }

  useEffect(() => {
    window.addEventListener(INTRO_REPLAY_EVENT, replay);
    return () => window.removeEventListener(INTRO_REPLAY_EVENT, replay);
  }, []);

  async function toggleFullscreen() {
    if (expanded) setExpanded(false);
    else if (document.fullscreenElement) await document.exitFullscreen();
    else {
      try {
        await player.current!.requestFullscreen();
      } catch {
        setExpanded(true);
      }
    }
  }

  const isReveal = sceneIndex === SCENES.length - 1;
  const scene = SCENES[sceneIndex];

  return (
    <div className="br-frame">
      <div ref={player} className="br-intro" data-expanded={expanded || undefined}
        data-reveal={isReveal || undefined} data-loaded={loaded || undefined}>
        <b className="br-logo">Brief<i>Ready</i></b>
        <div className="br-stage">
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
                  100 Confusions. <em>1 Solution.</em>
                </>
              ) : (
                scene.label
              )}
            </small>
            {isReveal ? (
              <h3 className="br-reveal-title">
                <span>Welcome to</span> Brief<i>Ready</i>
              </h3>
            ) : sceneIndex === TYPE_SCENE ? (
              <h3 className="br-typed">
                {ASK_TITLE.slice(0, typedCount)}
              </h3>
            ) : sceneIndex === 0 ? (
              <h3>
                “We need a new website.{" "}
                <i>Maybe add a client portal?</i>”
              </h3>
            ) : sceneIndex === 1 ? (
              <h3>
                “I can build the site.{" "}
                <i>Is the portal part of the quote?</i>”
              </h3>
            ) : (
              <h3>Here’s what to ask.</h3>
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
        </div>
        <div className="br-controls">
          <span>{sceneStep(sceneIndex)}</span>
          <div className="br-track"><div ref={barRef} className="br-bar" /></div>
          <button type="button" onClick={() => {
            if (finished) replay();
            else {
              setVisible(true);
              setPaused(playing);
            }
          }}>{playing ? "Pause" : "Play"}</button>
          <button type="button" onClick={replay}>Replay</button>
          <button type="button" onClick={toggleFullscreen}>
            {fullscreen || expanded ? "Exit fullscreen" : "Fullscreen"}
          </button>
        </div>
      </div>
    </div>
  );
}
