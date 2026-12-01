// A vorld: one folder in <home>/vorlds/<id>/ with vorld.yaml (name, what it is for, the crew, settings), plus the
// files the engine keeps beside it (grants.yaml, threads/, parties/, saves/, workbenches/, houses/). The context below is what
// every other module reads: packs, the vorld document, the crew as plain member views, and the map plan.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import spawn from 'cross-spawn';
import YAML from 'yaml';
import { loadPacks, packRoots, homeDir, readYaml, REPO, resolveTheme } from '../../tools/lib/packs.mjs';
import { planScenery, newSeed } from '../../tools/lib/scenery.mjs';
import { officePlan } from './office.mjs';
import { addCliDirs } from '../../tools/lib/cli-path.mjs';
import { checkProject } from './benches.mjs';
import { DATA_SCHEMA, isNewer, migrateDoc, newerMessage, schemaOf } from './schema.mjs';
import { cleanGender, cleanLanguage, agentRows } from './voices.mjs';

const core = loadPacks([path.join(REPO, 'packs', 'core')]);
addCliDirs(core.byKind.providers?.providers?.bin_dirs);
export const HOME = process.env.OPENVORLD_HOME ? path.resolve(process.env.OPENVORLD_HOME) : homeDir(core.byKind.defaults?.defaults);
const vorldsDir = () => path.join(HOME, 'vorlds');
export const allPacks = () => loadPacks(packRoots(HOME));

const bad = (msg, status = 400) => { throw Object.assign(new Error(msg), { status }); };
const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
/** How a vorld is shown (defaults.yaml > modes): 'village' (the default, also for every vorld made before modes) or 'office'. */
export const MODES = ['village', 'office'];
export const modeOf = (doc) => (doc?.mode === 'office' ? 'office' : 'village');
/** The modes a new vorld can pick, with their words, for the onboarding form. */
export function modesFor(packs = allPacks()) {
  const defs = packs.byKind.defaults?.defaults?.modes ?? {};
  return MODES.map((id) => {
    const d = defs[id] ?? {}, theme = resolveTheme(packs.byKind, d.theme ?? 'default') ?? resolveTheme(packs.byKind, 'default') ?? {};
    return { id, label: d.label ?? id, description: d.description ?? '', theme: { id: theme.id ?? 'default', companion: theme.companion ?? {}, agent_names: theme.agent_names ?? [], areas: theme.areas ?? {}, private_place: theme.private_place ?? 'house' } };
  });
}
export const slug = (s) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

// ---------- providers on this machine ----------
let detectedCache = null;
/** Agent CLIs found on this machine (providers.yaml > drivers.<driver>.detect). Cached; `force` probes again. */
export function detected(force = false) {
  if (detectedCache && !force) return detectedCache;
  const pack = allPacks().byKind.providers?.providers ?? {};
  addCliDirs(pack.bin_dirs);
  detectedCache = [];
  for (const [id, p] of Object.entries(pack.providers ?? {})) {
    const probe = Object.values(p.drivers ?? {}).find((d) => d?.detect)?.detect;
    if (!probe) continue;
    const r = spawn.sync(String(probe[0]), probe.slice(1).map(String), { encoding: 'utf8', timeout: 5000 });
    if (r.status === 0) detectedCache.push({ id, label: p.label, version: String(r.stdout || r.stderr).trim().split('\n')[0] });
  }
  return detectedCache;
}

/** The message the founder copies to an AI that was not found, so it can add itself in a user pack (providers.yaml > add_yourself). */
export function addYourselfMessage() {
  const pack = allPacks().byKind.providers?.providers ?? {};
  const platform = { win32: 'Windows', darwin: 'macOS', linux: 'Linux' }[process.platform] ?? process.platform;
  const known = Object.entries(pack.providers ?? {}).filter(([, p]) => p.drivers?.cli?.detect)
    .map(([id, p]) => `${id}: ${p.label}, looks for "${p.drivers.cli.detect[0]}"${p.models?.source === 'command' ? ` and lists models with models.command ${JSON.stringify(p.models.command)}` : ''}`).join('; ');
  const vars = { platform, packs_dir: path.join(HOME, 'packs').split(path.sep).join('/'), found: detected().map((d) => d.label).join(', ') || 'none', known };
  return String(pack.add_yourself ?? '').replace(/\{(\w+)\}/g, (all, k) => vars[k] ?? all);
}

// ---------- listing and loading ----------
export function listVorlds() {
  if (!fs.existsSync(vorldsDir())) return [];
  return fs.readdirSync(vorldsDir()).filter((id) => fs.existsSync(path.join(vorldsDir(), id, 'vorld.yaml'))).map((id) => {
    const w = readYaml(path.join(vorldsDir(), id, 'vorld.yaml'));
    return { id, name: w.name, about: w.about, mode: modeOf(w), created_at: w.created_at, ...(isNewer(w) ? { newer: true } : {}) };
  }).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
}

