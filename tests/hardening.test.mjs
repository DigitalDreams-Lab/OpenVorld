// Fixes that came over from TeamDrop: honest answers, ids that can never be paths, "allow once" given during a turn kept for the
// next one, safe headers, deleting a vorld for good, and an Antigravity hiccup retried instead of shown.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import YAML from 'yaml';
import { home, makeVorld } from './helpers/vorld.mjs';
import { startServer, call, newVorld } from './helpers/server.mjs';

const { TRUTH, brainOf } = await import('../engine/server/agents/runner.mjs');
const { readEvents } = await import('../engine/server/threads.mjs');
const { getParty } = await import('../engine/server/parties.mjs');
const { grant, listGrants, consumeOnce } = await import('../engine/server/gate.mjs');
const { run } = await import('../engine/server/agents/drivers/antigravity.mjs');
const { saveVorld } = await import('../engine/server/vorld.mjs');

test('every member is told to say only what is true and to ask for what is missing', () => {
  assert.match(TRUTH, /never invent/);
  assert.match(TRUTH, /ask the founder/);
  const src = fs.readFileSync('engine/server/agents/runner.mjs', 'utf8');
  assert.match(src, /commandHelp\(ctx, id, scope\), TRUTH/, 'it is part of every system prompt');
});

test('thread and party ids can never be paths', () => {
  const ctx = makeVorld({ name: 'Ids' });
  for (const id of ['../../vorld', '..', 'a/b', '', '.hidden', 'x'.repeat(90)]) {
    assert.throws(() => readEvents(ctx, id), /bad id/, id);
    assert.throws(() => getParty(ctx, id), /bad id|unknown party/, id);       // refused before any file is read
  }
});

test('"allow once" ends with the turn that used it, but one given while the turn ran is kept for the next', () => {
  const ctx = makeVorld({ name: 'Once', crew: [{ name: 'Ada' }] });
  const before = grant(ctx, { role: 'ada', capability: 'cmd.run', scope: 'npm test', answer: 'once' });
  const turnStart = Date.parse(before.at);
  const during = grant(ctx, { role: 'ada', capability: 'cmd.run', scope: 'npm run build', answer: 'once' });
  // the second one is given while the turn runs: make it clearly later than the turn's start (the clock may not have ticked)
  const file = path.join(ctx.dir, 'grants.yaml'), doc = YAML.parse(fs.readFileSync(file, 'utf8'));
  doc.grants.find((g) => g.id === during.id).at = new Date(turnStart + 1000).toISOString();
  fs.writeFileSync(file, YAML.stringify(doc));
  consumeOnce(ctx, 'ada', turnStart);
  assert.deepEqual(listGrants(ctx).map((g) => g.scope), ['npm run build']);
  consumeOnce(ctx, 'ada');
  assert.deepEqual(listGrants(ctx), []);
});

test('on Antigravity the companion and a CTO think on the deep tier, the rest of the crew on the balanced one', () => {
  let ctx = makeVorld({ name: 'Tiers', brain: { provider: 'antigravity' }, crew: [{ name: 'Rui', job: 'CTO' }, { name: 'Ana', job: 'CMO' }] });
  const tiers = ctx.providers.antigravity.models.tiers;
  assert.equal(brainOf(ctx, 'rui').model, tiers.deep);
  assert.equal(brainOf(ctx, 'ana').model, tiers.balanced);
  assert.equal(brainOf(ctx, ctx.crew.find((c) => c.role === 'companion').id).model, tiers.deep);
  ctx = saveVorld(ctx, (d) => { for (const m of d.crew) m.brain = { provider: 'codex' }; });
  assert.notEqual(brainOf(ctx, 'rui').model, tiers.deep, 'other brains keep one tier');
});

test('an Antigravity hiccup ("empty conversation id") is retried; a real error is not', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-retry-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const count = path.join(dir, 'count');
  fs.writeFileSync(path.join(dir, 'agy'), `#!${process.execPath}
import fs from 'node:fs';
const n = fs.existsSync(${JSON.stringify(count)}) ? Number(fs.readFileSync(${JSON.stringify(count)}, 'utf8')) : 0;
fs.writeFileSync(${JSON.stringify(count)}, String(n + 1));
if (n === 0) console.log(JSON.stringify({ event: 'result', result: { status: 'ERROR', error: 'failed to start conversation: empty conversation id' } }));
else console.log(JSON.stringify({ event: 'result', result: { status: 'SUCCESS', conversation_id: 'c-2', response: 'Back.' } }));
`, { mode: 0o755 });
  const old = process.env.PATH;
  process.env.PATH = `${dir}${path.delimiter}${old}`;
  t.after(() => { process.env.PATH = old; });
  const r = await run({ system: 's', prompt: 'p', cwd: dir, onEvent() {} });
  assert.equal(r.text, 'Back.');
  assert.equal(fs.readFileSync(count, 'utf8'), '2', 'started twice');
});

test('the API answers with safe headers, and a vorld is deleted only when its name is typed', async (t) => {
  await startServer(t);
  const w = await newVorld({ name: 'Going Away' });
  const r = await call('GET', `${w.root}/vorld`);
  assert.equal(r.headers['x-content-type-options'], 'nosniff');
  assert.equal(r.headers['cross-origin-resource-policy'], 'same-origin');
  assert.equal((await call('DELETE', w.root, { confirm: 'Going' })).status, 400);
  assert.ok(fs.existsSync(path.join(home, 'vorlds', w.id)));
  assert.equal((await call('DELETE', w.root, { confirm: ' Going Away ' })).status, 200);
  assert.equal(fs.existsSync(path.join(home, 'vorlds', w.id)), false);
  assert.equal((await call('GET', `${w.root}/vorld`)).status, 404);
});
