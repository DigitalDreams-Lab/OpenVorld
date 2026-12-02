// What docs/REMOTE.md promises, checked on a real server process: it listens on loopback only, answers only to the host names it
// was told about, and every setting the guide names exists.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });
const get = (port, pathname, headers, host = '127.0.0.1') => new Promise((resolve, reject) => {
  const req = http.request({ host, port, path: pathname, headers, timeout: 20000 }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
  req.on('error', reject).on('timeout', () => req.destroy(new Error('timeout'))).end();
});

async function startEngine(t, env = {}) {
  const port = await freePort(), home = fs.mkdtempSync(path.join(os.tmpdir(), 'ov-remote-'));
  const child = spawn(process.execPath, ['engine/server/index.mjs'], { cwd: root, env: { ...process.env, OV_PORT: String(port), OV_TOKEN: 'test-token', OPENVORLD_HOME: home, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => { child.kill('SIGKILL'); fs.rmSync(home, { recursive: true, force: true }); });
  await new Promise((resolve, reject) => {
    let out = '';
    child.stdout.on('data', (d) => { out += d; if (out.includes('OpenVorld server on')) resolve(); });
    child.on('exit', (code) => reject(new Error(`the engine stopped (${code}): ${out}`)));
    setTimeout(() => reject(new Error('the engine did not start')), 20000);
  });
  return port;
}

test('the engine answers only to localhost and the names it was told about, and only with the token', async (t) => {
  const port = await startEngine(t, { OV_DEV_HOSTS: 'vorld.example.ts.net' });
  const token = { 'x-ov-token': 'test-token' };
  assert.equal(await get(port, '/api/boot', { ...token, host: `localhost:${port}` }), 200);
  assert.equal(await get(port, '/api/boot', { ...token, host: `127.0.0.1:${port}` }), 200);
  assert.equal(await get(port, '/api/boot', { ...token, host: 'vorld.example.ts.net' }), 200, 'a name listed in OV_DEV_HOSTS (a Tailscale name)');
  assert.equal(await get(port, '/api/boot', { ...token, host: 'evil.example' }), 403, 'any other name is refused, even with the token');
  assert.equal(await get(port, '/api/boot', { ...token, host: `localhost:${port + 1}` }), 403, 'the port counts too: a tunnel has to use the same one');
  assert.equal(await get(port, '/api/boot', { host: `localhost:${port}` }), 401, 'no token, no answer');
  assert.equal(await get(port, '/', { host: 'evil.example' }), 403, 'the page, which carries the token, is refused too');
});

test('the engine listens on loopback only: no other address of this computer answers', async (t) => {
  const port = await startEngine(t);
  assert.equal(await get(port, '/api/boot', { 'x-ov-token': 'test-token' }), 200);
  const external = Object.values(os.networkInterfaces()).flat().find((a) => a && !a.internal && a.family === 'IPv4');
  if (!external) return t.skip('this computer has no address besides loopback');
  await assert.rejects(get(port, '/api/boot', { 'x-ov-token': 'test-token', host: `localhost:${port}` }, external.address), /ECONNREFUSED/);
});

test('every OV_ or OPENVORLD_ setting the remote guide names exists in the engine', () => {
  const guide = fs.readFileSync(path.join(root, 'docs/REMOTE.md'), 'utf8');
  const code = ['engine/server', 'desktop', 'tools'].flatMap((d) => fs.readdirSync(path.join(root, d), { recursive: true }).filter((f) => /\.(mjs|js)$/.test(f)).map((f) => fs.readFileSync(path.join(root, d, f), 'utf8'))).join('\n');
  const named = [...new Set(guide.match(/\b(?:OV|OPENVORLD)_[A-Z_]+\b/g))];
  assert.ok(named.length >= 4, 'the guide names its settings');
  for (const name of named) assert.ok(code.includes(name), `${name} is in the engine`);
});
