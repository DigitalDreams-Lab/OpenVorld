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

test('voice is off until it is set up: both slots start off, and each offers hosted and open-source choices', () => {
  const h = freshHome(), packs = allPacks(), s = readServices(h, packs);
  assert.deepEqual(Object.keys(s).sort(), ['listen', 'speak'], 'only voice: reading sites and quick thinking use an installed agent and need no setting');
  assert.deepEqual([s.listen.provider, s.speak.provider], ['none', 'none']);
  for (const slot of Object.keys(s)) assert.equal(serviceFor(h, packs, slot, {}).missing, undefined, `${slot} works out of the box`);
  const v = servicesView(h, packs);
  for (const [slot, open] of [['listen', 'openai_speech'], ['speak', 'openai_speech'], ['speak', 'system'], ['listen', 'openrouter'], ['speak', 'openrouter']]) assert.ok(v.slots[slot].providers.includes(open), `${slot}: ${open}`);
  for (const gone of ['firecrawl', 'tavily', 'searxng', 'brave', 'gemini', 'openai_compatible']) assert.equal(v.providers[gone], undefined, `${gone} is gone`);
});

test('a pasted key stays on this computer, owner-only, and is never in the view; a variable name is kept instead of a key', () => {
  const h = freshHome(), packs = allPacks();
  saveServices(h, packs, { speak: { provider: 'gradium', key_input: 'gd-secret-123' } });
  const keys = path.join(h, 'service-keys.json');
  assert.equal(JSON.parse(fs.readFileSync(keys, 'utf8')).gradium, 'gd-secret-123');
  if (process.platform !== 'win32') assert.equal(fs.statSync(keys).mode & 0o777, 0o600);
  assert.ok(!fs.readFileSync(path.join(h, 'services.json'), 'utf8').includes('gd-secret'), 'no key next to the choices');
  const view = servicesView(h, packs);
  assert.ok(!JSON.stringify(view).includes('gd-secret'), 'the browser never sees a key');
  assert.equal(view.providers.gradium.has_key, true);
  assert.equal(serviceFor(h, packs, 'speak', {}).key, 'gd-secret-123');
  // an environment variable name instead: the saved key is forgotten, the variable is read when used
  saveServices(h, packs, { speak: { provider: 'gradium', key_input: 'MY_GRADIUM' } });
  assert.equal(fs.existsSync(keys), false, 'the last key gone: no key file left');
  assert.equal(serviceFor(h, packs, 'speak', { MY_GRADIUM: 'from-env' }).key, 'from-env');
  assert.match(serviceFor(h, packs, 'speak', {}).missing, /Gradium/);
  // the pack's own variable works with nothing saved
  saveServices(h, packs, { listen: { provider: 'openrouter' } });
  assert.equal(serviceFor(h, packs, 'listen', { OPENROUTER_API_KEY: 'sk-or' }).key, 'sk-or');
});

test('only choices a slot offers, and only plain http(s) addresses without credentials', () => {
  const h = freshHome(), packs = allPacks();
  assert.throws(() => saveServices(h, packs, { listen: { provider: 'system' } }), /unknown choice/, 'the system voices cannot hear you');
  assert.throws(() => saveServices(h, packs, { listen: { provider: 'openai_speech', base_url: 'file:///etc/passwd' } }), /http/);
  assert.throws(() => saveServices(h, packs, { listen: { provider: 'openai_speech', base_url: 'http://user:pw@localhost:8000' } }), /key box/);
  assert.throws(() => saveServices(h, packs, null), /nothing/);
  saveServices(h, packs, { nope: { provider: 'x' }, listen: { provider: 'openai_speech', base_url: 'http://localhost:9000/v1', stt_model: 'small' } });
  assert.deepEqual(readServices(h, packs).listen, { provider: 'openai_speech', base_url: 'http://localhost:9000/v1', stt_model: 'small' });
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
