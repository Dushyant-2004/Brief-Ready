# BriefReady

HackTheFuture Hackathon · Silicon Squad

BriefReady turns a client project request into an evidence-linked review, editable project brief and deliverables checklist. The workspace sends requests to Groq for AI requirement extraction through `POST /api/analyze`, verifies source quotes against the original text and returns structured results for human review.

The landing hero also includes a Glyph Mound voice-input specimen: a mound of monospace glyphs rises in the source-review drawing, streams particles into the client message word by word, and loops the take.

## Local development

Use Node.js 22 LTS (22.13 or newer) or Node.js 24 LTS and npm. Run the application from the repository root.

```powershell
cd D:\BriefReady
npm install
npm run dev
```

Open http://localhost:3000 or http://localhost:3000/workspace. The same process serves http://localhost:3000/api/health.

## Configuration

Copy the sanitised root `.env.example` to the ignored `.env.local` and set `GROQ_API_KEY`. `GROQ_MODEL` defaults to `openai/gpt-oss-120b` and must support Groq Structured Outputs; an unsupported model value returns a safe 503, so set it to a supported model such as `openai/gpt-oss-120b`. `MONGODB_URI` is reserved for a future persistence phase.

`POST /api/analyze` accepts `{ "request": "..." }` up to 10,000 characters, runs in the Node.js runtime, and returns an `AnalysisResult`. Invalid input receives a safe 4xx error; provider failures receive safe 429/502/503/504 responses. Requests are sent to Groq, so do not submit confidential or personal information. The endpoint includes a per-instance in-memory rate limit and never logs request text, API keys, or raw model responses.

Pages and API Route Handlers share the Next.js App Router under `src/app/`. The health handler runs in the Node.js runtime. The API fallback in `src/server/` preserves JSON errors and the 16 KiB body limit. Configure one Vercel project with the repository root and the Next.js preset.

## Review and export

Source ranges refer to the original request. Missing information has no quoted evidence. Confirm an unclear item directly or answer its question with a complete scope statement. Confirmed answers enter the brief. Use the deliverable control when an answer describes work to deliver. Rejection immediately removes an item from both outputs. Editing a brief item updates its reviewed wording. Work is held in memory for the current review.

## Voice input specimen

`src/components/ui/glyph-mound-voice-input.tsx` is a self-contained client component used by the hero `ReviewSheet` in `src/components/landing.tsx`. It follows the shadcn-style component path `src/components/ui` (alias `@/components/ui`) and needs no extra packages, icons or assets.

- Props: `phrase` supplies the words the animation dictates, `variant` switches between `"glyph"` and `"dots"`, `autoPlay` loops the take, `height` sizes the stage, and `onTranscript` receives the completed transcript.
- In the hero it is passed `example.request.text`, so the voice demo replays the bakery request shown in the sheet above it.
- It is a scripted visual demo, not live microphone capture or speech recognition.
- Its Tailwind utilities read `--color-background`, `--color-foreground` and `--color-muted-foreground`, registered in the `@theme` block of `src/app/globals.css`; the component overrides them locally with light paper values so the card matches the source-review drawing.

## Intro animation

`src/components/brief-ready-intro.tsx` plays the BriefReady introduction on the homepage only, before `Landing`. It is server-rendered with an inline boot script that sets `data-br-intro="pending"` before first paint, so the homepage does not flash while the client hydrates. The intro plays once per browser session using `sessionStorage` key `briefready.intro.v1`, skips automatically for `prefers-reduced-motion: reduce`, and never mounts on `/workspace`, API routes or unknown pages. The footer "Replay Intro" button clears the session key and reopens the sequence; reduced-motion visitors can step through it manually. Artwork is served from `public/briefready/` in AVIF and WebP with a PNG fallback. If JavaScript never hydrates, an 8-second failsafe reveals the homepage.

## Verification

Run `npm run lint`, `npm run typecheck`, and `npm test` at the root. The last command builds the production application and tests its API. Run `npx playwright install chromium` and `npm run test:e2e` for the UI regression suite. The Playwright config starts a local mock Groq provider and points the test server at it, so tests do not spend live API credits. To use an installed Google Chrome instead, set `PLAYWRIGHT_CHANNEL=chrome`. Both suites start or reuse the production application on port 3100. Use `npm run build` and `npm start` to serve the production build directly.

