# BriefReady

HackTheFuture Hackathon · Silicon Squad

Phase 1 turns three local sample requests into evidence-linked reviews, editable project briefs and deliverables checklists. Open the bakery example on the landing page to try the workflow. Custom input stays in the browser and receives a message explaining the demo limit.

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

Phase 1 requires no credentials. On a fresh checkout, you can copy the sanitised root `.env.example` to the ignored `.env.local`. The Groq and MongoDB placeholders are reserved for future server-side integrations.

Pages and API Route Handlers share the Next.js App Router under `src/app/`. The health handler runs in the Node.js runtime. The API fallback in `src/server/` preserves JSON errors and the 16 KiB body limit. Configure one Vercel project with the repository root and the Next.js preset.

## Review and export

Fixture source ranges refer to the original request. Missing information has no quoted evidence. Confirm an unclear item directly or answer its question with a complete scope statement. Confirmed answers enter the brief. Use the deliverable control when an answer describes work to deliver. Rejection immediately removes an item from both outputs. Editing a brief item updates its reviewed wording. Work is held in memory for the current review.

## Voice input specimen

`src/components/ui/glyph-mound-voice-input.tsx` is a self-contained client component used by the hero `ReviewSheet` in `src/components/landing.tsx`. It follows the shadcn-style component path `src/components/ui` (alias `@/components/ui`) and needs no extra packages, icons or assets.

- Props: `phrase` supplies the words the animation dictates, `variant` switches between `"glyph"` and `"dots"`, `autoPlay` loops the take, `height` sizes the stage, and `onTranscript` receives the completed transcript.
- In the hero it is passed `example.request.text`, so the voice demo replays the bakery request shown in the sheet above it.
- It is a scripted visual demo, not live microphone capture or speech recognition.
- Its Tailwind utilities read `--color-background`, `--color-foreground` and `--color-muted-foreground`, registered in the `@theme` block of `src/app/globals.css`; the component overrides them locally with light paper values so the card matches the source-review drawing.

## Verification

Run `npm run lint`, `npm run typecheck`, and `npm test` at the root. The last command builds the production application and tests its API. Run `npx playwright install chromium` and `npm run test:e2e` for the UI regression suite. To use an installed Google Chrome instead, set `PLAYWRIGHT_CHANNEL=chrome`. Both suites start or reuse the production application on port 3100. Use `npm run build` and `npm start` to serve the production build directly.

