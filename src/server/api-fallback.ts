import "server-only";
import { Readable } from "node:stream";
import type { ReadableStream as NodeStream } from "node:stream/web";
import { pipeline } from "node:stream/promises";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

const maxJsonBytes = 16 * 1024;
const invalid = (status = 400) => Response.json({ error: "Invalid request." }, { status });
const tooLarge = () => Response.json({ error: "Request too large." }, { status: 413 });

// Preserve the Express JSON parser's validation even on unmatched API requests.
// Count decompressed bytes while streaming, including when Content-Length is absent.
async function validateJson(request: Request): Promise<Response | undefined> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!request.body || contentType.split(";")[0].trim().toLowerCase() !== "application/json") return;

  const charset = /;\s*charset\s*=\s*"?([^";\s]+)/i.exec(contentType)?.[1] ?? "utf-8";
  if (!/^utf-/i.test(charset)) return invalid(415);
  let decoder: TextDecoder;
  try {
    decoder = new TextDecoder(charset);
  } catch {
    return invalid(415);
  }

  const encoding = (request.headers.get("content-encoding") ?? "identity").toLowerCase();
  if (!["identity", "gzip", "deflate", "br"].includes(encoding)) return invalid(415);
  if (encoding === "identity" && Number(request.headers.get("content-length")) > maxJsonBytes) return tooLarge();
  const source = Readable.fromWeb(request.body as NodeStream<Uint8Array>);
  let bytes = 0;
  const chunks: Buffer[] = [];
  async function collect(stream: AsyncIterable<Buffer>) {
    for await (const chunk of stream) {
      bytes += chunk.length;
      if (bytes > maxJsonBytes) throw new RangeError();
      chunks.push(chunk);
    }
  }
  try {
    if (encoding === "identity") await pipeline(source, collect);
    else {
      const decompress = encoding === "br" ? createBrotliDecompress() : encoding === "gzip" ? createGunzip() : createInflate();
      await pipeline(source, decompress, collect);
    }
    const text = decoder.decode(Buffer.concat(chunks));
    if (text.length) {
      const parsed: unknown = JSON.parse(text);
      if (parsed === null || typeof parsed !== "object") return invalid();
    }
  } catch {
    return bytes > maxJsonBytes ? tooLarge() : invalid();
  }
}

export async function unmatchedRequest(request: Request) {
  return (await validateJson(request)) ?? Response.json({ error: "Route not found." }, { status: 404 });
}
