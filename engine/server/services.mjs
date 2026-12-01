// Services (packs/core/services.yaml): who hears the founder, who speaks for the crew, who reads and searches the web, and
// the quick model for small jobs. Picked once per data folder and shared by every vorld:
//   <home>/services.json      the choice for each slot and its settings (no keys)
//   <home>/service-keys.json  keys pasted in Settings, owner-only, by provider id. Never sent to the browser again.
// A provider's key can also be an environment variable (services.yaml > providers.<id>.key, or a name typed in the key box);
// it is read when it is used. `serviceFor` is the only way the engine gets a key.
import fs from 'node:fs';
import path from 'node:path';
import { looksLikeEnvName } from './keys.mjs';

const bad = (msg) => { throw Object.assign(new Error(msg), { status: 400 }); };
const choicesFile = (home) => path.join(home, 'services.json');
const keysFile = (home) => path.join(home, 'service-keys.json');

function readJson(file) { try { const o = JSON.parse(fs.readFileSync(file, 'utf8')); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch { return {}; } }
function writeJson(file, o, mode = 0o600) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;                // written whole, then renamed
  fs.writeFileSync(tmp, JSON.stringify(o, null, 2) + '\n', { mode });
  fs.renameSync(tmp, file);
}

/** The catalog: { slots, providers } from the packs. */
export const catalogOf = (packs) => packs.byKind.services?.services ?? { slots: {}, providers: {} };

/** A provider's settings that apply to one slot (a voice is for speaking, not for hearing). */
const fieldsFor = (p, slot) => Object.entries(p?.fields ?? {}).filter(([, f]) => !Array.isArray(f?.slots) || f.slots.includes(slot));

/** An address someone typed: http(s) only, no credentials in it. */
function cleanUrl(v) {
  const s = String(v ?? '').trim().slice(0, 300);
  if (!s) return '';
  let u; try { u = new URL(s); } catch { bad(`not an address: ${s}`); }
  if (!/^https?:$/.test(u.protocol)) bad(`use an http or https address: ${s}`);
  if (u.username || u.password) bad('put the key in the key box, not in the address');
  return u.href.replace(/\/$/, '');
}

/** The choice for every slot: { slot: { provider, ...fields } }, defaults filled in. */
export function readServices(home, packs) {
  const cat = catalogOf(packs), saved = readJson(choicesFile(home)), out = {};
  for (const [slot, def] of Object.entries(cat.slots ?? {})) {
    const s = saved[slot] && typeof saved[slot] === 'object' ? saved[slot] : {};
    const provider = (def.providers ?? []).includes(s.provider) ? s.provider : def.default ?? 'none';
    const fields = {};
    for (const [k, f] of fieldsFor(cat.providers?.[provider], slot)) fields[k] = typeof s[k] === 'string' && s[k] ? s[k] : String(f?.default ?? '');
    out[slot] = { provider, ...fields, ...(typeof s.key_env === 'string' && looksLikeEnvName(s.key_env) ? { key_env: s.key_env } : {}) };
  }
  return out;
}

const storedKeys = (home) => readJson(keysFile(home));
/** The key a provider uses, and where it comes from: a stored key, a variable named in Settings, or the pack's variable. */
function keyOf(home, packs, provider, keyEnv, env = process.env) {
  const p = catalogOf(packs).providers?.[provider] ?? {};
  const stored = storedKeys(home)[provider];
  if (stored) return { key: stored, from: 'saved' };
  for (const name of [keyEnv, p.key].filter(Boolean)) if (env[name]) return { key: env[name], from: name };
  return { key: null, from: null };
}

/**
 * What the engine needs to call a slot's provider: { provider, ...fields, key }. `key` is null when there is none, and
 * `missing` says why the provider cannot be used yet (a key it needs is not set).
 */
export function serviceFor(home, packs, slot, env = process.env) {
  const s = readServices(home, packs)[slot] ?? { provider: 'none' };
  const p = catalogOf(packs).providers?.[s.provider] ?? {};
  const { key } = keyOf(home, packs, s.provider, s.key_env, env);
  const missing = p.key && !p.key_optional && !key ? `add a ${p.label ?? s.provider} key (or set ${s.key_env || p.key})` : null;
  return { ...s, key, ...(missing ? { missing } : {}) };
}

/** What the browser may see: the catalog, the choices and, per provider, whether a key is there. Never a key. */
export function servicesView(home, packs, env = process.env) {
  const cat = catalogOf(packs), choices = readServices(home, packs), stored = storedKeys(home);
  const providers = Object.fromEntries(Object.entries(cat.providers ?? {}).map(([id, p]) => {
    const keyEnv = Object.values(choices).find((c) => c.provider === id)?.key_env;
    const { from } = keyOf(home, packs, id, keyEnv, env);
    return [id, { label: p.label ?? id, note: p.note ?? '', site: p.site ?? '', key: p.key ?? null, key_optional: !!p.key_optional, fields: p.fields ?? {}, has_key: !!stored[id], key_from: from }];
  }));
  return { slots: cat.slots ?? {}, providers, choices };
}

/**
 * Save what Settings or the onboarding form sent: { slot: { provider, ...fields, key_input? } }. A typed `key_input` is a key
 * (kept in service-keys.json) or an environment variable name (kept with the choice); an empty one forgets the saved key.
 * Slots not sent keep their choice.
 */
export function saveServices(home, packs, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) bad('nothing to save');
  const cat = catalogOf(packs), saved = readJson(choicesFile(home)), keys = storedKeys(home);
  let keysChanged = false;
  for (const [slot, raw] of Object.entries(input)) {
    const def = cat.slots?.[slot];
    if (!def || !raw || typeof raw !== 'object') continue;
    const provider = String(raw.provider ?? '');
    if (!(def.providers ?? []).includes(provider)) bad(`${def.label ?? slot}: unknown choice "${provider.slice(0, 40)}"`);
    const p = cat.providers?.[provider] ?? {}, next = { provider };
    for (const [k] of fieldsFor(p, slot)) {
      if (raw[k] === undefined) { if (typeof saved[slot]?.[k] === 'string' && saved[slot].provider === provider) next[k] = saved[slot][k]; continue; }
      next[k] = k === 'base_url' ? cleanUrl(raw[k]) : String(raw[k] ?? '').trim().slice(0, 160);
    }
    if (saved[slot]?.provider === provider && saved[slot]?.key_env) next.key_env = saved[slot].key_env;
    if (typeof raw.key_input === 'string' && p.key !== undefined) {
      const typed = raw.key_input.trim();
      if (!typed) { if (provider in keys) { delete keys[provider]; keysChanged = true; } delete next.key_env; }
      else if (looksLikeEnvName(typed)) { next.key_env = typed; if (provider in keys) { delete keys[provider]; keysChanged = true; } }
      else { if (typed.length > 400) bad('that key is too long'); keys[provider] = typed; keysChanged = true; delete next.key_env; }
    }
    saved[slot] = next;
  }
  writeJson(choicesFile(home), saved, 0o644);
  if (keysChanged) { if (Object.keys(keys).length) writeJson(keysFile(home), keys); else fs.rmSync(keysFile(home), { force: true }); }
  return servicesView(home, packs);
}
