// Talking with the crew out loud. The browser records and plays; the server holds the keys and talks to the speech services the
// founder picked (services.mjs > listen and speak):
//   gradium        the browser opens Gradium's speech sockets itself with a short-lived single-use token from here
//   openai_speech  the browser sends a recording here and gets text back, and asks here for the audio of a sentence (OpenAI, or an
//                  open-source server such as Speaches or Kokoro-FastAPI): the key never reaches the page
//   openrouter     the same two calls, to OpenRouter (one key; models such as whisper and voxtral)
//   system         the crew speaks with this computer's own voices (in the browser; nothing here)
// It also decides who answers when the founder speaks to the whole crew.
import { serviceFor, catalogOf } from './services.mjs';
import { askJson, thinking } from './think.mjs';
import { mentionOf } from './parties.mjs';

const GRADIUM = 'https://api.gradium.ai/api';
/** The providers that hear and speak through this server with the OpenAI speech calls (OpenRouter has the same two endpoints). */
const OVER_HTTP = new Set(['openai_speech', 'openrouter']);
export class VoiceError extends Error { constructor(msg, status = 502) { super(msg); this.status = status; } }

/** What the browser needs to know to talk: which provider hears and which speaks, and whether each is ready. */
export function voiceConfig(home, packs) {
  const cat = catalogOf(packs);
  const slot = (name) => {
    const s = serviceFor(home, packs, name);
    const ready = s.provider !== 'none' && !s.missing && (!OVER_HTTP.has(s.provider) || !!s.base_url);
    return { provider: s.provider, label: cat.providers?.[s.provider]?.label ?? s.provider, ready, ...(s.missing ? { missing: s.missing } : {}), ...(OVER_HTTP.has(s.provider) && name === 'speak' ? { voice: s.voice || 'auto' } : {}) };
  };
  return { listen: slot('listen'), speak: slot('speak'), router: thinking(packs) };
}

/** A single-use token for one Gradium speech socket, valid a few minutes: { token, expires_at, tts, asr }. */
export async function speechToken(home, packs, { fetchImpl = fetch } = {}) {
  const s = ['listen', 'speak'].map((n) => serviceFor(home, packs, n)).find((x) => x.provider === 'gradium' && x.key);
  if (!s) throw new VoiceError('add a Gradium key in Settings > Voice', 503);
  const res = await fetchImpl(`${GRADIUM}/api-keys/token`, { headers: { 'x-api-key': s.key }, signal: AbortSignal.timeout(10_000) })
    .catch((e) => { throw new VoiceError(`could not reach Gradium (${e.message})`); });
  if (res.status === 401 || res.status === 403) throw new VoiceError('the Gradium key is not valid (Settings > Voice)', 401);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.token) throw new VoiceError(`Gradium: HTTP ${res.status}`);
  return { token: data.token, expires_at: data.expires_at, tts: 'wss://api.gradium.ai/api/speech/tts', asr: 'wss://api.gradium.ai/api/speech/asr' };
}

/** The OpenAI-compatible speech service for a slot, ready to call, or a VoiceError that says what to set up. */
function speechService(home, packs, slot) {
  const s = serviceFor(home, packs, slot);
  if (!OVER_HTTP.has(s.provider)) throw new VoiceError(`${slot === 'listen' ? 'hearing you' : 'the crew voices'} do not go through this server`, 409);
  if (!s.base_url) throw new VoiceError('give the speech server an address in Settings > Voice', 503);
  return s;
}
const auth = (s) => (s.key ? { authorization: `Bearer ${s.key}` } : {});
const host = (url) => { try { return new URL(url).host; } catch { return 'the speech server'; } };

/** Speech to text: a WAV recording in, the words out (POST <base>/audio/transcriptions). */
export async function transcribe(home, packs, audio, { language = 'en', fetchImpl = fetch } = {}) {
  const s = speechService(home, packs, 'listen');
  if (!Buffer.isBuffer(audio) || audio.length < 44) throw new VoiceError('nothing was recorded', 400);
  const form = new FormData();
  form.append('file', new Blob([audio], { type: 'audio/wav' }), 'speech.wav');
  form.append('model', s.stt_model || 'whisper-1');
  if (/^[a-z]{2}$/.test(language)) form.append('language', language);
  form.append('response_format', 'json');
  const res = await fetchImpl(`${s.base_url.replace(/\/$/, '')}/audio/transcriptions`, { method: 'POST', headers: auth(s), body: form, signal: AbortSignal.timeout(60_000) })
    .catch((e) => { throw new VoiceError(`could not reach ${host(s.base_url)} (${e.message})`); });
  const text = await res.text();
  if (!res.ok) throw new VoiceError(`${host(s.base_url)}: ${(() => { try { return JSON.parse(text)?.error?.message ?? JSON.parse(text)?.detail; } catch { return null; } })() ?? `HTTP ${res.status}`}`, res.status === 401 ? 401 : 502);
  try { return String(JSON.parse(text).text ?? '').trim(); } catch { return text.trim(); }
}

