// The vorld's profile beyond its one line: website, slogan, mission, the brief every crew member reads before every task, the brand
// voice and colors (an office is painted in them). Filled from a link in the new-vorld form, or typed; changed in Settings.
import { useEffect, useRef, useState } from 'react';
import { api, droppedLogo, uploadVorldLogo, vorldLogo } from '../api';
import { play } from '../audio/sfx';

export type Brand = { colors: string[]; voice: string };
export type Profile = { website: string; slogan: string; mission: string; brief: string; language?: string; brand: Brand };

export const emptyProfile = (): Profile => ({ website: '', slogan: '', mission: '', brief: '', brand: { colors: [], voice: '' } });
export const profileOf = (v: any): Profile => ({
  website: v?.website ?? '', slogan: v?.slogan ?? '', mission: v?.mission ?? '', brief: v?.brief ?? '', language: v?.language,
  brand: { colors: v?.brand?.colors ?? [], voice: v?.brand?.voice ?? '' },
});

const MAX_COLORS = 6;

export function ProfileFields({ value, onChange, office }: { value: Profile; onChange: (next: Profile) => void; office?: boolean }) {
  const set = (patch: Partial<Profile>) => onChange({ ...value, ...patch });
  const colors = value.brand.colors;
  const setColors = (next: string[]) => set({ brand: { ...value.brand, colors: next } });
  return <>
    <label>Website<input className="field" dir="auto" value={value.website} maxLength={300} placeholder="e.g. lanterntea.com" inputMode="url" onChange={(e) => set({ website: e.target.value })} /></label>
    <label>Slogan<input className="field" dir="auto" value={value.slogan} maxLength={120} placeholder="e.g. Tea worth slowing down for." onChange={(e) => set({ slogan: e.target.value })} /></label>
    <label>Mission<textarea className="field" dir="auto" rows={2} value={value.mission} maxLength={400} placeholder="Why it exists." onChange={(e) => set({ mission: e.target.value })} /></label>
    <label>Brief<textarea className="field" dir="auto" rows={7} value={value.brief} maxLength={6000} placeholder="What you offer, for whom, rivals, key facts, priorities. Every crew member reads this before every task." onChange={(e) => set({ brief: e.target.value })} /></label>
    <label>Voice<input className="field" dir="auto" value={value.brand.voice} maxLength={200} placeholder="e.g. warm, calm and a little playful" onChange={(e) => set({ brand: { ...value.brand, voice: e.target.value } })} /></label>
    <div className="brand-colors">
      <span>Brand colors{office ? <small className="muted"> (the office is painted in the first two)</small> : null}</span>
      <div className="row wrap">
        {colors.map((c, i) => <span key={i} className="brand-color">
          <input type="color" value={c} aria-label={`Brand color ${i + 1}`} onChange={(e) => setColors(colors.map((x, k) => (k === i ? e.target.value : x)))} />
          <button type="button" className="x" aria-label={`Remove brand color ${i + 1}`} onClick={() => setColors(colors.filter((_, k) => k !== i))}>✕</button>
        </span>)}
        {colors.length < MAX_COLORS && <button type="button" className="btn small" onClick={() => setColors([...colors, '#3fb5a8'])}>+ Color</button>}
      </div>
    </div>
  </>;
}

type Step = { id: string; label: string; state: 'wait' | 'run' | 'done' | 'skip' | 'fail'; detail: string };
export type Draft = { name: string; about: string; slogan: string; mission: string; brief: string; website: string; language: string; brand: Brand; logo: boolean;
  crew: Array<{ name: string; gender: 'male' | 'female' | null; intro: string; job: string; function: string; personality: string; objectives: string[] }> };

/**
 * Start from a link: the site is read here, and the first agent installed on this computer drafts the vorld.
 * `ready` is false when no agent was found (the panel says so).
 */
