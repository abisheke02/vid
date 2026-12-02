"use strict";
/**
 * ReelNex — shared LLM helper for JSON-returning planners (cut plan, b-roll plan).
 * Tries providers in order and returns the first that answers.
 * Order comes from LLM_PROVIDERS (comma list), default: gemini,openai,anthropic.
 * A provider with no API key set is skipped.
 */
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

// gemini-flash-latest tracks Google's current Flash model, so it survives version retirements.
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-flash-latest";

async function viaGemini({ system, user, maxTokens }) {
  // This key format only authenticates via x-goog-api-key (not Bearer / OpenAI-compat route).
  const request = () => fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
    {
      method: "POST",
      headers: { "x-goog-api-key": process.env.GEMINI_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        // Thinking models spend output tokens on reasoning too, so leave generous headroom.
        generationConfig: { responseMimeType: "application/json", maxOutputTokens: Math.max(maxTokens, 8192) },
      }),
    }
  );

  // 503 (demand spike) and 429 (rate limit) are usually transient — retry a couple of times.
  let res, data;
  for (let attempt = 0; attempt < 3; attempt++) {
    res = await request();
    data = await res.json();
    if (res.ok || (res.status !== 503 && res.status !== 429)) break;
    await new Promise(r => setTimeout(r, 2000 * (attempt + 1)));
  }
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${data.error?.message || "request failed"}`);
  const text = (data.candidates?.[0]?.content?.parts || []).filter(p => p.text).map(p => p.text).join("");
  if (!text) throw new Error("Gemini returned no text");
  return text;
}

async function viaOpenAI({ system, user, maxTokens }) {
  const OpenAI = require("openai");
  const oai = new OpenAI.default({ apiKey: process.env.OPENAI_API_KEY });
  const resp = await oai.chat.completions.create({
    model: "gpt-4o",
    max_tokens: maxTokens,
    messages: [{ role: "system", content: system }, { role: "user", content: user }],
    response_format: { type: "json_object" },
  });
  return resp.choices[0].message.content;
}

async function viaAnthropic({ system, user, maxTokens }) {
  const Anthropic = require("@anthropic-ai/sdk");
  const client = new Anthropic.default({ apiKey: process.env.ANTHROPIC_API_KEY });
  const response = await client.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: maxTokens,
    system,
    messages: [{ role: "user", content: user }],
  });
  return response.content[0].text.trim();
}

const PROVIDERS = {
  gemini:    { key: "GEMINI_API_KEY",    run: viaGemini },
  openai:    { key: "OPENAI_API_KEY",    run: viaOpenAI },
  anthropic: { key: "ANTHROPIC_API_KEY", run: viaAnthropic },
};

/** Returns { text, provider }. Throws only if every configured provider fails. */
async function completeJSON({ system, user, maxTokens = 4096 }) {
  const order = (process.env.LLM_PROVIDERS || "gemini,openai,anthropic")
    .split(",").map(s => s.trim()).filter(Boolean);
  const errors = [];

  for (const name of order) {
    const p = PROVIDERS[name];
    if (!p) continue;
    if (!process.env[p.key]) { errors.push(`${name}: no ${p.key} set`); continue; }
    try {
      const text = await p.run({ system, user, maxTokens });
      return { text, provider: name };
    } catch (err) {
      console.log(`      ${name} unavailable: ${String(err.message).slice(0, 100)}`);
      errors.push(`${name}: ${err.message}`);
    }
  }
  throw new Error(`No LLM provider succeeded — ${errors.join(" | ")}`);
}

module.exports = { completeJSON };
