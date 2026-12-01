// Start from a link: a website is read (only public ones), mapped and searched with the services the founder picked, and the
// quick model drafts the vorld the new-vorld form is filled with. The crew can research the web, behind a net.fetch writ.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { home, makeVorld } from './helpers/vorld.mjs';
import { startServer, call, newVorld } from './helpers/server.mjs';

const { siteUrl, readSite, isPrivateAddress, pageLinks } = await import('../engine/server/site.mjs');
const { pickPages, searchWeb, readPages, webResearch, researching } = await import('../engine/server/web.mjs');
const { cleanDesign } = await import('../engine/server/designer.mjs');
const { startDrop, dropState, dropLogo } = await import('../engine/server/drop.mjs');
const { saveServices } = await import('../engine/server/services.mjs');
const { allPacks, cleanProfile, applyProfile, createVorld, vorldCtx } = await import('../engine/server/vorld.mjs');
const { vorldContext } = await import('../engine/server/agents/runner.mjs');
const { grant } = await import('../engine/server/gate.mjs');
const { encodePng } = await import('../tools/lib/pngcodec.mjs');

const freshHome = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ov-drop-'));
/** A local server answering `routes[path]` = (req, res) => …, closed when the test ends. Resolves its base URL. */
async function serve(t, routes) {
  const srv = http.createServer((req, res) => { const f = routes[new URL(req.url, 'http://x').pathname]; if (f) f(req, res); else { res.writeHead(404); res.end(); } });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => srv.close());
  return `http://127.0.0.1:${srv.address().port}`;
}
const json = (res, data) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
const readJson = async (req) => { let s = ''; for await (const c of req) s += c; return JSON.parse(s || '{}'); };
const redLogo = () => { const w = 16, data = Buffer.alloc(w * w * 4); for (let i = 0; i < w * w; i++) data.set([200, 30, 40, 255], i * 4); return encodePng({ width: w, height: w, data }); };

test('only public websites: typed addresses are normalized, private networks are refused (also behind IPv6 forms)', async () => {
  assert.equal(siteUrl('lanterntea.com'), 'https://lanterntea.com/');
  assert.equal(siteUrl('http://lanterntea.com/about#team'), 'http://lanterntea.com/about');
  for (const bad of ['', 'not a site', 'file:///etc/passwd', 'https://user:pw@lanterntea.com', 'ftp://x.com']) assert.throws(() => siteUrl(bad), /website|not a website/);
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.0.4', '169.254.169.254', '::1', '::ffff:127.0.0.1', 'fe80::1', 'fd00::1', '64:ff9b::a00:1', 'nonsense']) assert.equal(isPrivateAddress(ip), true, ip);
  for (const ip of ['8.8.8.8', '2606:4700::1111']) assert.equal(isPrivateAddress(ip), false, ip);
  await assert.rejects(readSite('http://localhost:9/'), /not a website|not a public website/);
  await assert.rejects(readSite('http://127.0.0.1:9/'), /not a public website/);
});

