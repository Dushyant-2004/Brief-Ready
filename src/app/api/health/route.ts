import { unmatchedRequest } from "@/server/api-fallback";

export const runtime = "nodejs";

export function GET() {
  return Response.json({ status: "ok", service: "BriefReady" });
}

// The original API validated JSON before returning its unmatched-route response.
export {
  unmatchedRequest as POST,
  unmatchedRequest as PUT,
  unmatchedRequest as PATCH,
  unmatchedRequest as DELETE,
};
