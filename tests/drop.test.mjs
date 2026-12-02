// Start from a link: a website is read (only public ones) by the built-in reader, and the first agent installed here drafts the
// vorld the new-vorld form is filled with.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { home, makeVorld } from './helpers/vorld.mjs';
import { startServer, call, newVorld } from './helpers/server.mjs';
import { fakeClaude } from './helpers/agent.mjs';

const { siteUrl, readSite, isPrivateAddress, pageLinks } = await import('../engine/server/site.mjs');
const { cleanDesign } = await import('../engine/server/designer.mjs');
const { startDrop, dropState, dropLogo, pickPages } = await import('../engine/server/drop.mjs');
const { allPacks, cleanProfile, applyProfile, createVorld, vorldCtx } = await import('../engine/server/vorld.mjs');
const { vorldContext } = await import('../engine/server/agents/runner.mjs');
const { encodePng } = await import('../tools/lib/pngcodec.mjs');

const freshHome = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ov-drop-'));
/** A local server answering `routes[path]` = (req, res) => …, closed when the test ends. Resolves its base URL. */
async function serve(t, routes) {
  const srv = http.createServer((req, res) => { const f = routes[new URL(req.url, 'http://x').pathname]; if (f) f(req, res); else { res.writeHead(404); res.end(); } });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => srv.close());
  return `http://127.0.0.1:${srv.address().port}`;
}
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

test('a drop job reads the site, then the first agent installed here drafts a vorld', async (t) => {
  const packs = allPacks();
  const agent = await fakeClaude(t, JSON.stringify({ name: 'Lantern Tea', about: 'Loose-leaf tea.', slogan: 'Slow down.', mission: 'Calm.', language: 'pt', voice: 'warm', brief: '## What we offer\nTea.', colors: ['#c0392b'],
    crew: [{ name: 'Maya', gender: 'female', intro: 'Olá!', job: 'CMO', function: 'Growth', personality: 'bright', objectives: ['Grow'] }, { name: 'Rui', gender: 'male', intro: 'Oi', job: 'CTO', function: 'Shop', personality: 'calm', objectives: ['Ship'] }] }));
  const site = await serve(t, {
    '/': (req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<title>Lantern Tea</title><h1>Tea</h1><a href="/about">About</a><link rel="icon" href="/logo.png">'); },
    '/about': (req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<p>${'We are a family tea shop in Porto. '.repeat(5)}</p>`); },
    '/logo.png': (req, res) => { res.writeHead(200, { 'content-type': 'image/png' }); res.end(redLogo()); },
  });
  const id = startDrop(site, { home: freshHome(), packs, mode: 'office', allowPrivate: true });
  let s;
  for (let i = 0; i < 200 && !(s = dropState(id)).done; i++) await new Promise((r) => setTimeout(r, 50));
  assert.equal(s.error, null);
  assert.deepEqual(s.steps.map((x) => [x.id, x.state]), [['open', 'done'], ['read', 'done'], ['design', 'done']]);
  assert.equal(s.draft.name, 'Lantern Tea');
  assert.equal(s.draft.language, 'pt');
  assert.deepEqual(s.draft.crew.map((c) => c.job), ['CMO', 'CTO']);
  assert.equal(s.draft.logo, true);
  assert.equal(dropLogo(id).mime, 'image/png');
  const seen = agent.seen();
  assert.match(seen.system, /MANAGEMENT TEAM/, 'an office drafts a management team');
  assert.match(seen.stdin, /family tea shop in Porto/, 'the key page was read');
  assert.match(seen.stdin, /image/, 'the agent looks at the logo');
  assert.ok(!seen.args.includes('--allowedTools') && seen.args[seen.args.indexOf('--tools') + 1] === '', 'no tools: it only answers');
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

test('an agent that is not signed in is skipped for the next one, and the menu lists every agent with its models', async (t) => {
  const { askJson, thinkChoices, forgetBroken } = await import('../engine/server/think.mjs');
  const { detected } = await import('../engine/server/vorld.mjs');
  forgetBroken();
  // Claude Code is installed but its sign-in expired; another agent (a pack's command) answers
  const claude = await fakeClaude(t, '{}', { fail: 'Failed to authenticate: OAuth session expired' });
  const bin = path.join(os.tmpdir(), `ov-second-${process.pid}`);
  fs.writeFileSync(bin, `#!${process.execPath}\nif (process.argv[2] === '--version') { console.log('1.0'); process.exit(0); }\nprocess.stdin.resume().on('end', () => console.log('{"name":"Second"}'));\n`, { mode: 0o755 });
  fs.mkdirSync(path.join(home, 'packs'), { recursive: true });
  fs.writeFileSync(path.join(home, 'packs', 'second.yaml'), `kind: providers\nversion: 1\nproviders:\n  second-agent:\n    label: Second Agent\n    drivers:\n      command:\n        detect: ["${bin}", "--version"]\n        run: ["${bin}"]\n    models: { source: static, values: [fast-one, big-one] }\n`);
  t.after(() => { fs.rmSync(bin, { force: true }); fs.rmSync(path.join(home, 'packs', 'second.yaml'), { force: true }); detected(true); forgetBroken(); });
  detected(true);
  const packs = allPacks(), found = ['claude-code', 'second-agent'];       // whatever else this computer has installed stays out of it
  assert.deepEqual(await askJson({ system: 's', prompt: 'p', schema: {} }, { packs, found }), { name: 'Second' }, 'the agent that works answers');
  const before = claude.seen().stdin;
  assert.deepEqual(await askJson({ system: 's', prompt: 'p2', schema: {} }, { packs, found }), { name: 'Second' });
  assert.equal(claude.seen().stdin, before, 'a failing agent is not asked again for a while');
  const c = await thinkChoices(packs, found);
  assert.deepEqual(c.agents.map((a) => [a.id, a.broken]), [['claude-code', true], ['second-agent', false]]);
  assert.deepEqual(c.agents[1].models, ['fast-one', 'big-one']);
  assert.equal(c.default.agent, 'second-agent', 'the default skips the one that is not working');
  // a chosen agent is the only one asked, with the chosen model; no silent fallback
  await assert.rejects(askJson({ system: 's', prompt: 'p', schema: {}, agent: 'claude-code', model: 'haiku' }, { packs, found }), /OAuth session expired/);
  assert.equal(claude.seen().args[claude.seen().args.indexOf('--model') + 1], 'haiku');
  await assert.rejects(askJson({ system: 's', prompt: 'p', schema: {}, agent: 'nope' }, { packs, found }), /not installed/);
});

test('the API: the menu of agents, and a chosen agent that is not installed is refused', async (t) => {
  await startServer(t);
  await fakeClaude(t);
  const menu = (await call('GET', '/api/drop/agents')).data;
  assert.ok(menu.agents.some((a) => a.id === 'claude-code' && a.models.includes('haiku')));
  assert.ok(menu.default.agent);
  assert.equal((await call('POST', '/api/drop', { website: 'lanterntea.com', agent: 'nope' })).status, 400);
});
