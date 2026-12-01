// Signing Claude Code in from a chat: OpenVorld runs the CLI's own `claude auth login` and reports `claude auth status`.
// No password or token passes through OpenVorld; a fake `claude` stands in for the CLI here.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import './helpers/vorld.mjs';
import { startServer, call } from './helpers/server.mjs';

const { claudeAuthStatus, startClaudeLogin, sendClaudeLoginCode, claudeLoginState } = await import('../engine/server/agents/claude-auth.mjs');

/** A fake `claude`: `auth status --json` says what `state` holds; `auth login` prints a link, asks for a code and signs in with it. */
function fakeClaude(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-claude-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const state = path.join(dir, 'state');
  fs.writeFileSync(path.join(dir, 'claude'), `#!${process.execPath}
import fs from 'node:fs';
const [a, b] = process.argv.slice(2);
if (a === 'auth' && b === 'status') { console.log(JSON.stringify({ loggedIn: fs.existsSync(${JSON.stringify(state)}), authMethod: 'claude.ai', email: 'founder@example.com' })); process.exit(0); }
if (a === 'auth' && b === 'login') {
  console.log('Opening https://claude.ai/oauth/authorize?code=true&state=abc in your browser');
  console.log('Paste code here if prompted >');
  process.stdin.once('data', (d) => { if (String(d).trim() === 'good-code') { fs.writeFileSync(${JSON.stringify(state)}, 'in'); process.exit(0); } console.error('Invalid code'); process.exit(1); });
}
`, { mode: 0o755 });
  const old = process.env.PATH;
  process.env.PATH = `${dir}${path.delimiter}${old}`;
  t.after(() => { process.env.PATH = old; });
}
const until = async (f) => { for (let i = 0; i < 100 && !f(); i++) await new Promise((r) => setTimeout(r, 50)); };

test('the sign-in runs the CLI\'s own login: its https link is shown, a pasted code is passed on, and the status follows', async (t) => {
  fakeClaude(t);
  assert.equal((await claudeAuthStatus()).loggedIn, false);
  assert.equal(sendClaudeLoginCode('x'), false, 'no code without a sign-in waiting');
  const first = startClaudeLogin();
  assert.equal(first.running, true);
  await until(() => claudeLoginState().needsCode);
  const s = claudeLoginState();
  assert.equal(s.url, 'https://claude.ai/oauth/authorize?code=true&state=abc');
  assert.equal(startClaudeLogin().running, true, 'a second click joins the sign-in in progress');
  assert.equal(sendClaudeLoginCode('has spaces'), false, 'a code is one word');
  assert.equal(sendClaudeLoginCode('good-code'), true);
  await until(() => !claudeLoginState().running);
  assert.equal(claudeLoginState().ok, true);
  assert.deepEqual(await claudeAuthStatus(), { loggedIn: true, method: 'claude.ai', email: 'founder@example.com' });
});

test('a wrong code ends the sign-in with the CLI\'s reason; the API reports the status', async (t) => {
  fakeClaude(t);
  await startServer(t);
  const started = (await call('POST', '/api/brains/claude/login')).data;
  assert.equal(started.running, true);
  await until(() => claudeLoginState().needsCode);
  assert.equal((await call('POST', '/api/brains/claude/login/code', { code: 'bad-code' })).status, 200);
  await until(() => !claudeLoginState().running);
  const r = (await call('GET', '/api/brains/claude/auth')).data;
  assert.equal(r.loggedIn, false);
  assert.match(r.login.error, /Invalid code/);
  assert.equal((await call('POST', '/api/brains/claude/login/code', { code: 'late' })).status, 409, 'nothing is waiting for a code now');
});

test('no Claude Code installed: a plain message, no crash', async (t) => {
  const old = process.env.PATH;
  process.env.PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'empty-path-'));
  t.after(() => { process.env.PATH = old; });
  assert.deepEqual(await claudeAuthStatus(), { loggedIn: false, error: 'Claude Code is not installed' });
});