/** The plain view of one crew member that every module uses. */
function memberView(m, order, packs, theme, doc) {
  const role = m.role === 'companion' ? 'companion' : 'agent';
  const def = packs.byKind.role?.[role] ?? {};
  return {
    id: m.id, role, order,
    name: m.name || (role === 'companion' ? theme.companion?.name : null) || m.id,
    job: m.job || def.job || '',
    function: m.function || '',
    gender: m.gender ?? null, intro: m.intro ?? '', objectives: Array.isArray(m.objectives) ? m.objectives : [],
    avatar: m.avatar ? String(m.avatar).replace(/^portrait_/, '') : null,
    voice: m.personality || (role === 'companion' ? theme.companion?.voice_style : theme.agent_voice) || 'a friendly voice',
    look: role === 'companion' ? { form: m.form ?? theme.companion?.form ?? 'creature', species: m.species ?? theme.companion?.species ?? 'bee' } : null,
    brain: m.brain ?? null,
    benches: m.benches ?? [], default_bench: m.default_bench ?? 'main',
    prompt: def.prompt ?? 'You are {name}.',
    model_tier: def.model_tier ?? 'balanced',
    home: m.home ?? `${m.name ?? m.id}'s ${theme.areas?.home ?? 'house'}`,
    vorld: doc.name,
  };
}

const cache = new Map();
export function vorldCtx(id, { fresh = false } = {}) {
  if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(String(id))) bad('bad vorld id');
  const dir = path.join(vorldsDir(), id);
  if (!fs.existsSync(path.join(dir, 'vorld.yaml'))) bad('vorld not found', 404);
  if (!fresh && cache.has(id)) return cache.get(id);
  const packs = loadPacks(packRoots(HOME, dir));
  let doc = readYaml(path.join(dir, 'vorld.yaml'));
  if (isNewer(doc)) bad(newerMessage(doc), 409);       // never read or change data from a newer OpenVorld
  if (doc.schema !== DATA_SCHEMA) { migrateOne(id); doc = readYaml(path.join(dir, 'vorld.yaml')); }   // a vorld copied in while the app runs
  const theme = resolveTheme(packs.byKind, doc.theme ?? packs.byKind.defaults?.defaults?.theme ?? 'default') ?? {};
  const crew = (doc.crew ?? []).map((m, i) => memberView(m, i, packs, theme, doc));
  const ctx = {
    home: HOME, id, dir, packs, doc, theme, crew, mode: modeOf(doc),
    interactions: packs.byKind.interactions?.interactions ?? {},
    providers: packs.byKind.providers?.providers?.providers ?? {},
    member: (mid) => crew.find((c) => c.id === mid) ?? null,
    companionId: crew.find((c) => c.role === 'companion')?.id ?? null,
  };
  ctx.scenery = () => (ctx._plan ??= planOf(ctx));
  cache.set(id, ctx);
  return ctx;
}

/** Edit vorld.yaml through a function, then reload the context. */
export function saveVorld(ctx, mutate) {
  const file = path.join(ctx.dir, 'vorld.yaml');
  const doc = readYaml(file);
  mutate(doc);
  writeDoc(ctx.dir, doc);
  cache.delete(ctx.id);
  return vorldCtx(ctx.id);
}
/** vorld.yaml is written to a temporary file and renamed, so a crash or a full disk never leaves half a file. */
const writeDoc = (dir, doc) => {
  const file = path.join(dir, 'vorld.yaml'), tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, `# An OpenVorld vorld. Edit freely while the game is closed.\n${YAML.stringify(doc)}`);
  fs.renameSync(tmp, file);
};

/**
 * Bring one vorld up to the current data format: its vorld.yaml is copied to <vorld>/backups/ first, then migrated.
 * A vorld from a newer OpenVorld is left exactly as it is. Returns what happened.
 */
function migrateOne(id) {
  const dir = path.join(vorldsDir(), id), file = path.join(dir, 'vorld.yaml');
  const doc = readYaml(file);
  if (isNewer(doc)) return { id, status: 'newer', schema: schemaOf(doc) };
  if (doc.schema === DATA_SCHEMA) return { id, status: 'current' };
  const from = schemaOf(doc), steps = migrateDoc(doc);
  fs.mkdirSync(path.join(dir, 'backups'), { recursive: true });
  const backup = path.join(dir, 'backups', `vorld-schema${from}-${new Date().toISOString().replace(/[:.]/g, '-')}.yaml`);
  fs.copyFileSync(file, backup);
  writeDoc(dir, doc);
  return { id, status: 'migrated', from, to: DATA_SCHEMA, steps: steps.map((m) => m.note), backup };
}

