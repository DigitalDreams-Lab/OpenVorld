// Quick thinking: one small, fast model call that answers in JSON, for the jobs that need understanding but not a crew member
// (who a spoken sentence is for, a draft of a vorld from a link). It uses the "think" service (services.mjs): Gemini, or any
// OpenAI-compatible model (Ollama, LM Studio, OpenRouter…). With no service picked, `thinking()` is false and callers use rules.
import { serviceFor } from './services.mjs';

const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';

export class ThinkError extends Error { constructor(msg, status = 502) { super(msg); this.status = status; } }

/** The think service, or null when none is set up (or its key is missing). */
export function thinker(home, packs) {
  const s = serviceFor(home, packs, 'think');
  if (!s || s.provider === 'none' || s.missing) return null;
  if (s.provider === 'openai_compatible' && !(s.base_url && s.model)) return null;
  return s;
}
export const thinking = (home, packs) => !!thinker(home, packs);

/** A JSON schema in Gemini's form (types in capitals), turned into the plain form for the prompt of an OpenAI-compatible model. */
const plainSchema = (s) => JSON.parse(JSON.stringify(s ?? {}), (k, v) => (k === 'type' && typeof v === 'string' ? v.toLowerCase() : v));

/** The first JSON object in a model's answer (some local models wrap it in prose or a code block). */
export function firstJson(text) {
  const s = String(text ?? '');
  try { return JSON.parse(s); } catch { /* look inside */ }
  const start = s.indexOf('{');
  for (let end = s.lastIndexOf('}'); start >= 0 && end > start; end = s.lastIndexOf('}', end - 1)) {
    try { return JSON.parse(s.slice(start, end + 1)); } catch { /* a shorter one */ }
  }
  throw new ThinkError('the model did not answer in JSON');
}

/**
 * Ask the quick model and get JSON back: { system, prompt, schema (Gemini style), images: [{ mime, data (base64) }], timeoutMs }.
 * Throws a ThinkError when there is no model, it cannot be reached, or the answer is not JSON.
 */
export async function askJson({ system, prompt, schema, images = [], timeoutMs = 8000, temperature = 0 }, { home, packs, fetchImpl = fetch } = {}) {
  const s = thinker(home, packs);
  if (!s) throw new ThinkError('pick a quick-thinking model in Settings > Voice and web', 503);
  const signal = AbortSignal.timeout(timeoutMs);
  if (s.provider === 'gemini') {
    const parts = [{ text: prompt }, ...images.map((i) => ({ inline_data: { mime_type: i.mime, data: i.data } }))];
    const res = await fetchImpl(`${GEMINI}/models/${encodeURIComponent(s.model || 'gemini-flash-latest')}:generateContent`, {
      method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': s.key },
      body: JSON.stringify({ system_instruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }], generationConfig: { temperature, responseMimeType: 'application/json', ...(schema ? { responseSchema: schema } : {}) } }),
    }).catch((e) => { throw new ThinkError(`could not reach Gemini (${e.message})`); });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ThinkError(`Gemini: ${data?.error?.message ?? `HTTP ${res.status}`}`, res.status === 401 || res.status === 403 ? 401 : 502);
    return firstJson(data?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '');
  }
  // any OpenAI-compatible model: the schema goes into the instructions, and JSON is asked for
  const content = images.length ? [{ type: 'text', text: prompt }, ...images.map((i) => ({ type: 'image_url', image_url: { url: `data:${i.mime};base64,${i.data}` } }))] : prompt;
  const res = await fetchImpl(`${s.base_url.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST', signal, headers: { 'content-type': 'application/json', ...(s.key ? { authorization: `Bearer ${s.key}` } : {}) },
    body: JSON.stringify({ model: s.model, temperature, response_format: { type: 'json_object' }, messages: [
      { role: 'system', content: `${system}\n\nAnswer with one JSON object only, matching this JSON schema:\n${JSON.stringify(plainSchema(schema))}` },
      { role: 'user', content },
    ] }),
  }).catch((e) => { throw new ThinkError(`could not reach ${new URL(s.base_url).host} (${e.message})`); });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ThinkError(`${new URL(s.base_url).host}: ${data?.error?.message ?? `HTTP ${res.status}`}`, res.status === 401 ? 401 : 502);
  return firstJson(data?.choices?.[0]?.message?.content ?? '');
}
