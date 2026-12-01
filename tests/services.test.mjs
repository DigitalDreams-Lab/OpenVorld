// Services: who hears the founder, who speaks, who reads and searches the web, the quick model. One choice per data folder,
// keys kept on this computer and never sent back to the browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { home } from './helpers/vorld.mjs';
import { startServer, call, newVorld } from './helpers/server.mjs';

const { readServices, saveServices, serviceFor, servicesView } = await import('../engine/server/services.mjs');
const { allPacks } = await import('../engine/server/vorld.mjs');

const freshHome = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ov-services-'));

test('every slot has a default that needs nothing: off, the system voices, the built-in reader', () => {
  const h = freshHome(), packs = allPacks(), s = readServices(h, packs);
  assert.deepEqual(Object.keys(s).sort(), ['listen', 'read', 'search', 'speak', 'think']);
  assert.deepEqual([s.listen.provider, s.speak.provider, s.read.provider, s.search.provider, s.think.provider], ['none', 'system', 'builtin', 'none', 'none']);
  for (const slot of Object.keys(s)) assert.equal(serviceFor(h, packs, slot, {}).missing, undefined, `${slot} works out of the box`);
  // every slot offers an open-source or local choice next to the hosted ones
  const v = servicesView(h, packs);
  for (const [slot, open] of [['listen', 'openai_speech'], ['speak', 'openai_speech'], ['read', 'firecrawl'], ['search', 'searxng'], ['think', 'openai_compatible']]) assert.ok(v.slots[slot].providers.includes(open), slot);
});

test('a pasted key stays on this computer, owner-only, and is never in the view; a variable name is kept instead of a key', () => {
  const h = freshHome(), packs = allPacks();
  saveServices(h, packs, { speak: { provider: 'gradium', key_input: 'gd-secret-123' }, read: { provider: 'firecrawl', base_url: 'http://localhost:3002/', key_input: '' } });
  const keys = path.join(h, 'service-keys.json');
  assert.equal(JSON.parse(fs.readFileSync(keys, 'utf8')).gradium, 'gd-secret-123');
  if (process.platform !== 'win32') assert.equal(fs.statSync(keys).mode & 0o777, 0o600);
  assert.ok(!fs.readFileSync(path.join(h, 'services.json'), 'utf8').includes('gd-secret'), 'no key next to the choices');
  const view = servicesView(h, packs);
  assert.ok(!JSON.stringify(view).includes('gd-secret'), 'the browser never sees a key');
  assert.equal(view.providers.gradium.has_key, true);
  assert.equal(view.choices.read.base_url, 'http://localhost:3002', 'a self-hosted Firecrawl');
  assert.equal(serviceFor(h, packs, 'speak', {}).key, 'gd-secret-123');
  // an environment variable name instead: the saved key is forgotten, the variable is read when used
  saveServices(h, packs, { speak: { provider: 'gradium', key_input: 'MY_GRADIUM' } });
  assert.equal(fs.existsSync(keys), false, 'the last key gone: no key file left');
  assert.equal(serviceFor(h, packs, 'speak', { MY_GRADIUM: 'from-env' }).key, 'from-env');
  assert.match(serviceFor(h, packs, 'speak', {}).missing, /Gradium/);
  // the pack's own variable works with nothing saved
  saveServices(h, packs, { search: { provider: 'tavily' } });
  assert.equal(serviceFor(h, packs, 'search', { TAVILY_API_KEY: 'tv' }).key, 'tv');
});

test('only choices a slot offers, and only plain http(s) addresses without credentials', () => {
  const h = freshHome(), packs = allPacks();
  assert.throws(() => saveServices(h, packs, { listen: { provider: 'system' } }), /unknown choice/, 'the system voices cannot hear you');
  assert.throws(() => saveServices(h, packs, { search: { provider: 'searxng', base_url: 'file:///etc/passwd' } }), /http/);
  assert.throws(() => saveServices(h, packs, { search: { provider: 'searxng', base_url: 'http://user:pw@localhost:8888' } }), /key box/);
  assert.throws(() => saveServices(h, packs, null), /nothing/);
  saveServices(h, packs, { nope: { provider: 'x' }, think: { provider: 'openai_compatible', base_url: 'http://localhost:11434/v1', model: 'llama3.2' } });
  assert.deepEqual(readServices(h, packs).think, { provider: 'openai_compatible', base_url: 'http://localhost:11434/v1', model: 'llama3.2' });
});

test('the API: services are shared by every vorld, and one brain can be given to the whole crew', async (t) => {
  await startServer(t);
  const v = (await call('GET', '/api/services')).data;
  assert.ok(v.slots.speak && v.providers.gradium);
  const r = await call('PUT', '/api/services', { listen: { provider: 'openai_speech', base_url: 'http://localhost:8000/v1', key_input: 'sk-local' } });
  assert.equal(r.status, 200);
  assert.ok(!JSON.stringify(r.data).includes('sk-local'));
  assert.equal(r.data.choices.listen.provider, 'openai_speech');
  assert.equal((await call('PUT', '/api/services', { listen: { provider: 'nope' } })).status, 400);
  const w = await newVorld({ name: 'Brainy', crew: [{ name: 'Ada' }, { name: 'Bo' }] });
  const next = (await call('PUT', `${w.root}/brain`, { brain: { provider: 'codex' } })).data;
  assert.ok(next.crew.every((m) => m.brain?.provider === 'codex'), 'everyone, the companion included');
  assert.equal((await call('PUT', `${w.root}/brain`, {})).status, 400);
  assert.ok(fs.existsSync(path.join(home, 'services.json')));
});
