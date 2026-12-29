import Groq from "groq-sdk";

export const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";
export const DEFAULT_GROQ_TIMEOUT_MS = 25_000;

export interface GroqConfig {
  apiKey: string;
  model: string;
  timeoutMs: number;
}

export function readGroqConfig(): GroqConfig | null {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) return null;
  const timeout = Number(process.env.GROQ_TIMEOUT_MS);
  return {
    apiKey,
    model: process.env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL,
    timeoutMs:
      Number.isSafeInteger(timeout) && timeout > 0 ? Math.min(timeout, 60_000) : DEFAULT_GROQ_TIMEOUT_MS,
  };
}

export function createGroqClient(config: GroqConfig) {
  return new Groq({
    apiKey: config.apiKey,
    baseURL: process.env.GROQ_BASE_URL?.trim() || undefined,
    timeout: config.timeoutMs,
    maxRetries: 0,
    logLevel: "off",
  });
}
