"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Check,
  CheckCheck,
  FileText,
  ListChecks,
  Menu,
  MessageSquareText,
  ScanLine,
  X,
} from "lucide-react";
import { Brand, Mark } from "./brand";
import BriefReadyIntro, { INTRO_REPLAY_EVENT } from "./brief-ready-intro";
import { Button } from "./ui/button";
import GlyphMoundVoiceInput from "./ui/glyph-mound-voice-input";
import { examples } from "@/fixtures/examples";

const example = examples[0];
const voicePrompts = examples.map((item) => item.request.text);
const HERO_LEAD = "Turn vague requests into ";
const HERO_EMPHASIS = "clear project briefs.";
const HERO_HEADLINE = HERO_LEAD + HERO_EMPHASIS;
const phrases = [
  {
    label: "website for our bakery",
    category: "confirmed",
    note: "A bakery website is explicitly requested.",
  },
  {
    label: "Add a menu",
    category: "confirmed",
    note: "Menu display belongs in the project brief.",
  },
  {
    label: "maybe online orders",
    category: "unclear",
    note: "Ask whether online ordering belongs in scope.",
  },
  {
    label: "by Friday",
    category: "missing",
    note: "The calendar date and deadline flexibility are missing.",
  },
] as const;
const nav = [
  ["How it works", "how"],
  ["Features", "features"],
  ["Example", "example"],
];
function WorkspaceLink({
  href,
  children,
  className,
}: {
  href: string;
  children: React.ReactNode;
  className?: string;
}) {
  // A document navigation lets the browser protect unsaved review work on Back.
  return (
    <a href={href} className={className}>
      {children}
    </a>
  );
}
function OpenLink({
  children,
  exampleLink = false,
}: {
  children: React.ReactNode;
  exampleLink?: boolean;
}) {
  return (
    <Button asChild>
      <WorkspaceLink
        href={exampleLink ? "/workspace?example=bakery" : "/workspace"}
      >
        {children}
        <ArrowUpRight size={16} />
      </WorkspaceLink>
    </Button>
  );
}

function AnimatedHeroHeading() {
  const [visibleCharacterCount, setVisibleCharacterCount] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    let position = 0;
    let isDeleting = false;
    let timer: ReturnType<typeof setTimeout>;
    const typeDelay = 100;
    const deleteDelay = 85;

    const advance = () => {
      if (isDeleting) {
        if (position === 0) {
          isDeleting = false;
          timer = setTimeout(advance, 700);
          return;
        }
        position -= 1;
        setVisibleCharacterCount(position);
        timer = setTimeout(advance, deleteDelay);
        return;
      }

      if (position === HERO_HEADLINE.length) {
        isDeleting = true;
        timer = setTimeout(advance, 1400);
        return;
      }

      position += 1;
      setVisibleCharacterCount(position);
      timer = setTimeout(advance, typeDelay);
    };

    timer = setTimeout(advance, typeDelay);
    return () => clearTimeout(timer);
  }, []);

  const renderCharacters = (text: string, offset: number) =>
    Array.from(text).map((character, index) => (
      <span
        className={
          offset + index < visibleCharacterCount
            ? "hero-type-char"
            : "hero-type-char is-hidden"
        }
        key={index}
      >
        {character}
      </span>
    ));

  return (
    <h1 aria-label={HERO_HEADLINE}>
      <span aria-hidden="true">
        {renderCharacters(HERO_LEAD, 0)}
        <em>{renderCharacters(HERO_EMPHASIS, HERO_LEAD.length)}</em>
      </span>
    </h1>
  );
}

function ReviewSheet() {
  const [active, setActive] = useState(2);
  const [voicePrompt, setVoicePrompt] = useState(0);
  const marked = phrases.map((phrase, index) => {
    const start = example.request.text.indexOf(phrase.label);
    const previous = phrases[index - 1]?.label;
    const lead = example.request.text.slice(
      previous ? example.request.text.indexOf(previous) + previous.length : 0,
      start,
    );
    return (
      <span key={phrase.label}>
        {lead}
        <button
          aria-pressed={active === index}
          className={"phrase " + phrase.category}
          onClick={() => setActive(index)}
        >
          {phrase.label}
        </button>
      </span>
    );
  });
  return (
    <div className="drawing">
      <div className="drawing-label">
        <ScanLine size={15} /> SOURCE REVIEW <span>FIG. 01</span>
      </div>
      <div className="sheet">
        <div className="sheet-head">
          <span>
            <FileText size={16} />
            Request analysis
          </span>
          <small>LOCAL DEMO</small>
        </div>
        <div className="sheet-body">
          <div className="kicker">Client message</div>
          <p className="quotation">
            “{marked}
            {example.request.text.split(phrases[3].label)[1]}”
          </p>
          <div className="legend">
            {["confirmed", "unclear", "missing"].map((c) => (
              <span key={c}>
                <i className={"dot " + c} />
                {c}
              </span>
            ))}
          </div>
          <div className="annotation" aria-live="polite">
            <span className={"status " + phrases[active].category}>
              {phrases[active].category}
            </span>
            <p>{phrases[active].note}</p>
          </div>
        </div>
      </div>
      <GlyphMoundVoiceInput
        className="voice-mound"
        phrase={voicePrompts[voicePrompt]}
        onTranscript={() =>
          setVoicePrompt((index) => (index + 1) % voicePrompts.length)
        }
        height={150}
        autoPlay
      />
      <div className="drawing-foot">
        <span>SaaS dashboard</span>
        <span>Interactive specimen</span>
      </div>
    </div>
  );
}

