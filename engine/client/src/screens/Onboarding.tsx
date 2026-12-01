// Founding a vorld: one short form. Pick how it looks (a village or an office), optionally start from a website (it is read and a
// draft fills the form: name, profile, brand and a crew), name it, say what it is for, pick its
// project folder (the one place the whole crew works on), pick a start (a crew and a starter party), name your companion
// and pick the brain everyone thinks with.
// Everything can be changed later in the game.
import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { play } from '../audio/sfx';
import { ServicesForm, servicesSummary, useServices } from '../ui/Services';
import { FromLink, ProfileFields, emptyProfile, type Draft, type Profile } from '../ui/VorldProfile';

type Agent = { name: string; job: string; function: string; slot?: number; edited?: boolean; gender?: string | null; intro?: string; personality?: string; objectives?: string[] };

export function Onboarding({ boot, onDone, onCancel }: { boot: any; onDone: (id: string) => void; onCancel: () => void }) {
  const templates: any[] = boot.templates;
  const modes: any[] = boot.modes?.length ? boot.modes : [{ id: 'village', label: 'Village', description: '', theme: boot.theme }];
  const [mode, setMode] = useState<string>(modes[0].id);
  const look = modes.find((m) => m.id === mode)?.theme ?? boot.theme;       // the words and names of the chosen mode
  const names: string[] = look.agent_names ?? boot.theme.agent_names ?? [];
  const [name, setName] = useState('');
  const [about, setAbout] = useState('');
  const [template, setTemplate] = useState(templates[0]?.id ?? 'blank');
  const [crew, setCrew] = useState<Agent[]>([]);
  const [companion, setCompanion] = useState({ name: look.companion?.name ?? 'Buzz', form: look.companion?.form ?? 'creature', species: look.companion?.species ?? 'bee' });
  const [companionEdited, setCompanionEdited] = useState(false);
  // another mode: the default names follow it (a bee called Buzz in a village, a secretary called Dot in an office), unless you typed your own
  useEffect(() => {
    if (!companionEdited) setCompanion({ name: look.companion?.name ?? 'Buzz', form: look.companion?.form ?? 'creature', species: look.companion?.species ?? 'bee' });
    setCrew((c) => c.map((a) => (a.slot !== undefined && !a.edited ? { ...a, name: names[a.slot] ?? a.name } : a)));
  }, [mode]);
  const [brain, setBrain] = useState(boot.detected[0]?.id ?? 'none');
  const [project, setProject] = useState('');           // '' = a new folder inside the vorld
  const [ownFolder, setOwnFolder] = useState(false);
  const [native, setNative] = useState<string | null>(null);
  useEffect(() => { api('/fs/native').then((r) => setNative(r.native ?? null)).catch(() => setNative(null)); }, []);
  const pick = async () => {
    try { const r = await api('/fs/pick', { body: { start: project || undefined, prompt: 'Choose the project folder' } }); if (r.path) setProject(r.path); }
    catch (e: any) { setError(e.message); play('ui.error'); }
  };
  const services = useServices();
  const [showServices, setShowServices] = useState(false);
  const servicesRef = useRef<HTMLElement>(null);
  const thinkPicked = ((services.draft.think ?? services.view?.choices?.think)?.provider ?? 'none') !== 'none';
  // started from a link: the draft's profile, the job (its logo is kept when the vorld is founded) and the logo to show
  const [profile, setProfile] = useState<Profile>(emptyProfile());
  const [showProfile, setShowProfile] = useState(false);
  const [drop, setDrop] = useState<{ job: string; logo: string | null; useLogo: boolean } | null>(null);
  const takeDraft = (d: Draft, job: string, logo: string | null) => {
    setName(d.name); setAbout(d.about);
    setProfile({ website: d.website, slogan: d.slogan, mission: d.mission, brief: d.brief, language: d.language, brand: d.brand });
    setCrew(d.crew.map((c) => ({ ...c, edited: true })));
    setDrop({ job, logo, useLogo: !!logo }); setShowProfile(true);
  };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const t = templates.find((x) => x.id === template);
  // picking a start fills the crew with its members (named from the theme); edits after that are yours
  useEffect(() => { setCrew((t?.crew ?? []).map((c: any, i: number) => ({ name: names[i] ?? `Agent ${i + 1}`, job: c.job ?? '', function: c.function ?? '', slot: i }))); }, [template]);
  const setAgent = (i: number, patch: Partial<Agent>) => setCrew((c) => c.map((a, k) => (k === i ? { ...a, ...patch, ...('name' in patch ? { edited: true } : {}) } : a)));
  const found = async () => {
    setBusy(true); setError('');
    try {
      await services.save();                 // voice and web are shared by every vorld: saved first, so this one starts with them
      const r = await api('/vorlds', { body: { mode, name, about, template, crew: crew.map(({ edited, ...a }) => a), companion, brain: { provider: brain }, project: ownFolder ? project : null,
        ...profile, ...(drop ? { drop: drop.job, use_logo: drop.useLogo } : {}) } });
      if (crew.some((a) => a.intro?.trim())) { try { sessionStorage.setItem('ov.intro', r.id); } catch { /* storage unavailable */ } }
      play('trial.passed'); onDone(r.id);
    } catch (e: any) { setError(e.message); play('ui.error'); } finally { setBusy(false); }
  };
  return (
    <div className="title-screen onboarding">
      <form className="title-card panel ob-form" onSubmit={(e) => { e.preventDefault(); void found(); }}>
        <h1 className="logo small">New vorld</h1>

        {modes.length > 1 && (
          <section>
            <h3>How it looks</h3>
            <div className="ob-modes" role="radiogroup" aria-label="How the vorld looks">
              {modes.map((m) => (
                <button type="button" role="radio" aria-checked={m.id === mode} key={m.id} className={`ob-mode ${m.id === mode ? 'on' : ''}`} onClick={() => { play('ui.click'); setMode(m.id); }}>
                  <span className={`mode-badge ${m.id}`}>{m.label}</span>
                  <span>{m.description}</span>
                </button>
              ))}
            </div>
            <p className="muted small">Both work the same way: the same crew, chats, parties and writs. You can talk to your crew in either.</p>
          </section>
        )}

        <section>
          <h3>Start from a link <small className="muted">(optional)</small></h3>
          <p className="muted small">Give the website of your business or project: it is read, and the form below is filled with a draft (name, brief, brand and a crew that fits). You can change everything before you create it.</p>
          <FromLink mode={mode} ready={thinkPicked} beforeStart={services.save} onDraft={takeDraft}
            onSetup={() => { setShowServices(true); setTimeout(() => servicesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50); }} />
          {drop?.logo && <label className="radio drop-logo-row"><img className="drop-logo" src={drop.logo} alt="The logo found on the site" /><input type="checkbox" checked={drop.useLogo} onChange={(e) => setDrop({ ...drop, useLogo: e.target.checked })} /> Use this logo</label>}
        </section>

        <section>
          <label>Name<input className="field" dir="auto" autoFocus value={name} maxLength={60} placeholder="e.g. Lantern Tea Co." onChange={(e) => setName(e.target.value)} /></label>
          <label>What is it for?<textarea className="field" dir="auto" rows={2} value={about} maxLength={400} placeholder="The project, company or activity your crew works on. Every crew member reads this." onChange={(e) => setAbout(e.target.value)} /></label>
        </section>

        <section>
          {showProfile
            ? <><h3>Profile</h3><ProfileFields value={profile} onChange={setProfile} office={mode === 'office'} /></>
            : <p className="small"><button type="button" className="link" onClick={() => setShowProfile(true)}>+ Slogan, mission, brief and brand colors</button> <span className="muted">(optional; every crew member reads them)</span></p>}
        </section>

        <section>
          <h3>Project folder</h3>
          <p className="muted small">The one folder the whole crew works on. Everyone can read it; changing files in it needs your writ. Each member also gets a workbench of their own, and a private {look.private_place || 'house'} for their keys.</p>
          <label className="radio"><input type="radio" name="project" checked={!ownFolder} onChange={() => setOwnFolder(false)} /> A new folder inside the vorld</label>
          <label className="radio"><input type="radio" name="project" checked={ownFolder} onChange={() => setOwnFolder(true)} /> A folder on this computer (a repo, a shared drive…)</label>
          {ownFolder && (
            <div className="pf-row">
              <input className="field grow" value={project} placeholder="/Users/you/projects/lantern-tea" onChange={(e) => setProject(e.target.value)} />
              {native && <button type="button" className="btn small" onClick={pick}>Choose…</button>}
            </div>
          )}
        </section>

        <section>
          <h3>Start with</h3>
          <div className="ob-templates">
            {templates.map((x) => (
              <button type="button" key={x.id} className={`ob-template ${x.id === template ? 'on' : ''}`} onClick={() => { play('ui.click'); setTemplate(x.id); }}>
                <b>{x.label}</b><span>{x.description}</span>
                {x.parties?.length > 0 && <small>Starts with a party: {x.parties.join(', ')}</small>}
              </button>
            ))}
          </div>
        </section>

        <section>
          <h3>Your crew</h3>
          {crew.map((a, i) => (
            <div key={i} className="ob-agent">
              <input className="field" dir="auto" value={a.name} maxLength={40} placeholder="Name" onChange={(e) => setAgent(i, { name: e.target.value })} />
              <input className="field" dir="auto" value={a.job} maxLength={40} placeholder="Job title" onChange={(e) => setAgent(i, { job: e.target.value })} />
              <input className="field grow" dir="auto" value={a.function} maxLength={400} placeholder="What they do" title={a.objectives?.length ? `Objectives:\n${a.objectives.map((o) => `• ${o}`).join('\n')}` : undefined} onChange={(e) => setAgent(i, { function: e.target.value })} />
              <button type="button" className="x" aria-label={`Remove ${a.name}`} onClick={() => setCrew((c) => c.filter((_, k) => k !== i))}>✕</button>
            </div>
          ))}
          <button type="button" className="btn small" onClick={() => setCrew((c) => [...c, { name: names[c.length] ?? '', job: '', function: '' }])}>+ Agent</button>
        </section>

        <section className="ob-row">
          <div>
            <h3>{mode === 'office' ? 'Your secretary' : 'Your companion'}</h3>
            <label>Name<input className="field" dir="auto" value={companion.name} maxLength={40} onChange={(e) => { setCompanionEdited(true); setCompanion({ ...companion, name: e.target.value }); }} /></label>
          </div>
          <div>
            <h3>Brain</h3>
            <p className="muted small">Everyone thinks with this until you pick another in their settings. API models (OpenRouter, Ollama…) can be added in Settings.</p>
            {[...boot.detected, { id: 'none', label: 'None for now' }].map((d: any) => (
              <label key={d.id} className="radio"><input type="radio" name="brain" checked={brain === d.id} onChange={() => setBrain(d.id)} /> {d.label}{d.version ? <small className="muted"> {d.version}</small> : null}</label>
            ))}
          </div>
        </section>

        {services.view && (
          <section ref={servicesRef}>
            <h3>Voice and web</h3>
            <p className="muted small">Who hears you, who speaks for the crew, and who reads and searches the web. All optional; every vorld on this computer shares them.</p>
            {showServices
              ? <ServicesForm view={services.view} draft={services.draft} setDraft={services.setDraft} />
              : <p className="small services-summary">{servicesSummary(services.view, services.draft)} <button type="button" className="link" onClick={() => setShowServices(true)}>Change</button></p>}
          </section>
        )}

        {error && <p className="error" role="alert">{error}</p>}
        <div className="row between">
          <button type="button" className="btn" onClick={onCancel}>Back</button>
          <button className="btn primary big" disabled={busy || !name.trim() || (ownFolder && !project.trim())}>{busy ? 'Creating…' : 'Create the vorld'}</button>
        </div>
      </form>
    </div>
  );
}
