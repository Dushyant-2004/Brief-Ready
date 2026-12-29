import { isIP } from "node:net";
import { AnalysisError, analyseRequest } from "@/server/ai/analyze-request";
import {
  analyzeRequestSchema,
  MAX_REQUEST_BYTES,
  MAX_REQUEST_LENGTH,
} from "@/server/ai/analysis-schema";

export const runtime = "nodejs";
export const maxDuration = 90;

const WINDOW_MS = 60_000;
const configuredLimit = Number(process.env.ANALYZE_RATE_LIMIT);
const MAX_REQUESTS =
  Number.isInteger(configuredLimit) && configuredLimit > 0
    ? configuredLimit
    : 8;

// ponytail: in-memory per-instance window; use shared storage if abuse persists across instances.
let inFlight = 0;
const recentRequests = new Map<string, number[]>();

function clientKey(request: Request) {
  if (process.env.ANALYZE_TRUST_PROXY !== "true") return "local";
  const ip = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim()
    || request.headers.get("x-real-ip")?.trim();
  return ip && isIP(ip) ? ip : "local";
}

function checkRateLimit(key: string) {
  const now = Date.now();
  const recent = (recentRequests.get(key) ?? []).filter(
    (time) => now - time < WINDOW_MS,
  );
  if (recent.length >= MAX_REQUESTS) {
    recentRequests.set(key, recent);
    return Math.max(1, Math.ceil((WINDOW_MS - (now - recent[0])) / 1000));
  }
  recent.push(now);
  recentRequests.set(key, recent);
  if (recentRequests.size > 1000) {
    for (const [entry, times] of recentRequests)
      if (!times.some((time) => now - time < WINDOW_MS))
        recentRequests.delete(entry);
    if (recentRequests.size > 1000) {
      const oldest = recentRequests.keys().next().value;
      if (oldest) recentRequests.delete(oldest);
    }
  }
  return 0;
}

const errorResponse = (status: number, error: string, headers?: HeadersInit) =>
  Response.json({ error }, { status, headers });

async function readRequestBody(request: Request) {
  const contentType =
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ??
    "";
  if (contentType !== "application/json")
    return errorResponse(415, "Send the request as JSON.");
  if (
    (request.headers.get("content-encoding") ?? "identity").toLowerCase() !==
    "identity"
  )
    return errorResponse(415, "Compressed requests are not supported.");
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BYTES)
    return errorResponse(413, "Request too large.");
  if (!request.body) return errorResponse(400, "Invalid request.");

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_REQUEST_BYTES) {
        await reader.cancel();
        return errorResponse(413, "Request too large.");
      }
      chunks.push(value);
    }
    const body = new Uint8Array(bytes);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const text = new TextDecoder("utf-8", { fatal: true }).decode(body);
    return text;
  } catch {
    return errorResponse(400, "Invalid request.");
  }
}

export async function POST(request: Request) {
  let retryAfter: number;
  try {
    retryAfter = checkRateLimit(clientKey(request));
  } catch {
    return errorResponse(500, "Analysis failed. Please try again.");
  }
  if (retryAfter)
    return errorResponse(
      429,
      "Too many analysis requests. Please wait a moment and try again.",
      { "Retry-After": String(retryAfter) },
    );

  const body = await readRequestBody(request);
  if (body instanceof Response) return body;

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(body);
  } catch {
    return errorResponse(400, "Invalid request.");
  }
  const parsed = analyzeRequestSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return errorResponse(400, "Invalid request body.");
  }
  const clientRequest = parsed.data.request;
  if (!clientRequest.trim() || clientRequest.length > MAX_REQUEST_LENGTH) {
    return errorResponse(
      400,
      `Enter a project request between 1 and ${MAX_REQUEST_LENGTH.toLocaleString("en-US")} characters.`,
    );
  }

  if (inFlight >= 8)
    return errorResponse(429, "Analysis is busy. Please try again shortly.", { "Retry-After": "2" });
  inFlight++;
  try {
    const result = await analyseRequest(clientRequest, request.signal);
    return Response.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof AnalysisError)
      return errorResponse(error.status, error.message);
    return errorResponse(500, "Analysis failed. Please try again.");
  } finally {
    inFlight--;
  }
}

export function GET() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