export default function Landing() {
  const [menu, setMenu] = useState(false);
  const [section, setSection] = useState("");
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting) setSection(entry.target.id);
      },
      { rootMargin: "-10% 0px -50%" },
    );
    document
      .querySelectorAll("section[id]")
      .forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);
  return (
    <>
      <header className="site-head">
        <div className="wrap navbar landing-nav">
          <Link href="/" aria-label="BriefReady home">
            <Brand />
          </Link>
          <nav
            className={menu ? "links opened" : "links"}
            aria-label="Main navigation"
            id="navlinks"
          >
            {nav.map(([name, id]) => (
              <a
                key={id}
                aria-current={section === id ? "location" : undefined}
                href={"#" + id}
                onClick={() => setMenu(false)}
              >
                {name}
              </a>
            ))}
          </nav>
          <OpenLink>Open workspace</OpenLink>
          <button
            className="menu-toggle"
            aria-label={menu ? "Close menu" : "Open menu"}
            aria-expanded={menu}
            aria-controls="navlinks"
            onClick={() => setMenu(!menu)}
          >
            {menu ? <X /> : <Menu />}
          </button>
        </div>
      </header>
      <main id="main">
        <section id="intro" className="hero wrap">
          <div>
            <div className="eyebrow">
              <b />
              AI-powered brief intelligence
            </div>
            <AnimatedHeroHeading />
            <p className="lede">
              Separate confirmed requirements from assumptions, find missing
              details and ask better client questions before development begins.
            </p>
            <div className="actions">
              <OpenLink>Start Brief Analysis</OpenLink>
            </div>
          </div>
          <ReviewSheet />
        </section>
        <section className="dark" id="example">
          <div className="wrap spread">
            <div>
              <div className="eyebrow">
                <b />
                The bakery example
              </div>
              <h2>
                From client message
                <br />
                to <em>project brief.</em>
              </h2>
              <p>“{example.request.text}”</p>
              <WorkspaceLink
                className="textlink"
                href="/workspace?example=bakery"
              >
                Review this example <ArrowUpRight size={16} />
              </WorkspaceLink>
            </div>
            <div className="extract">
              <div className="extract-head">
                <FileText /> Project brief
              </div>
              <div className="kicker">Confirmed scope</div>
              {example.requirements.slice(0, 2).map((r) => (
                <p key={r.id}>
                  <Check size={17} />
                  {r.description}
                </p>
              ))}
              <hr />
              <div className="kicker">Open decisions</div>
              <p className="small">
                Online ordering, the exact launch date, deadline flexibility and
                responsibility for menu content need clarification.
              </p>
            </div>
          </div>
        </section>
        <section id="how" className="wrap how-story" aria-labelledby="how-title">
          <h2 id="how-title">From Confusion to Clarity.</h2>
          <p>See how BriefReady transforms a vague client conversation into an actionable project brief.</p>
          <BriefReadyIntro />
          <Button asChild>
            <WorkspaceLink href="/workspace">Try BriefReady yourself →</WorkspaceLink>
          </Button>
        </section>
        <section className="feature-band" id="features">
          <div className="wrap band">
            <div className="eyebrow">
              <b />
              Features
            </div>
            <h2>
              Every decision, <em>accounted for.</em>
            </h2>
            <div className="feature-row">
              <div>
                <ScanLine />
                <h3>Follow the evidence.</h3>
                <p>
                  Inspect source quotes alongside extracted requirements.
                  Missing details stay visible until someone supplies an answer.
                </p>
              </div>
              <div className="sample">
                <span className="kicker">Evidence-linked requirement</span>
                <blockquote>“Add a menu”</blockquote>
                <span>
                  <Check size={16} /> Display the bakery menu.
                </span>
              </div>
            </div>
            <div className="feature-row reverse">
              <div>
                <MessageSquareText />
                <h3>Ask before you build.</h3>
                <p>
                  Prioritised questions put open decisions in front of the
                  client. Review, edit and confirm each answer.
                </p>
              </div>
              <div className="sample">
                <span className="kicker">
                  Clarification question · High priority
                </span>
                <blockquote>
                  Should customers be able to place orders online?
                </blockquote>
              </div>
            </div>
            <div className="feature-row">
              <div>
                <ListChecks />
                <h3>Hand over a usable brief.</h3>
                <p>
                  Edit the confirmed scope and copy it with a deliverables
                  checklist ready for project planning.
                </p>
              </div>
              <div className="sample">
                <span className="kicker">Deliverables checklist</span>
                {example.requirements.slice(0, 2).map((r) => (
                  <span key={r.id}>
                    <CheckCheck size={16} />
                    {r.description}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>
        <section className="wrap closing">
          <Mark />
          <h2>
            Bring your next <em>request.</em>
          </h2>
          <OpenLink>Start analysing</OpenLink>
        </section>
      </main>
      <footer>
        <div className="wrap navbar">
          <Link href="/">
            <Brand />
          </Link>
          <span>Built by Silicon Squad</span>
          <a
            href="#how"
            className="replay-intro"
            onClick={() => window.dispatchEvent(new Event(INTRO_REPLAY_EVENT))}
          >
            Replay Intro
          </a>
          <a href="#intro">Back to top ↑</a>
        </div>
      </footer>
    </>
  );
}