test('the built-in reader: text, headings, its own pages, colors and the logo of a site', async (t) => {
  const base = await serve(t, {
    '/': (req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<html><head><title>Lantern Tea</title><meta name="description" content="Loose-leaf tea, shipped weekly.">
      <link rel="icon" href="/logo.png" type="image/png"><style>:root{--brand-primary:#c81e28}</style></head>
      <body><h1>Tea worth slowing down for</h1><script>evil()</script><p>We ship &amp; brew.</p>
      <a href="/about">About</a><a href="/pricing">Plans</a><a href="https://elsewhere.com/x">x</a><a href="/menu.pdf">pdf</a></body></html>`); },
    '/logo.png': (req, res) => { res.writeHead(200, { 'content-type': 'image/png' }); res.end(redLogo()); },
  });
  const site = await readSite(base, { allowPrivate: true });
  assert.equal(site.title, 'Lantern Tea');
  assert.equal(site.description, 'Loose-leaf tea, shipped weekly.');
  assert.deepEqual(site.headings, ['Tea worth slowing down for']);
  assert.match(site.text, /We ship & brew/);
  assert.ok(!site.text.includes('evil'), 'no scripts in the text');
  assert.deepEqual(site.links, [`${base}/about`, `${base}/pricing`], 'only its own pages, no files');
  assert.equal(site.brand_vars[0].hex, '#c81e28');
  assert.equal(site.logo_image?.mime, 'image/png');
  assert.deepEqual(pickPages([`${base}/login`, `${base}/pricing`, `${base}/about`, 'https://elsewhere.com/about', `${base}/blog/x`], base), [`${base}/about`, `${base}/pricing`]);
  assert.deepEqual(pageLinks('<a href="javascript:alert(1)">x</a><a href="mailto:a@b.c">m</a>', 'https://a.com/'), []);
});

test('searching with the picked service: SearXNG, Brave and Firecrawl answer in one shape; off means a clear message', async () => {
  const h = freshHome(), packs = allPacks();
  await assert.rejects(searchWeb(h, packs, 'tea'), /web search is off/);
  const seen = [];
  const fake = (answer) => async (url, init) => { seen.push({ url: String(url), init }); return new Response(JSON.stringify(answer), { status: 200, headers: { 'content-type': 'application/json' } }); };
  saveServices(h, packs, { search: { provider: 'searxng', base_url: 'http://localhost:8888' } });
  let r = await searchWeb(h, packs, 'tea shops', { fetchImpl: fake({ results: [{ title: 'Leaf & Co', url: 'https://leaf.example', content: 'A **tea** shop' }] }) });
  assert.deepEqual(r.results[0], { title: 'Leaf & Co', url: 'https://leaf.example', content: 'A tea shop' });
  assert.match(seen.at(-1).url, /^http:\/\/localhost:8888\/search\?q=tea\+shops&format=json$/);
  saveServices(h, packs, { search: { provider: 'brave', key_input: 'br-key' } });
  r = await searchWeb(h, packs, 'tea', { fetchImpl: fake({ web: { results: [{ title: 'B', url: 'https://b.example', description: 'd' }] } }) });
  assert.equal(r.results[0].url, 'https://b.example');
  assert.equal(seen.at(-1).init.headers['x-subscription-token'], 'br-key', 'the key goes to Brave, from this server');
  saveServices(h, packs, { search: { provider: 'firecrawl', base_url: 'http://localhost:3002', key_input: '' } });
  r = await searchWeb(h, packs, 'tea', { fetchImpl: fake({ success: true, data: [{ title: 'F', url: 'https://f.example', description: 'self-hosted' }] }) });
  assert.equal(r.results[0].content, 'self-hosted');
  assert.equal(seen.at(-1).url, 'http://localhost:3002/v1/search');
  const denied = async () => new Response('{}', { status: 401 });
  await assert.rejects(searchWeb(h, packs, 'tea', { fetchImpl: denied }), /key is not valid/);
  // Firecrawl as the reader: a page comes back as markdown, squashed to text
  saveServices(h, packs, { read: { provider: 'firecrawl', base_url: 'http://localhost:3002' } });
  const pages = await readPages(h, packs, ['https://lanterntea.com/about'], { fetchImpl: fake({ success: true, data: { markdown: '# About\n\nWe are a **small** tea shop in Porto, brewing since 2019, and we ship every week to tea lovers across Europe.' } }) });
  assert.match(pages[0].text, /^About We are a small tea shop/);
});

test('a draft is made safe for the form: unique names, valid colors, the logo\'s own color leads', () => {
  const d = cleanDesign({ name: 'Lantern Tea', about: 'Tea.', brief: 'Line\r\n\n\n\nnext', colors: ['#00ff00', 'red', '#ffffff'],
    crew: [{ name: 'Maya Silva', gender: 'female', job: 'CMO', objectives: ['a', '', 'b'] }, { name: 'maya', gender: 'x' }, { name: 'Tom', gender: 'male', job: '' }] },
  { url: 'https://lanterntea.com/', host: 'lanterntea.com', logo_colors: [{ hex: '#c81e28', share: 0.6 }] });
  assert.deepEqual(d.crew.map((c) => c.name), ['Maya', 'Tom']);
  assert.equal(d.crew[0].gender, 'female');
  assert.deepEqual(d.crew[0].objectives, ['a', 'b']);
  assert.equal(d.crew[1].job, 'Generalist');
  assert.deepEqual(d.brand.colors, ['#c81e28', '#00ff00'], 'no white; the measured logo color first');
  assert.equal(d.brief, 'Line\n\nnext');
  assert.equal(d.language, 'en');
  assert.throws(() => cleanDesign({ crew: [] }, { url: 'x', host: 'x' }), /crew/);
});

test('a drop job reads the site, then the quick model drafts a vorld; with no model it says what to set up', async (t) => {
  const h = freshHome(), packs = allPacks();
  assert.throws(() => startDrop('lanterntea.com', { home: h, packs }), /quick-thinking model/);
  let asked;
  const model = await serve(t, { '/v1/chat/completions': async (req, res) => { asked = await readJson(req); json(res, { choices: [{ message: { content: JSON.stringify({ name: 'Lantern Tea', about: 'Loose-leaf tea.', slogan: 'Slow down.', mission: 'Calm.', language: 'pt', voice: 'warm', brief: '## What we offer\nTea.', colors: ['#c81e28'],
    crew: [{ name: 'Maya', gender: 'female', intro: 'Olá!', job: 'CMO', function: 'Growth', personality: 'bright', objectives: ['Grow'] }, { name: 'Rui', gender: 'male', intro: 'Oi', job: 'CTO', function: 'Shop', personality: 'calm', objectives: ['Ship'] }] }) } }] }); } });
  const site = await serve(t, {
    '/': (req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<title>Lantern Tea</title><h1>Tea</h1><a href="/about">About</a><link rel="icon" href="/logo.png">'); },
    '/about': (req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<p>${'We are a family tea shop in Porto. '.repeat(5)}</p>`); },
    '/logo.png': (req, res) => { res.writeHead(200, { 'content-type': 'image/png' }); res.end(redLogo()); },
  });
  saveServices(h, packs, { think: { provider: 'openai_compatible', base_url: `${model}/v1`, model: 'local' } });
  const id = startDrop(site, { home: h, packs, mode: 'office', allowPrivate: true });
  let s;
  for (let i = 0; i < 100 && !(s = dropState(id)).done; i++) await new Promise((r) => setTimeout(r, 50));
  assert.equal(s.error, null);
  assert.deepEqual(s.steps.map((x) => x.state), ['done', 'done', 'done', 'skip', 'done'], 'no search service: the market step is skipped');
  assert.equal(s.draft.name, 'Lantern Tea');
  assert.equal(s.draft.language, 'pt');
  assert.deepEqual(s.draft.crew.map((c) => c.job), ['CMO', 'CTO']);
  assert.equal(s.draft.logo, true);
  assert.equal(dropLogo(id).mime, 'image/png');
  assert.match(asked.messages[0].content, /MANAGEMENT TEAM/, 'an office drafts a management team');
  assert.match(asked.messages[1].content[0].text, /family tea shop in Porto/, 'the key page was read');
  assert.equal(asked.messages[1].content[1].type, 'image_url', 'the model looks at the logo');
  assert.equal(dropState('nope'), null);
});