// Kokoro's voices, by gender: the "auto" voice gives every crew member one of these (Speaches and Kokoro-FastAPI know them).
const KOKORO = { female: ['af_heart', 'af_bella', 'af_nicole', 'af_sarah', 'af_sky', 'af_nova', 'af_river', 'bf_emma', 'bf_isabella'], male: ['am_michael', 'am_adam', 'am_echo', 'am_eric', 'am_liam', 'am_onyx', 'bm_george', 'bm_lewis'] };
const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
/** The voice a crew member speaks with on an OpenAI-compatible server: the one set in Settings, or ("auto") one that fits them. */
export const kokoroVoice = (setting, who, gender) => (setting && setting !== 'auto' ? setting : (KOKORO[gender === 'male' ? 'male' : 'female'])[hash(who) % KOKORO[gender === 'male' ? 'male' : 'female'].length]);

/** Text to speech: one sentence in, its audio out ({ mime, bytes }; POST <base>/audio/speech). */
export async function synthesize(home, packs, text, { who = '', gender = 'female', fetchImpl = fetch } = {}) {
  const s = speechService(home, packs, 'speak');
  const input = String(text ?? '').trim().slice(0, 1200);
  if (!input) throw new VoiceError('nothing to say', 400);
  const res = await fetchImpl(`${s.base_url.replace(/\/$/, '')}/audio/speech`, {
    method: 'POST', headers: { 'content-type': 'application/json', ...auth(s) }, signal: AbortSignal.timeout(60_000),
    body: JSON.stringify({ model: s.tts_model || 'tts-1', input, voice: s.provider === 'openrouter' ? (s.voice && s.voice !== 'auto' ? s.voice : 'en_paul_neutral') : kokoroVoice(s.voice, who, gender), response_format: 'mp3' }),
  }).catch((e) => { throw new VoiceError(`could not reach ${host(s.base_url)} (${e.message})`); });
  if (!res.ok) { const t = await res.text().catch(() => ''); throw new VoiceError(`${host(s.base_url)}: ${(() => { try { return JSON.parse(t)?.error?.message ?? JSON.parse(t)?.detail; } catch { return null; } })() ?? `HTTP ${res.status}`}`, res.status === 401 ? 401 : 502); }
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > 20 * 1024 * 1024) throw new VoiceError('the speech server sent too much audio');
  return { mime: /^audio\//.test(res.headers.get('content-type') ?? '') ? res.headers.get('content-type') : 'audio/mpeg', bytes };
}

const ALL = /\b(everyone|everybody|all of you|the whole (team|crew)|team|crew|alle|tous|todos|todo el equipo|todos vocês)\b/i;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A crew member called by name in the sentence ("Maya, how is the launch?"), the earliest name wins; otherwise null. */
export function nameCalled(ctx, text, members) {
  const t = String(text ?? '');
  let best = null;
  for (const id of members) {
    const m = ctx.member(id); if (!m) continue;
    for (const alias of new Set([m.name, m.name.split(/\s+/)[0]])) {
      const hit = new RegExp(`(?<![\\p{L}\\p{N}_])${esc(alias)}(?![\\p{L}\\p{N}_])`, 'iu').exec(t);
      if (hit && (!best || hit.index < best.at)) best = { id, at: hit.index };
    }
  }
  return best?.id ?? mentionOf(ctx, t, members) ?? null;
}

const SCHEMA = { type: 'OBJECT', properties: { who: { type: 'ARRAY', items: { type: 'STRING' }, description: 'The ids of the people who should answer: usually exactly one, at most three.' } }, required: ['who'] };

/**
 * Who answers when the founder speaks to the whole crew: someone called by name, else (a question for everyone) up to three, else the
 * one whose job fits the question best (the quick model, when one is set up), else the last speaker or the first member.
 * Returns member ids, never empty.
 */
export async function whoAnswers(ctx, text, members, { last = null } = {}) {
  const named = nameCalled(ctx, text, members);
  if (named) return [named];
  if (ALL.test(text)) return members.slice(0, 3);
  if (thinking(ctx.packs)) {
    const people = members.map((id) => { const m = ctx.member(id); return `${id}: ${m.name}, ${m.job || 'crew member'}. ${m.function || ''}`.trim(); }).join('\n');
    try {
      const out = await askJson({
        system: 'You route what the founder says out loud to the right crew member. Pick the one person whose job owns the topic. If it is a follow-up to the last speaker, pick the last speaker. Answer with ids from the list only.',
        prompt: `Crew:\n${people}\n\nLast speaker: ${last ?? 'nobody'}\nThe founder said: "${String(text).slice(0, 600)}"`,
        schema: SCHEMA, timeoutMs: 12_000, fast: true,
      }, { packs: ctx.packs });
      const picked = [...new Set((Array.isArray(out.who) ? out.who.map(String) : []).filter((id) => members.includes(id)))].slice(0, 3);
      if (picked.length) return picked;
    } catch { /* the router is a convenience: fall through to a safe choice */ }
  }
  return [members.includes(last) ? last : members[0]];
}
