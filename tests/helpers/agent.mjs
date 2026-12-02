// A fake `claude` on the PATH: it answers what `reply.txt` holds as the agent's one JSON message, and writes what it was asked
// (the system prompt file and what came on its input) to `seen.json`, so a test can check what OpenVorld sent to the agent.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Install the fake. Returns { reply(text), seen() }; the PATH and the detection are restored when the test ends. */
export async function fakeClaude(t, text = '{}', { fail = '' } = {}) {
  const { detected } = await import('../../engine/server/vorld.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-claude-'));
  const reply = path.join(dir, 'reply.txt'), seen = path.join(dir, 'seen.json');
  fs.writeFileSync(reply, text);
  fs.writeFileSync(path.join(dir, 'claude'), `#!${process.execPath}
import fs from 'node:fs';
const a = process.argv.slice(2);
if (a[0] === '--version') { console.log('9.9.9 (fake)'); process.exit(0); }
const file = a[a.indexOf('--system-prompt-file') + 1];
let stdin = ''; process.stdin.on('data', (d) => { stdin += d; }).on('end', () => {
  fs.writeFileSync(${JSON.stringify(seen)}, JSON.stringify({ args: a, system: file ? fs.readFileSync(file, 'utf8') : '', stdin }));
  if (${JSON.stringify(fail)}) { console.log(JSON.stringify({ type: 'result', is_error: true, result: ${JSON.stringify(fail)} })); process.exit(1); }
  console.log(JSON.stringify({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: fs.readFileSync(${JSON.stringify(reply)}, 'utf8') } } }));
  console.log(JSON.stringify({ type: 'result', is_error: false, total_cost_usd: 0 }));
});
`, { mode: 0o755 });
  const old = process.env.PATH;
  process.env.PATH = `${dir}${path.delimiter}${old}`;
  detected(true);
  t.after(() => { process.env.PATH = old; fs.rmSync(dir, { recursive: true, force: true }); detected(true); });
  return { reply: (x) => fs.writeFileSync(reply, x), seen: () => JSON.parse(fs.readFileSync(seen, 'utf8')) };
}
