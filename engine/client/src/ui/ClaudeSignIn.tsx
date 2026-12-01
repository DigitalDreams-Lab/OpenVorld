// Under a "Claude Code is signed out" error in a chat: a button that signs the CLI in again (the server runs
// `claude auth login`, which opens the Anthropic sign-in page in the browser), then watches until it is signed in.
import { useEffect, useState } from 'react';
import { api } from '../api';
import { getState } from '../store';

/** Is this error Claude Code being signed out? Only asked when someone in the vorld thinks with Claude Code. */
export const claudeSignedOut = (message: string) =>
  /claude auth login|signed out|failed to authenticate|please run \/login|oauth/i.test(message ?? '') && (getState().vorld?.crew ?? []).some((c: any) => c.brain?.provider === 'claude-code');

type State = { loggedIn?: boolean; error?: string; login?: { running?: boolean; url?: string | null; needsCode?: boolean; ok?: boolean; error?: string | null } };

export function ClaudeSignIn() {
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false), [code, setCode] = useState('');
  const running = !!state?.login?.running;
  // while a sign-in is open, check every two seconds whether it finished
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => { api<State>('/brains/claude/auth').then(setState).catch(() => {}); }, 2000);
    return () => clearInterval(t);
  }, [running]);
  useEffect(() => { api<State>('/brains/claude/auth').then(setState).catch(() => {}); }, []);

  const start = async () => {
    setBusy(true);
    try { const login = await api<State['login']>('/brains/claude/login', { method: 'POST' }); setState((s) => ({ ...s, login })); }
    catch (e: any) { setState((s) => ({ ...s, error: e.message })); }
    finally { setBusy(false); }
  };
  const sendCode = async () => {
    try { const login = await api<State['login']>('/brains/claude/login/code', { body: { code } }); setCode(''); setState((s) => ({ ...s, login })); }
    catch (e: any) { setState((s) => ({ ...s, error: e.message })); }
  };

  if (state?.loggedIn) return <div className="log ok">✔ Claude Code is signed in. Send your message again.</div>;
  return (
    <div className="claude-signin">
      {!running && <button className="btn small primary" disabled={busy} onClick={start}>{busy ? 'Opening…' : 'Sign in to Claude'}</button>}
      {running && <div className="log">Finish signing in on the page that opened in your browser{state?.login?.url ? <> (or <a href={state.login.url} target="_blank" rel="noreferrer noopener">open it here</a>)</> : null}. This updates by itself.</div>}
      {running && state?.login?.needsCode && (
        <div className="row">
          <input className="field" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Code from the sign-in page" aria-label="Sign-in code" />
          <button className="btn small" disabled={!code.trim()} onClick={sendCode}>Send</button>
        </div>
      )}
      {(state?.login?.error || state?.error) && !running && <div className="log err">✖ {state?.login?.error || state?.error}</div>}
    </div>
  );
}
