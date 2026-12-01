// Reading and searching the web with the providers the founder picked (services.mjs > read and search):
//   read    builtin (site.mjs opens public pages itself, private addresses refused) · Firecrawl (cloud or self-hosted) · Tavily
//   search  SearXNG (self-hosted) · Brave Search · Firecrawl · Tavily · none
// Used by drop-a-link (map a site, read its key pages, look at the market) and by the crew's web_research tool. Keys stay here.
import fs from 'node:fs';
import path from 'node:path';
import { serviceFor } from './services.mjs';
import { readPage } from './site.mjs';
import { grantsOf } from './gate.mjs';

export class WebError extends Error { constructor(msg, status = 502) { super(msg); this.status = status; } }

const TAVILY = 'https://api.tavily.com';
const BRAVE = 'https://api.search.brave.com/res/v1/web/search';
const squash = (s) => String(s ?? '').replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[#*_`>|]+/g, ' ').replace(/\s+/g, ' ').trim();
const base = (s, fallback) => String(s.base_url || fallback).replace(/\/+$/, '');
const hostOf = (u) => { try { return new URL(u).host; } catch { return 'the service'; } };

/** The read or search service, ready to call, or null when it is off or not set up. */
function service(home, packs, slot) {
  if (!home || !packs) return null;                     // no data folder (a bare context): nothing is set up
  const s = serviceFor(home, packs, slot);
  if (!s || s.provider === 'none' || s.missing) return null;
  return s;
}
export const reader = (home, packs) => service(home, packs, 'read') ?? { provider: 'builtin' };
export const searcher = (home, packs) => service(home, packs, 'search');

async function call(url, { method = 'GET', headers = {}, body, timeout = 30_000, name, fetchImpl = fetch }) {
  const res = await fetchImpl(url, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(timeout) })
    .catch((e) => { throw new WebError(e.name === 'TimeoutError' ? `${name} took too long` : `could not reach ${name} (${e.message})`); });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 || res.status === 403) throw new WebError(`the ${name} key is not valid (Settings > Voice and web)`, 401);
  if (!res.ok) throw new WebError(`${name}: ${data?.error?.message ?? data?.detail?.error ?? data?.error ?? `HTTP ${res.status}`}`);
  return data;
}
const tavily = (s, p, body, timeout, f) => call(`${TAVILY}/${p}`, { method: 'POST', headers: { authorization: `Bearer ${s.key}` }, body, timeout, name: 'Tavily', fetchImpl: f });
const firecrawl = (s, p, body, timeout, f) => call(`${base(s, 'https://api.firecrawl.dev')}/v1/${p}`, { method: 'POST', headers: s.key ? { authorization: `Bearer ${s.key}` } : {}, body, timeout, name: `Firecrawl (${hostOf(base(s, 'https://api.firecrawl.dev'))})`, fetchImpl: f });

/** The pages of a site as URLs. The built-in reader uses the links of the home page it already read (`site.links`). */
export async function mapSite(home, packs, site, { fetchImpl = fetch } = {}) {
  const s = reader(home, packs);
  if (s.provider === 'firecrawl') { const d = await firecrawl(s, 'map', { url: site.url, limit: 60 }, 30_000, fetchImpl); return [...new Set((d.links ?? []).map((l) => (typeof l === 'string' ? l : l?.url)).filter(Boolean))]; }
  if (s.provider === 'tavily') { const d = await tavily(s, 'map', { url: site.url, max_depth: 2, limit: 40 }, 25_000, fetchImpl); return [...new Set((d.results ?? []).map((r) => (typeof r === 'string' ? r : r?.url)).filter(Boolean))]; }
  return site.links ?? [];
}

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

