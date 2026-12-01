// Start from a link: one job per website, run here while the new-vorld form shows its progress (polling). The steps:
//   1. open the site        (the page itself: text, colors, logo)                           site.mjs, always
//   2. map the site         (which pages exist)                                             the "read" service (web.mjs)
//   3. read the key pages   (about, product, pricing…)
//   4. look at the market   (who else does this)                                            the "search" service, when one is set up
//   5. draft the vorld      (profile, brief, brand, a crew with jobs and objectives)        the "think" model (designer.mjs)
// Nothing is created here: the draft fills the form, and the founder changes what they like before founding the vorld.
// A failed map, read or market step only costs that step; the draft still comes from the home page.
import crypto from 'node:crypto';
import { readSite, siteUrl, fetchImage } from './site.mjs';
import { designVorld } from './designer.mjs';
import { mapSite, pickPages, readPages, marketOf, reader, searcher } from './web.mjs';
import { thinking, ThinkError } from './think.mjs';
import { catalogOf } from './services.mjs';

const KEEP_MS = 30 * 60_000, MAX_JOBS = 20;
const jobs = new Map();

const STEPS = [
  ['open', 'Opening the website'],
  ['map', 'Finding its pages'],
  ['read', 'Reading the key pages'],
  ['market', 'Looking at the market'],
  ['design', 'Drafting your vorld'],
];

const view = (j) => ({ id: j.id, done: j.done, logo: !!j.logoImage, error: j.error ?? null, steps: j.steps, brand: j.brand ?? null, draft: j.draft ?? null });

/** Start a job for `website` (mode: the look picked in the form, it shapes the crew). Returns the job id at once. */
export function startDrop(website, { home, packs, mode = 'village', allowPrivate = false } = {}) {
  const url = siteUrl(website);                                            // a bad address is refused before any job exists
  if (!thinking(home, packs)) throw new ThinkError('starting from a link needs a quick-thinking model: pick one under "Voice and web"', 503);
  const now = Date.now();
  for (const [id, j] of jobs) if (now - j.at > KEEP_MS) jobs.delete(id);
  if (jobs.size >= MAX_JOBS) throw Object.assign(new Error('too many links at once: wait for one to finish'), { status: 429 });
  const job = { id: crypto.randomUUID(), at: now, done: false, steps: STEPS.map(([id, label]) => ({ id, label, state: 'wait', detail: '' })) };
  jobs.set(job.id, job);
  void run(job, url, { home, packs, mode, allowPrivate });
  return job.id;
}

export function dropState(id) { const j = jobs.get(id); return j ? view(j) : null; }
/** The logo found on the site: { mime, data (base64) } or null. */
export const dropLogo = (id) => jobs.get(id)?.logoImage ?? null;

async function run(job, url, { home, packs, mode, allowPrivate }) {
  const step = (id) => job.steps.find((s) => s.id === id);
  const go = (id, detail = '') => { const s = step(id); s.state = 'run'; s.detail = detail; };
  const ok = (id, detail = '') => { const s = step(id); s.state = 'done'; s.detail = detail; };
  const skip = (id, detail = '') => { const s = step(id); s.state = 'skip'; s.detail = detail; };
  const label = (slot) => { const s = slot === 'read' ? reader(home, packs) : searcher(home, packs); return catalogOf(packs).providers?.[s?.provider]?.label ?? s?.provider; };
  try {
    go('open', new URL(url).hostname);
    const site = await readSite(url, { allowPrivate });
    ok('open', site.title || site.host);
    job.brand = { host: site.host, title: site.site_name || site.host.replace(/^www\./, '').split('.')[0].replace(/^./, (c) => c.toUpperCase()), colors: (site.colors?.brand ?? []).slice(0, 4).map((c) => c.hex) };
    job.logoImage = site.logo_image ?? await fetchImage(site.logo, { allowPrivate });

    let pages = [];
    go('map', label('read'));
    try {
      const urls = await mapSite(home, packs, site);
      pages = pickPages(urls, site.url);
      ok('map', `${urls.length} page${urls.length === 1 ? '' : 's'} found`);
    } catch (e) { skip('map', e.message); }
    go('read', label('read'));
    try {
      const read = pages.length ? await readPages(home, packs, pages, { allowPrivate }) : [];
      if (read.length) { site.pages = read; ok('read', read.map((p) => new URL(p.url).pathname.replace(/\/$/, '') || '/').join('  ')); }
      else skip('read', 'only the home page');
    } catch (e) { skip('read', e.message); }
    if (searcher(home, packs)) {
      go('market', label('search'));
      try {
        const market = await marketOf(home, packs, site.site_name || site.title || site.host, site.host);
        if (market) { site.market = market; ok('market', `${market.sources.length} source${market.sources.length === 1 ? '' : 's'}`); }
        else skip('market', 'nothing found');
      } catch (e) { skip('market', e.message); }
    } else skip('market', 'web search is off');

    go('design');
    const draft = await designVorld(site, { home, packs, mode, allowPrivate });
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
