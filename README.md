# BriefReady

BriefReady is an AI-assisted project brief workspace built for the HackTheFuture Hackathon by Silicon Squad. It turns an informal client request into confirmed requirements, missing decisions, evidence-linked analysis, a client clarification flow, and a final deliverables checklist.

## Screenshots

### Landing page

![BriefReady landing page](public/screenshots/landing.png)

### Mobile landing view

![BriefReady landing page on mobile](public/screenshots/landing-mobile.png)

### Project request

![BriefReady project request step](public/screenshots/project-request.png)

### Review analysis

![BriefReady requirement review step](public/screenshots/review-analysis.png)

### Client clarification

![BriefReady client clarification step](public/screenshots/client-clarification.png)

### Final project brief

![BriefReady final project brief step](public/screenshots/final-brief.png)

## Features

- Converts free-form client requests into structured project requirements
- Links confirmed requirements back to exact source text
- Separates confirmed, unclear, and missing information
- Creates prioritized questions for client clarification
- Supports requirement editing, rejection, and deliverable selection
- Produces a reviewable project brief and checklist
- Copies the brief or checklist to the clipboard
- Downloads the completed brief as a PDF
- Preserves the active workspace in the current browser session
- Includes a scripted voice-input visual demonstration on the landing page

## How It Works

BriefReady guides a review through four steps:

1. **Project Request** - Paste a client message or select an example.
2. **Review Analysis** - Review confirmed requirements, unclear items, source evidence, and missing decisions.
3. **Client Clarification** - Record answers to prioritized questions or enter a custom response.
4. **Final Brief** - Edit the brief, copy it or the checklist, and download a PDF.

The workspace sends the original request to `POST /api/analyze`. Groq runs first. If it is unavailable or its analysis fails validation, the server tries the configured Gemini fallback. The server validates either response and checks source quotes against the original text before returning the same typed `AnalysisResult`.

## Tech Stack

- Next.js 16 App Router
- React 19
- TypeScript
- Tailwind CSS
- Groq and Gemini APIs
- Zod
- PDFMake
- Playwright

## Getting Started

### Requirements

- Node.js 22 LTS (22.13 or newer), or Node.js 24 LTS
- npm
- A Groq API key

### Installation

```powershell
cd D:\BriefReady
npm install
```

### Environment Configuration

Copy the sanitised example file:

```powershell
Copy-Item .env.example .env.local
```

Configure [`.env.local`](.env.local) with:

```env
GROQ_API_KEY=your_groq_api_key
GROQ_MODEL=openai/gpt-oss-120b
```

`GROQ_MODEL` defaults to `openai/gpt-oss-120b` and must support Groq Structured Outputs. `MONGODB_URI` is reserved for a future persistence phase.

### Run Locally

```powershell
npm run dev
```

Open:

- http://localhost:3000 - landing page
- http://localhost:3000/workspace - project brief workspace
- http://localhost:3000/api/health - health endpoint

## Workspace Usage

1. Open `/workspace`.
2. Paste a client request or choose an example.
3. Run the request analysis.
4. Select requirement evidence to review its source range.
5. Edit, confirm, deliver, or reject items where needed.
6. Continue to client questions and record responses.
7. Review and edit the final brief.
8. Copy the brief, copy the checklist, or download the PDF.

Work remains in browser session storage until a new analysis starts.

## API

### Health check

```text
GET /api/health
```

### Analyse a project request

```text
POST /api/analyze
Content-Type: application/json

{
  "request": "We need a website for our bakery..."
}
```

- Maximum request length: 10,000 characters
- Runtime: Node.js
- Successful output: `AnalysisResult`
- Invalid input: safe 4xx response
- Provider and network failures: safe 429, 502, 503, or 504 response
- Includes an in-memory per-instance rate limit

Do not submit confidential or personal information. Request text, API keys, and raw model responses are not logged.

## Project Structure

```text
src/app/               Next.js pages and API route handlers
src/components/        Landing and workspace UI
src/components/ui/     Reusable UI and visual components
src/fixtures/          Example project requests
src/lib/               Models, analysis helpers, and brief generation
src/server/            API handlers and AI provider integrations
public/briefready/     Landing artwork
public/screenshots/    README screenshots
tests/                 Playwright and API tests
```

## Voice Input Specimen

The landing page uses `src/components/ui/glyph-mound-voice-input.tsx` as a scripted visual demo. It animates a transcript from the displayed bakery example and supports glyph or dot variants.

This component is not live microphone capture or speech recognition. It does not require a microphone or recording permission.

## Intro Animation

The homepage introduction in `src/components/brief-ready-intro.tsx`:

- Runs only on the homepage
- Plays once per browser session
- Respects `prefers-reduced-motion`
- Supports replay from the footer
- Never mounts on `/workspace` or API routes
- Has an 8-second failsafe if JavaScript does not hydrate

## Verification

Run the lint, type, build, and unit/API checks:

```powershell
npm run lint
npm run typecheck
npm test
```

Install Chromium and run the UI regression suite:

```powershell
npx playwright install chromium
npm run test:e2e
```

The Playwright suite starts or reuses a production app on port 3100 and uses local mock Groq and Gemini endpoints, so UI tests do not spend live API credits. Set `PLAYWRIGHT_CHANNEL=chrome` to use an installed Google Chrome browser.

To build and serve the production application directly:

```powershell
npm run build
npm start
```

## Deployment

Configure one Vercel project with:

- Repository root: project root
- Framework preset: Next.js

Set server-side `GROQ_API_KEY` for the primary provider and `GEMINI_API_KEY` for automatic fallback. The existing `Gemini_API_Key` spelling also works. Model overrides are `GROQ_MODEL` and `GEMINI_MODEL`. Each provider gets a 25-second budget by default, including Groq's structured-output retries. The analysis route declares a 90-second Vercel function limit to allow time for both providers.

Each instance admits eight concurrent analyses and eight requests per minute by default. Set `ANALYZE_RATE_LIMIT` to adjust the minute limit. For per-client limits, set `ANALYZE_TRUST_PROXY=true` only behind an ingress that controls the rightmost forwarded IP and prevents direct origin access. Otherwise callers share the instance limit. Multi-instance deployments need a shared ingress quota for a deployment-wide limit.

The `MONGODB_URI` setting is not required by the current implementation.
