import { defineConfig } from "@playwright/test";

const inheritedEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string",
  ),
);

export default defineConfig({
  testDir: "./tests",
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:3100",
    channel: process.env.PLAYWRIGHT_CHANNEL,
    permissions: ["clipboard-read", "clipboard-write"],
  },
  webServer: [
    {
      command: "node tests/mock-groq-server.mjs",
      url: "http://127.0.0.1:3199/health",
      reuseExistingServer: true,
    },
    {
      command: "npm run start -- --hostname 127.0.0.1 --port 3100",
      url: "http://127.0.0.1:3100",
      reuseExistingServer: true,
      env: {
        ...inheritedEnv,
        ANALYZE_TRUST_PROXY: "true",
        GEMINI_API_KEY: "",
        Gemini_API_Key: "",
        GEMINI_BASE_URL: "http://127.0.0.1:3199/gemini",
        GROQ_API_KEY: "test-key",
        GROQ_MODEL: "openai/gpt-oss-120b",
        GROQ_BASE_URL: "http://127.0.0.1:3199",
        GROQ_TIMEOUT_MS: "1200",
        ANALYZE_RATE_LIMIT: "8",
      },
    },
  ],
});