/** Read pages: [{ url, text }], each cut to a size a model can take. Pages that cannot be read are left out. */
export async function readPages(home, packs, urls, { chars = 3500, fetchImpl = fetch, allowPrivate = false } = {}) {
  const s = reader(home, packs), list = urls.slice(0, 5);
  if (s.provider === 'tavily') {
    const d = await tavily(s, 'extract', { urls: list, extract_depth: 'basic', format: 'markdown' }, 40_000, fetchImpl);
    return (d.results ?? []).map((r) => ({ url: r.url, text: squash(r.raw_content).slice(0, chars) })).filter((p) => p.text.length > 80);
  }
  const one = s.provider === 'firecrawl'
    ? async (url) => { const d = await firecrawl(s, 'scrape', { url, formats: ['markdown'], onlyMainContent: true }, 45_000, fetchImpl); return { url, text: squash(d.data?.markdown).slice(0, chars) }; }
    : (url) => readPage(url, { chars, allowPrivate });
  const got = await Promise.all(list.map((u) => one(u).catch(() => null)));
  return got.filter((p) => p && p.text.length > 80);
}

/** Search the web: { answer, results[{ title, url, content }] }. Throws a WebError when no search is set up. */
export async function searchWeb(home, packs, query, { max = 6, fetchImpl = fetch } = {}) {
  const s = searcher(home, packs);
  if (!s) throw new WebError('web search is off: pick a search service in Settings > Voice and web', 503);
  const q = String(query ?? '').trim().slice(0, 400);
  const row = (title, url, content) => ({ title: squash(title).slice(0, 140), url: String(url ?? ''), content: squash(content).slice(0, 700) });
  if (s.provider === 'tavily') {
    const d = await tavily(s, 'search', { query: q, search_depth: 'basic', max_results: max, include_answer: true }, 30_000, fetchImpl);
    return { answer: squash(d.answer).slice(0, 900), results: (d.results ?? []).map((r) => row(r.title, r.url, r.content)) };
  }
  if (s.provider === 'firecrawl') {
    const d = await firecrawl(s, 'search', { query: q, limit: max }, 30_000, fetchImpl);
    return { answer: '', results: (Array.isArray(d.data) ? d.data : d.data?.web ?? []).map((r) => row(r.title, r.url, r.description ?? r.markdown)) };
  }
  if (s.provider === 'brave') {
    const d = await call(`${BRAVE}?${new URLSearchParams({ q, count: String(max) })}`, { headers: { accept: 'application/json', 'x-subscription-token': s.key }, name: 'Brave Search', fetchImpl });
    return { answer: '', results: (d.web?.results ?? []).slice(0, max).map((r) => row(r.title, r.url, r.description)) };
  }
  if (s.provider === 'searxng') {
    const d = await call(`${base(s, 'http://localhost:8888')}/search?${new URLSearchParams({ q, format: 'json' })}`, { headers: { accept: 'application/json' }, name: `SearXNG (${hostOf(base(s, 'http://localhost:8888'))})`, fetchImpl });
    return { answer: squash((d.answers ?? [])[0]?.answer ?? (d.answers ?? [])[0] ?? ''), results: (d.results ?? []).slice(0, max).map((r) => row(r.title, r.url, r.content)) };
  }
  throw new WebError(`unknown search service ${s.provider}`, 400);
}

/** Who else is in this space: { summary, sources[] } or null. */
export async function marketOf(home, packs, name, host, opts) {
  const r = await searchWeb(home, packs, `${name} (${host}) competitors and alternatives`, { max: 5, ...opts });
  const sources = r.results.filter((x) => x.title && !x.url.includes(host)).slice(0, 5);
  const summary = (r.answer || sources.map((x) => `${x.title}: ${x.content}`).join(' ')).slice(0, 900);
  return summary || sources.length ? { summary, sources: sources.map(({ title, url }) => ({ title, url })) } : null;
}

// ---------- web_research: the crew's tool (its definition is in browser-tools.mjs) ----------
/** The crew can research when a search service is set up. */
export const researching = (home, packs) => !!searcher(home, packs);

