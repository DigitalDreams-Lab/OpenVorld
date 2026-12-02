// Quick thinking: one small question to an agent that is already installed and signed in on this computer (Claude Code, Codex,
// Antigravity, OpenCode, then any other the packs know), answered in JSON. It is for the jobs that need understanding but not a
// crew member: who a spoken sentence is for, a draft of a vorld from a link. There is nothing to set up and no key: the first
// agent found is used, on its fastest model for quick routing and its middle one for drafting. With none installed `thinking()`
// is false and callers use their rules (or say what to install).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { detected } from './vorld.mjs';
import * as claude from './agents/drivers/claude.mjs';
import * as codex from './agents/drivers/codex.mjs';
import * as antigravity from './agents/drivers/antigravity.mjs';
import * as opencode from './agents/drivers/opencode.mjs';
import * as command from './agents/drivers/command.mjs';

export class ThinkError extends Error { constructor(msg, status = 502) { super(msg); this.status = status; } }

// the order they are tried in; any other agent a pack describes with a `command` driver follows
const ORDER = ['claude-code', 'codex', 'antigravity', 'opencode'];

/** The agent to ask: the first of ORDER that was found, else any found agent that can answer one question. { id, spec } or null. */
export function agentOf(packs, found = detected().map((d) => d.id)) {
  const all = packs.byKind.providers?.providers?.providers ?? {};
  const usable = (id) => found.includes(id) && (ORDER.includes(id) || all[id]?.drivers?.command?.run);
  const id = [...ORDER, ...found].find(usable);
  return id ? { id, spec: all[id] } : null;
}
export const thinking = (packs) => !!agentOf(packs);

/** A JSON schema in Gemini's form (types in capitals), turned into the plain form for the prompt. */
const plainSchema = (s) => JSON.parse(JSON.stringify(s ?? {}), (k, v) => (k === 'type' && typeof v === 'string' ? v.toLowerCase() : v));

/** The first JSON object in a model's answer (some wrap it in prose or a code block). */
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
 * Ask and get JSON back: { system, prompt, schema, images: [{ mime, data (base64) }], timeoutMs, fast }. `fast` picks the agent's
 * fastest model (for routing); otherwise its middle one. No tools, no session, an empty work folder that is removed afterwards.
 * Images go only to Claude Code. Throws a ThinkError when no agent is installed, it fails, or the answer is not JSON.
 */
export async function askJson({ system, prompt, schema, images = [], timeoutMs = 60_000, fast = false }, { packs, agent = agentOf(packs) } = {}) {
  if (!agent) throw new ThinkError('install and sign in to an agent such as Claude Code, Codex, Antigravity or OpenCode on this computer', 503);
  const ask = `${system}\n\nAnswer with one JSON object only, matching this JSON schema:\n${JSON.stringify(plainSchema(schema))}`;
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'ov-think-'));
  const ac = new AbortController(), timer = setTimeout(() => ac.abort(), timeoutMs);
  const spec = agent.spec ?? {}, driver = Object.keys(spec.drivers ?? {})[0] ?? 'cli', d = spec.drivers?.[driver] ?? {};
  const common = { bin: d.detect?.[0] ? String(d.detect[0]) : undefined, system: ask, prompt, cwd, model: spec.models?.tiers?.[fast ? 'fast' : 'balanced'], signal: ac.signal, onEvent: () => {} };
  try {
    let r;
    if (agent.id === 'claude-code') r = await claude.run({ ...common, tools: [], allowed: [], images: images.map((i) => ({ type: i.mime, data: i.data })) });
    else if (agent.id === 'codex') r = await codex.run({ ...common });
    else if (agent.id === 'antigravity') r = await antigravity.run({ ...common });
    else if (agent.id === 'opencode') r = await opencode.run({ ...common });
    else r = await command.run({ ...common, spec: d });
    return firstJson(r?.text ?? '');
  } catch (e) {
    if (e instanceof ThinkError) throw e;
    throw new ThinkError(ac.signal.aborted ? `${spec.label ?? agent.id} took too long` : `${spec.label ?? agent.id}: ${String(e.message ?? e).slice(0, 200)}`);
  } finally { clearTimeout(timer); fs.rmSync(cwd, { recursive: true, force: true }); }
}