/** Run at start-up: every vorld on disk, once. A vorld that cannot be migrated is reported and left alone. */
export function migrateVorlds() {
  if (!fs.existsSync(vorldsDir())) return [];
  return fs.readdirSync(vorldsDir()).filter((id) => fs.existsSync(path.join(vorldsDir(), id, 'vorld.yaml'))).map((id) => {
    try { return migrateOne(id); } catch (e) { return { id, status: 'error', error: e.message }; }
  }).filter((r) => r.status !== 'current');
}

/** The map: in a village, houses for every agent around the plaza, seeded so two vorlds differ; in an office, a desk for each (office.mjs). */
function planOf(ctx) {
  if (ctx.mode === 'office') return officePlan({ agents: ctx.crew.filter((c) => c.role !== 'companion').length, seed: ctx.doc.seed ?? ctx.id });
  const defs = ctx.packs.byKind.scenery?.scenery ?? {};
  return planScenery(defs, { seed: ctx.doc.seed ?? ctx.id, mood: ctx.doc.mood ?? 'auto', biome: ctx.doc.biome ?? 'auto', homes: ctx.crew.filter((c) => c.role !== 'companion').length });
}

// ---------- the profile ----------
const textBlock = (v, n) => (typeof v === 'string' ? v.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, n) : '');
/** A member's objectives: a list, or one per line; at most 5 of 200 characters. */
export const cleanObjectives = (v) => (Array.isArray(v) ? v : typeof v === 'string' ? v.split('\n') : []).map((o) => str(String(o ?? '').replace(/^[-*•]\s*/, ''), 200)).filter(Boolean).slice(0, 5);
/** A website as typed ("acme.com"), as an https URL, or '' when it is not one. */
export function cleanWebsite(v) {
  const s = str(v, 300); if (!s) return '';
  try { const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`); return /^https?:$/.test(u.protocol) && u.hostname.includes('.') && !u.username && !u.password ? u.href : ''; } catch { return ''; }
}
/**
 * The vorld's profile, as the form or Settings sent it: { website, slogan, mission, brief, brand: { colors, voice }, language }.
 * Only the fields that were sent are returned, so an update leaves the others alone. Every crew member reads it (runner.mjs).
 */
export function cleanProfile(input = {}) {
  const out = {};
  if (input.website !== undefined) out.website = cleanWebsite(input.website);
  if (input.slogan !== undefined) out.slogan = str(input.slogan, 120);
  if (input.mission !== undefined) out.mission = str(input.mission, 400);
  if (input.brief !== undefined) out.brief = textBlock(input.brief, 6000);
  if (input.language !== undefined) out.language = cleanLanguage(input.language);
  if (input.brand && typeof input.brand === 'object') {
    out.brand = {};
    if (input.brand.colors !== undefined) out.brand.colors = [...new Set((Array.isArray(input.brand.colors) ? input.brand.colors : []).map((c) => String(c).trim().toLowerCase()).filter((c) => /^#[0-9a-f]{6}$/.test(c)))].slice(0, 6);
    if (input.brand.voice !== undefined) out.brand.voice = str(input.brand.voice, 200);
  }
  return out;
}
/** Write a cleaned profile into a vorld document: empty values are removed, so the file only holds what was given. */
export function applyProfile(doc, profile) {
  for (const k of ['website', 'slogan', 'mission', 'brief', 'language']) if (profile[k] !== undefined) { if (profile[k]) doc[k] = profile[k]; else delete doc[k]; }
  if (profile.brand) {
    const brand = { ...(doc.brand ?? {}), ...profile.brand };
    if (!brand.colors?.length) delete brand.colors;
    if (!brand.voice) delete brand.voice;
    if (Object.keys(brand).length) doc.brand = brand; else delete doc.brand;
  }
  return doc;
}

// ---------- the crew ----------
const BRAIN = (b) => (b && typeof b === 'object' ? { provider: str(b.provider, 40) || 'none', ...(str(b.model, 120) ? { model: str(b.model, 120) } : {}), ...(str(b.name, 40) ? { name: str(b.name, 40) } : {}) } : undefined);
/** A clean crew member from client input (name, job, description, personality, brain, folder). */
export function cleanMember(input, taken, role = 'agent') {
  const name = str(input.name, 40);
  if (!name) bad('a crew member needs a name');
  let id = slug(name) || role, n = 1;
  while (taken.has(id)) id = `${slug(name) || role}-${++n}`;
  taken.add(id);
  const m = { id, role, name };
  if (str(input.job, 40)) m.job = str(input.job, 40);
  if (str(input.function, 400)) m.function = str(input.function, 400);
  if (str(input.personality, 200)) m.personality = str(input.personality, 200);
  if (str(input.avatar, 40)) m.avatar = str(input.avatar, 40).replace(/^portrait_/, '');
  if (cleanGender(input.gender)) m.gender = cleanGender(input.gender);
  if (str(input.intro, 300)) m.intro = str(input.intro, 300);
  const objectives = cleanObjectives(input.objectives); if (objectives.length) m.objectives = objectives;
  if (role === 'companion') { m.form = ['robot', 'creature', 'person'].includes(input.form) ? input.form : 'creature'; if (m.form === 'creature') m.species = slug(input.species) || 'bee'; }
  const brain = BRAIN(input.brain); if (brain) m.brain = brain;
  return m;
}

/** Delete a vorld for good: its folder under the data folder goes (crew, chats, memory, vaults). Folders it worked on elsewhere stay. */
export function deleteVorld(id) {
  vorldCtx(id);                                                       // checks the id and that it exists
  const dir = path.resolve(vorldsDir(), id);
  if (path.dirname(dir) !== path.resolve(vorldsDir())) bad('bad vorld id');
  fs.rmSync(dir, { recursive: true, force: true });
  cache.delete(id);
}

// ---------- creating a vorld ----------
/**
 * Found a vorld from the onboarding form: { name, about, template, project, companion: {name, form, species, brain}, crew: [{name, job, function,
 * gender, intro, objectives}], brain }, and the profile drafted from a link or typed in (cleanProfile).
 * `project` is an existing folder the crew works on together; without one the vorld gets its own <vorld>/project.
 * The template adds its starter parties (members point at crew members by their index in the template's crew).
 */
export function createVorld(input) {
  const packs = allPacks();
  const mode = MODES.includes(input.mode) ? input.mode : 'village';
  // an office wears its mode's theme (desks, the Meeting Room, a secretary); a village the default theme, as before
  const themeId = mode === 'office' ? packs.byKind.defaults?.defaults?.modes?.office?.theme ?? 'office' : packs.byKind.defaults?.defaults?.theme ?? 'default';
  const theme = resolveTheme(packs.byKind, themeId) ?? resolveTheme(packs.byKind, 'default') ?? {};
  const name = str(input.name, 60);
  if (!name) bad('give your vorld a name');
  const template = packs.byKind.template?.[input.template] ?? packs.byKind.template?.blank ?? { crew: [], parties: [] };
  let id = slug(name) || 'vorld', n = 1;
  fs.mkdirSync(vorldsDir(), { recursive: true });
  while (fs.existsSync(path.join(vorldsDir(), id))) id = `${slug(name) || 'vorld'}-${++n}`;
  const project = input.project ? checkProject({ packs, dir: path.join(vorldsDir(), id) }, String(input.project).trim()) : null;
  const taken = new Set(['founder']);
  const brain = BRAIN(input.brain);
  // the office's companion is its secretary: always a person (the office art draws one at the reception)
  const companion = cleanMember({ ...theme.companion, ...(input.companion ?? {}), ...(mode === 'office' ? { form: 'person' } : {}), brain: input.companion?.brain ?? brain }, taken, 'companion');
  // `slot` = the member's index in the template's crew, so starter parties still find them after edits in the form
  const given = Array.isArray(input.crew) ? input.crew : (template.crew ?? []).map((c, i) => ({ ...c, name: theme.agent_names?.[i], slot: i }));
  const bySlot = new Map();
  const crew = given.slice(0, 30).filter((c) => str(c?.name, 40)).map((c) => { const m = cleanMember({ brain, ...c }, taken); if (Number.isInteger(c.slot)) bySlot.set(c.slot, m.id); return m; });
  // a member drafted with a gender wears a face of that gender (the first one not yet taken), unless a face was picked
  const rows = agentRows(packs), worn = new Set(crew.map((m) => m.avatar).filter(Boolean));
  for (const m of crew) {
    if (m.avatar || !m.gender) continue;
    const row = rows.find((r) => r.gender === m.gender && !worn.has(r.id)) ?? rows.find((r) => r.gender === m.gender);
    if (row) { m.avatar = row.id; worn.add(row.id); }
  }
  const dir = path.join(vorldsDir(), id);
  fs.mkdirSync(path.join(dir, 'workbenches'), { recursive: true });
  if (!project) fs.mkdirSync(path.join(dir, 'project'), { recursive: true });
  const doc = { id, name, about: str(input.about, 400), ...(project ? { project } : {}), template: template.id ?? 'blank', ...(mode === 'office' ? { mode } : {}), theme: theme.id ?? 'default', seed: newSeed(), created_at: new Date().toISOString(), schema: DATA_SCHEMA, crew: [companion, ...crew] };
  applyProfile(doc, cleanProfile(input));
  writeDoc(dir, doc);
  return { id, starters: (template.parties ?? []).map((p) => ({ name: p.name, goal: p.goal, members: (p.members ?? []).map((i) => bySlot.get(i)).filter(Boolean) })) };
}

export const newId = () => crypto.randomUUID();