const LIMITS = { quick: 30, deep: 6 };                         // calls per member per hour, so a runaway loop cannot burn a paid key
const calls = new Map();
const MAX_CHARS = 14000;
function allowance(ctx, role, depth) {
  const key = `${ctx.id}/${role}/${depth}`, now = Date.now();
  const recent = (calls.get(key) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= LIMITS[depth]) throw new WebError(`you used your ${LIMITS[depth]} ${depth} research calls for this hour: work with what you have, or ask the founder`, 429);
  recent.push(now); calls.set(key, recent);
}

/**
 * The writ a research call needs, the same as the member's other web access (net.fetch): searching the web is "*" (the open web),
 * reading pages needs their sites (or "*"). Without it the founder is asked (`onRequest`) and the call fails until they allow it.
 */
function checkWrit(ctx, role, query, urls, onRequest) {
  const domains = grantsOf(ctx, role).filter((g) => g.capability === 'net.fetch').map((g) => g.scope);
  if (domains.includes('*')) return;
  if (query) { onRequest?.({ capability: 'net.fetch', scope: '*', why: `search the web: ${query.slice(0, 80)}` }); throw new WebError('searching the web needs the founder\'s writ for the open web ("*"); they have been asked', 403); }
  for (const u of urls) {
    const host = new URL(u).hostname;
    if (!domains.some((d) => host === d || host.endsWith('.' + d))) { onRequest?.({ capability: 'net.fetch', scope: host, why: `read ${u.slice(0, 80)}` }); throw new WebError(`no writ for ${host}; the founder has been asked`, 403); }
  }
}

/** One research call for a crew member: { query, depth, urls }. Needs a net.fetch writ; written to the vorld's audit log. Resolves the text they read. */
export async function webResearch(ctx, role, args = {}, { onRequest, ...opts } = {}) {
  if (!researching(ctx.home, ctx.packs)) throw new WebError('web research is off: the founder can pick a search service in Settings > Voice and web', 503);
  const query = String(args.query ?? '').trim().slice(0, 500);
  const urls = (Array.isArray(args.urls) ? args.urls : []).map(String).filter((u) => /^https?:\/\//i.test(u)).slice(0, 5);
  if (!query && !urls.length) throw new WebError('give a query (a question to research) or urls to read', 400);
  const depth = args.depth === 'deep' && query ? 'deep' : 'quick';
  checkWrit(ctx, role, query, urls, onRequest);
  allowance(ctx, role, depth);
  try { fs.appendFileSync(path.join(ctx.dir, 'audit.log'), JSON.stringify({ at: new Date().toISOString(), action: 'tool', role, tool: 'web_research', depth, target: (query || urls.join(' ')).slice(0, 160) }) + '\n', { mode: 0o600 }); } catch { /* vorld gone */ }
  const pages = (list) => list.map((p) => `# ${p.url}\n${p.text}`).join('\n\n');
  let out;
  if (!query) {
    const read = await readPages(ctx.home, ctx.packs, urls, { chars: 4000, ...opts });
    out = read.length ? pages(read) : 'None of those pages could be read.';
  } else {
    const r = await searchWeb(ctx.home, ctx.packs, query, opts);
    out = `${r.answer ? `Answer: ${r.answer}\n\n` : ''}${r.results.map((x, i) => `[${i + 1}] ${x.title}\n${x.url}\n${x.content}`).join('\n\n')}`;
    if (depth === 'deep' && r.results.length) {
      const read = await readPages(ctx.home, ctx.packs, r.results.slice(0, 3).map((x) => x.url), { chars: 3000, ...opts }).catch(() => []);
      if (read.length) out += `\n\nThe top pages, read:\n\n${pages(read)}`;
    }
    if (!out.trim()) out = 'Nothing found. Try other words.';
  }
  return out.length > MAX_CHARS ? `${out.slice(0, MAX_CHARS)}\n…(cut: ask a narrower question for the rest)` : out;
}