test('the profile: founded with the draft, faces fit genders, every member reads it, and it can be changed', () => {
  const { id } = createVorld({ name: 'Profiled', template: 'blank', brain: { provider: 'none' }, website: 'lanterntea.com', slogan: 'Slow down.', mission: 'Calm tea.', brief: '## What we offer\nTea.', language: 'pt',
    brand: { colors: ['#C81E28', 'nope', '#c81e28'], voice: 'warm' },
    crew: [{ name: 'Maya', gender: 'female', intro: 'Olá!', objectives: ['Grow sales', 'Ship'] }, { name: 'Rui', gender: 'male' }, { name: 'Ana', gender: 'female', avatar: 'agent_9' }] });
  const ctx = vorldCtx(id, { fresh: true });
  assert.equal(ctx.doc.website, 'https://lanterntea.com/');
  assert.deepEqual(ctx.doc.brand, { colors: ['#c81e28'], voice: 'warm' });
  assert.equal(ctx.doc.language, 'pt');
  const [maya, rui, ana] = ['maya', 'rui', 'ana'].map((m) => ctx.doc.crew.find((c) => c.id === m));
  assert.equal(maya.avatar, 'agent_2', 'the first female face');
  assert.equal(rui.avatar, 'agent_1', 'the first male face');
  assert.equal(ana.avatar, 'agent_9', 'a picked face stays');
  assert.deepEqual(maya.objectives, ['Grow sales', 'Ship']);
  const told = vorldContext(ctx, ctx.member('maya'));
  for (const bit of ['Slogan: Slow down.', 'Mission: Calm tea.', 'Brand voice: warm', '## What we offer', '- Grow sales']) assert.ok(told.includes(bit), bit);
  assert.equal(vorldContext(makeVorld({ name: 'Bare' }), null), '', 'nothing to say about a vorld with no profile');
  // a change only touches what was sent; emptied fields are removed
  const doc = { ...ctx.doc };
  applyProfile(doc, cleanProfile({ slogan: '', brand: { colors: [] } }));
  assert.equal(doc.slogan, undefined);
  assert.equal(doc.mission, 'Calm tea.');
  assert.deepEqual(doc.brand, { voice: 'warm' });
  assert.deepEqual(cleanProfile({ website: 'javascript:alert(1)' }), { website: '' });
});