export function FromLink({ mode, ready, onDraft }: { mode: string; ready: boolean; onDraft: (d: Draft, job: string, logo: string | null) => void }) {
  const [link, setLink] = useState('');
  const [job, setJob] = useState<{ id: string; steps: Step[]; brand: any; done: boolean } | null>(null);
  const [error, setError] = useState('');
  // which agent and model reads the site: every agent found, with its models; the default is preselected
  const [choices, setChoices] = useState<{ agents: { id: string; label: string; models: string[]; model: string; broken: boolean }[]; default: { agent: string; model: string } | null } | null>(null);
  const [pick, setPick] = useState(''), [touched, setTouched] = useState(false);       // untouched = automatic: the first agent that works, skipping one that fails
  const loadChoices = () => api('/drop/agents').then((c) => { setChoices(c); setPick((p) => (touched && p ? p : c.default ? `${c.default.agent}|${c.default.model}` : '')); }).catch(() => setChoices(null));
  useEffect(() => { void loadChoices(); }, []);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const start = async () => {
    setError(''); setJob(null);
    if (!ready) { setError('This needs an agent installed on this computer and signed in: Claude Code, Codex, Antigravity or OpenCode.'); return; }
    try {
      const [agent, model] = touched ? pick.split('|') : [];
      const { id } = await api('/drop', { body: { website: link, mode, ...(agent ? { agent, model } : {}) } });
      for (;;) {
        await new Promise((r) => setTimeout(r, 700));
        if (!alive.current) return;
        const j = await api(`/drop/${id}`);
        setJob(j);
        if (!j.done) continue;
        if (j.error) { setError(j.error); play('ui.error'); return; }
        const blob = j.logo ? await droppedLogo(id).catch(() => null) : null;
        if (!alive.current) return;
        play('trial.passed');
        onDraft(j.draft, id, blob ? URL.createObjectURL(blob) : null);
        return;
      }
    } catch (e: any) { if (alive.current) { setError(e.message); play('ui.error'); } }
    finally { if (alive.current && !touched) void loadChoices(); }       // an agent that failed is marked, and the default moves to the next
  };
  const running = !!job && !job.done && !error;
  return (
    <div className="from-link">
      <div className="pf-row">
        <input className="field grow" dir="auto" inputMode="url" spellCheck={false} value={link} placeholder="lanterntea.com" aria-label="Website" disabled={running} onChange={(e) => setLink(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (link.trim() && !running) void start(); } }} />
        {choices && choices.agents.length > 0 && (
          <select className="field drop-model" aria-label="Which agent and model reads it" title="The agent and model that read the site and draft the vorld" value={pick} disabled={running} onChange={(e) => { setPick(e.target.value); setTouched(true); }}>
            {choices.agents.map((a) => (
              <optgroup key={a.id} label={`${a.label}${a.broken ? ' (not working)' : ''}`}>
                {(a.models.length ? a.models : ['']).map((m) => <option key={m} value={`${a.id}|${m}`}>{m || 'default model'}</option>)}
              </optgroup>
            ))}
          </select>
        )}
        <button type="button" className="btn small" disabled={!link.trim() || running} onClick={() => void start()}>{running ? 'Reading…' : 'Read it'}</button>
      </div>
      {!ready && <p className="muted small">Reading a site needs an agent installed on this computer and signed in: Claude Code, Codex, Antigravity or OpenCode.</p>}
      {job && (
        <div role="status" aria-live="polite">
          {job.brand?.colors?.length > 0 && <div className="drop-colors">{job.brand.colors.map((c: string) => <i key={c} style={{ background: c }} title={c} />)}</div>}
          <ol className="drop-steps">
            {job.steps.filter((s) => s.state !== 'skip' || s.detail).map((s) => (
              <li key={s.id} className={s.state}>
                <span className="drop-mark">{s.state === 'done' ? '✓' : s.state === 'run' ? <span className="spin" /> : s.state === 'fail' ? '✕' : s.state === 'skip' ? '–' : '·'}</span>
                <span className="drop-label">{s.label}{s.detail && s.state !== 'wait' && <small dir="auto">{s.detail}</small>}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

/** The vorld's logo in Settings: shown, replaced with an image file, or removed. Applied at once; `onSaved` gets the new vorld view. */
export function LogoField({ vorld, revision, onSaved }: { vorld: string; revision: string; onSaved: (view: any) => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true, made: string | null = null;
    if (revision) vorldLogo(vorld).then((b) => { if (live && b) setUrl((made = URL.createObjectURL(b))); }).catch(() => {});
    else setUrl(null);
    return () => { live = false; if (made) URL.revokeObjectURL(made); };
  }, [vorld, revision]);
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    if (file.size > 2 * 1024 * 1024) { setError('Use a logo under 2 MB.'); return; }
    try { onSaved(await uploadVorldLogo(vorld, file)); play('ui.click'); } catch (e: any) { setError(e.message); play('ui.error'); }
  };
  const remove = async () => { try { onSaved(await api(`/vorlds/${vorld}/logo`, { method: 'DELETE' })); } catch (e: any) { setError(e.message); } };
  return (
    <div className="brand-colors">
      <span>Logo</span>
      <div className="vorld-logo-row">
        {url ? <img className="drop-logo" src={url} alt="The vorld's logo" /> : <span className="muted small">No logo yet.</span>}
        <label className="btn small">{url ? 'Replace…' : 'Choose an image…'}<input type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} /></label>
        {url && <button type="button" className="btn small" onClick={() => void remove()}>Remove</button>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
