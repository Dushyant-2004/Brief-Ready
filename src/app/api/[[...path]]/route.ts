import { unmatchedRequest } from "@/server/api-fallback";

export const runtime = "nodejs";

export {
  unmatchedRequest as GET,
  unmatchedRequest as POST,
  unmatchedRequest as PUT,
  unmatchedRequest as PATCH,
  unmatchedRequest as DELETE,
};