test('web_research: offered only with a search service, and only behind the member\'s net.fetch writ', async () => {
  const ctx = makeVorld({ name: 'Researchers', crew: [{ name: 'Ada' }] });
  assert.equal(researching(ctx.home, ctx.packs), false);
  await assert.rejects(webResearch(ctx, 'ada', { query: 'tea' }), /web research is off/);
  saveServices(ctx.home, ctx.packs, { search: { provider: 'searxng', base_url: 'http://localhost:8888' } });
  assert.equal(researching(ctx.home, ctx.packs), true);
  const asked = [];
  await assert.rejects(webResearch(ctx, 'ada', { query: 'tea' }, { onRequest: (a) => asked.push(a) }), /writ/);
  assert.deepEqual(asked.map((a) => [a.capability, a.scope]), [['net.fetch', '*']], 'the founder is asked for the open web');
  await assert.rejects(webResearch(ctx, 'ada', { urls: ['https://leaf.example/a'] }, { onRequest: (a) => asked.push(a) }), /no writ for leaf.example/);
  grant(ctx, { role: 'ada', capability: 'net.fetch', scope: '*' });
  const fake = async () => new Response(JSON.stringify({ results: [{ title: 'Leaf', url: 'https://leaf.example', content: 'tea' }] }), { status: 200 });
  const out = await webResearch(ctx, 'ada', { query: 'tea' }, { fetchImpl: fake });
  assert.match(out, /\[1\] Leaf\nhttps:\/\/leaf.example\ntea/);
  assert.match(fs.readFileSync(path.join(ctx.dir, 'audit.log'), 'utf8'), /"tool":"web_research"/);
  await assert.rejects(webResearch(ctx, 'ada', {}), /give a query/);
  saveServices(ctx.home, ctx.packs, { search: { provider: 'none' } });
});

test('the API: a vorld is founded with the profile and the logo of a drop; Settings changes the profile and the logo', async (t) => {
  await startServer(t);
  assert.equal((await call('POST', '/api/drop', { website: 'not a site' })).status, 400);
  assert.equal((await call('GET', '/api/drop/unknown')).status, 404);
  const w = await newVorld({ name: 'Lantern Office', mode: 'office', slogan: 'Slow down.', brand: { colors: ['#c81e28'] }, crew: [{ name: 'Maya', gender: 'female', intro: 'Hi, I am Maya.', objectives: ['Grow'] }] });
  let v = (await call('GET', `${w.root}/vorld`)).data;
  assert.equal(v.vorld.slogan, 'Slow down.');
  assert.deepEqual(v.office.brand, ['#c81e28'], 'the office is graded to the brand');
  const maya = v.crew.find((c) => c.id === 'maya');
  assert.equal(maya.intro, 'Hi, I am Maya.');
  assert.equal(maya.gender, 'female');
  v = (await call('PUT', w.root, { mission: 'Calm tea.', brief: '## Offer\nTea', brand: { colors: ['#123456'], voice: 'calm' } })).data;
  assert.equal(v.vorld.mission, 'Calm tea.');
  assert.deepEqual(v.vorld.brand, { colors: ['#123456'], voice: 'calm' });
  assert.equal(v.vorld.slogan, 'Slow down.', 'untouched');
  v = (await call('PUT', `${w.root}/crew/maya`, { objectives: 'Grow\n- Ship\n', gender: 'male' })).data;
  assert.deepEqual(v.crew.find((c) => c.id === 'maya').objectives, ['Grow', 'Ship']);
  // the first day: the intro is written into the all-hands room once
  assert.equal((await call('POST', `${w.root}/allhands/intro`, { role: 'maya' })).data.ok, true);
  await call('POST', `${w.root}/allhands/intro`, { role: 'maya' });
  const room = (await call('GET', `${w.root}/allhands`)).data;
  const events = (await call('GET', `${w.root}/threads/${room.thread}`)).data.events;
  assert.equal(events.filter((e) => e.meta?.intro).length, 1);
  // the logo: an image is kept, anything else refused
  const res = await call('PUT', `${w.root}/logo`, redLogo());
  assert.equal(res.status, 200);
  assert.ok(res.data.vorld.logo_revision);
  assert.equal((await call('PUT', `${w.root}/logo`, Buffer.from('not an image'))).status, 400);
  assert.equal((await call('DELETE', `${w.root}/logo`)).data.vorld.logo_revision, '');
  assert.ok(fs.existsSync(home));
});
