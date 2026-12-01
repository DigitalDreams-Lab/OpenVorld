// Who sounds like what. Every crew member has a gender (their own, or the one of the avatar they wear) and, for Gradium, ONE voice
// from its catalog, different from everyone else's in the vorld. The catalog snapshot (voice-catalog.json) holds the best
// conversational voices per language and gender; the ids are public catalog data. Other speech providers pick a voice in the
// browser from the gender (voice.ts), so nothing is stored for them.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const LANGUAGES = ['en', 'fr', 'de', 'es', 'pt'];
const CATALOG = JSON.parse(fs.readFileSync(fileURLToPath(new URL('./voice-catalog.json', import.meta.url)), 'utf8')).voices;

export const cleanGender = (g) => { const v = String(g ?? '').trim().toLowerCase(); return v === 'male' || v === 'female' ? v : null; };
export const cleanLanguage = (l) => { const v = String(l ?? '').trim().toLowerCase().slice(0, 2); return LANGUAGES.includes(v) ? v : 'en'; };

const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

const rowsOf = (packs) => packs.byKind.default_art?.default_art?.characters?.rows ?? [];
/** The agent avatar rows of the art config: [{ id, gender }]. */
export const agentRows = (packs) => rowsOf(packs).filter((r) => r.for === 'agent').map((r) => ({ id: r.id, gender: cleanGender(r.gender) }));

/** The gender a crew member has: their own, or the one of the avatar they wear (a row of the art config). */
export function genderOf(ctx, m) {
  const own = cleanGender(m.gender); if (own) return own;
  if (m.role === 'companion') return cleanGender(rowsOf(ctx.packs).find((r) => r.for === 'companion')?.gender) ?? 'female';
  const rows = agentRows(ctx.packs);
  if (m.avatar) { const av = String(m.avatar).replace(/^portrait_/, ''); const r = rows.find((x) => x.id === av || x.id === `agent_${av}`); if (r?.gender) return r.gender; }
  const agents = (ctx.crew ?? []).filter((c) => c.role === 'agent'), k = Math.max(0, agents.findIndex((c) => c.id === m.id));
  return rows.length ? rows[k % rows.length].gender ?? 'female' : 'female';
}

/**
 * Give each person { id, gender } a Gradium voice: { id, name, language, gender }. The same voice never repeats while one of that
 * language and gender is left; `taken` are voice ids already in use. Spread by `seed` so two vorlds do not sound alike.
 */
export function pickVoices(people, { language = 'en', seed = '', taken = [] } = {}) {
  const used = new Set(taken), out = new Map();
  for (const p of people) {
    const gender = cleanGender(p.gender) ?? (hash(p.id) % 2 ? 'male' : 'female');
    const pool = CATALOG.filter((v) => v.language === language && v.gender === gender && !used.has(v.id)).slice(0, 18);
    const fallback = CATALOG.filter((v) => v.gender === gender && !used.has(v.id));
    const list = pool.length ? pool : fallback.length ? fallback : CATALOG.filter((v) => v.gender === gender);
    const v = list[hash(`${seed}/${p.id}`) % list.length];
    used.add(v.id);
    out.set(p.id, { id: v.id, name: v.name, language: v.language, gender });
  }
  return out;
}

/**
 * How each crew member sounds: { id: { gender, gradium: {id, name, language} } }. A voice saved in vorld.yaml (`voice`) is kept;
 * the others are picked in crew order, so nothing is written and the same vorld always sounds the same.
 */
export function speechOf(ctx) {
  const language = cleanLanguage(ctx.doc.language);
  const raw = ctx.doc.crew ?? [];
  const taken = raw.map((m) => m.voice?.id).filter(Boolean);
  const people = ctx.crew.map((c) => ({ id: c.id, gender: genderOf(ctx, { ...c, gender: raw.find((m) => m.id === c.id)?.gender }) }));
  const picked = pickVoices(people.filter((p) => !raw.find((m) => m.id === p.id)?.voice?.id), { language, seed: ctx.id, taken });
  return Object.fromEntries(people.map((p) => {
    const own = raw.find((m) => m.id === p.id)?.voice;
    const v = own?.id ? own : picked.get(p.id);
    return [p.id, { gender: p.gender, gradium: v ? { id: v.id, name: v.name, language: v.language ?? language } : null }];
  }));
}
