// Start from a link: one job per website, run here while the new-vorld form shows its progress (polling). The steps:
//   1. open the site        (the page itself: text, colors, logo)                   site.mjs, public addresses only
//   2. read the key pages   (about, product, pricing…: the ones its own links point to)
//   3. draft the vorld      (profile, brief, brand, a crew with jobs and objectives)  the first agent installed here (think.mjs, designer.mjs)
// Nothing is created here: the draft fills the form, and the founder changes what they like before founding the vorld.
// A failed page read only costs that step; the draft still comes from the home page.
import crypto from 'node:crypto';
import { readSite, readPage, siteUrl, fetchImage } from './site.mjs';
import { designVorld } from './designer.mjs';
import { thinking, ThinkError } from './think.mjs';

// pages that say what a business or project is, most useful first; and pages that never do
const WANTED = [/about|story|mission|who-we|company|team/i, /product|solution|service|feature|platform|shop|store|menu|collection/i, /pricing|plans/i, /how-it-works|customers|use-case/i, /contact|faq/i];
const SKIPPED = /login|sign-?in|sign-?up|register|cart|checkout|account|privacy|terms|legal|cookie|imprint|impressum|careers|jobs|\.(pdf|png|jpe?g|zip|xml)(\?|$)|(^|\/)(blog|news|press|docs|api|tag|category|wp-json|community|trust|status)(\/|$)/i;

/** Up to `n` pages of the same site worth reading besides the home page, the ones that explain it first. */
export function pickPages(urls, home, n = 4) {
  let host;
  try { host = new URL(home).hostname.replace(/^www\./, ''); } catch { return []; }
  const same = urls.filter((u) => { try { const p = new URL(u); return /^https?:$/.test(p.protocol) && p.hostname.replace(/^www\./, '') === host && p.pathname.length > 1 && !SKIPPED.test(p.pathname + p.search); } catch { return false; } });
  const score = (u) => { const i = WANTED.findIndex((re) => re.test(new URL(u).pathname)); return i < 0 ? 99 : i; };
  return [...new Set([...same].sort((a, b) => score(a) - score(b) || a.length - b.length))].filter((u) => score(u) < 99).slice(0, n)
    .concat(same.filter((u) => score(u) === 99).sort((a, b) => a.length - b.length)).slice(0, n);
}

const KEEP_MS = 30 * 60_000, MAX_JOBS = 20;
const jobs = new Map();

const STEPS = [
  ['open', 'Opening the website'],
  ['read', 'Reading the key pages'],
  ['design', 'Drafting your vorld'],
];

const view = (j) => ({ id: j.id, done: j.done, logo: !!j.logoImage, error: j.error ?? null, steps: j.steps, brand: j.brand ?? null, draft: j.draft ?? null });

/** Start a job for `website` (mode: the look picked in the form, it shapes the crew; agent and model: the founder's choice, else the first agent that works). Returns the job id at once. */
export function startDrop(website, { home, packs, mode = 'village', allowPrivate = false, agent = null, model = null } = {}) {
  const url = siteUrl(website);                                            // a bad address is refused before any job exists
  if (!thinking(packs)) throw new ThinkError('starting from a link needs an agent installed on this computer and signed in (Claude Code, Codex, Antigravity or OpenCode)', 503);
  const now = Date.now();
  for (const [id, j] of jobs) if (now - j.at > KEEP_MS) jobs.delete(id);
  if (jobs.size >= MAX_JOBS) throw Object.assign(new Error('too many links at once: wait for one to finish'), { status: 429 });
  const job = { id: crypto.randomUUID(), at: now, done: false, steps: STEPS.map(([id, label]) => ({ id, label, state: 'wait', detail: '' })) };
  jobs.set(job.id, job);
  void run(job, url, { home, packs, mode, allowPrivate, agent, model });
  return job.id;
}

export function dropState(id) { const j = jobs.get(id); return j ? view(j) : null; }
/** The logo found on the site: { mime, data (base64) } or null. */
export const dropLogo = (id) => jobs.get(id)?.logoImage ?? null;

async function run(job, url, { home, packs, mode, allowPrivate, agent, model }) {
  const step = (id) => job.steps.find((s) => s.id === id);
  const go = (id, detail = '') => { const s = step(id); s.state = 'run'; s.detail = detail; };
  const ok = (id, detail = '') => { const s = step(id); s.state = 'done'; s.detail = detail; };
  const skip = (id, detail = '') => { const s = step(id); s.state = 'skip'; s.detail = detail; };
  try {
    go('open', new URL(url).hostname);
    const site = await readSite(url, { allowPrivate });
    ok('open', site.title || site.host);
    job.brand = { host: site.host, title: site.site_name || site.host.replace(/^www\./, '').split('.')[0].replace(/^./, (c) => c.toUpperCase()), colors: (site.colors?.brand ?? []).slice(0, 4).map((c) => c.hex) };
    job.logoImage = site.logo_image ?? await fetchImage(site.logo, { allowPrivate });

    go('read');
    try {
      const got = await Promise.all(pickPages(site.links ?? [], site.url).map((u) => readPage(u, { chars: 3500, allowPrivate }).catch(() => null)));
      const read = got.filter((p) => p && p.text.length > 80);
      if (read.length) { site.pages = read; ok('read', read.map((p) => new URL(p.url).pathname.replace(/\/$/, '') || '/').join('  ')); }
      else skip('read', 'only the home page');
    } catch (e) { skip('read', e.message); }

    go('design');
    const draft = await designVorld(site, { home, packs, mode, allowPrivate, agent, model });
    job.brand = { ...job.brand, title: draft.name, colors: draft.brand.colors };
    job.draft = { ...draft, logo: !!job.logoImage };
    ok('design', `${draft.name}: ${draft.crew.length} crew members`);
    job.done = true;
  } catch (e) {
    const s = job.steps.find((x) => x.state === 'run');
    if (s) { s.state = 'fail'; s.detail = ''; }
    job.error = e?.message ?? 'something went wrong';
    job.done = true;
  }
}
