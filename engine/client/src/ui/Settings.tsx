// Vorld settings: name and purpose, its profile (slogan, mission, brief, brand voice, colors and logo), model endpoints (OpenAI-compatible; the key is read from an environment variable
// you name, never stored), the project folder, the workbenches folder, the writs you granted, and sound.
import { IconButton } from './IconButton';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { emit, setState, toast, useStore } from '../store';
import { play, setSfxVolume } from '../audio/sfx';
import { notify, notifyPrefs, setNotifyPrefs } from '../notify';
import { setHintHidden, useHintHidden } from './hintPref';
import { FolderPicker, useFolderDialog } from './FolderPicker';
import { openAbout, APP_VERSION, BrandIcon } from './Brand';
import { AddYourBrain } from './AddYourBrain';
import { ServicesForm, useServices } from './Services';
import { useBrainChoices } from './MemberSettings';
import { LogoField, ProfileFields, profileOf } from './VorldProfile';
import { useConfirm } from './ConfirmDialog';

/** The same test as the server's: a variable name is SHOUTED; anything else in the key box is a key (and is masked). */
const looksLikeEnvName = (s: string) => /^[A-Z_][A-Z0-9_]{1,63}$/.test(String(s).trim());

const tail = (p: string) => { const parts = p.split('/').filter(Boolean); return parts.length > 3 ? `…/${parts.slice(-2).join('/')}` : p; };
const close = () => setState({ modal: null });

export function Settings() {
  const wid = useStore((s) => s.vorldId)!;
  const vorld = useStore((s) => s.vorld);
  const [s, setS] = useState<any>(null);
  const [w, setW] = useState({ name: vorld.vorld.name, about: vorld.vorld.about });
  const [vp, setVp] = useState(() => profileOf(vorld.vorld));
  const [profile, setProfile] = useState({ name: vorld.profile?.name ?? '', about: vorld.profile?.about ?? '' });
  const [saving, setSaving] = useState(false);
  const services = useServices();
  useEffect(() => { api(`/vorlds/${wid}/settings`).then(setS).catch((e) => toast({ kind: 'error', title: e.message })); }, [wid]);
  if (!s) return null;
  const endpoints: any[] = s.providers.filter((p: any) => p.id === 'openai-compatible');
  const presets = s.catalog.find((c: any) => c.id === 'openai-compatible')?.presets ?? {};
  const setEndpoint = (p: any, patch: any) => setS((x: any) => ({ ...x, providers: x.providers.map((q: any) => (q === p ? { ...q, ...patch } : q)) }));
  const addEndpoint = (name: string) => {
    const p = presets[name] ?? {};
    let n = name, k = 1; while (s.providers.some((q: any) => q.name === n)) n = `${name}-${++k}`;
    setS((x: any) => ({ ...x, providers: [...x.providers, { id: 'openai-compatible', name: n, base_url: p.base_url ?? '', api: p.api, api_key_env: '' }] }));
  };
  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      // the key box takes a key or a variable name: untouched keeps what is saved, emptied forgets it, anything typed is sent for the server to sort out
      const providers = s.providers.map(({ key_input, has_key, ...q }: any) => (key_input === undefined ? q : key_input === '' ? { ...q, api_key_env: '', remove_key: true } : { ...q, api_key: key_input }));
      await api(`/vorlds/${wid}/settings`, { method: 'PUT', body: { providers } });
      await services.save();
      const savedProfile = await api('/profile', { method: 'PUT', body: profile });
      const next = await api(`/vorlds/${wid}`, { method: 'PUT', body: { ...w, ...vp } });
      const updated = { ...next, profile: savedProfile };
      setState({ vorld: updated, modal: null }); emit('vorld', updated); play('seal.approved');
    } catch (e: any) { toast({ kind: 'error', title: e.message }); play('ui.error'); }
    finally { setSaving(false); }
  };
  return (
    <div className="modal-bg" onPointerDown={(e) => e.stopPropagation()} onClick={close}>
      <div className="modal panel settings" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
        <header className="row between"><div className="settings-brand"><BrandIcon size={44} /><div><h2>Settings</h2><span className="muted small">OpenVorld · v{APP_VERSION}</span></div></div><IconButton icon="close" title="Close" onClick={close} /></header>
        <h3>Your profile</h3>
        <label>Your name<input className="field" dir="auto" autoComplete="nickname" value={profile.name} maxLength={80} placeholder="What should the crew call you?" onChange={event => setProfile({ ...profile, name: event.target.value })} /></label>
        <label><span id="profile-about-label">About me</span><textarea dir="auto" aria-labelledby="profile-about-label" className="field" rows={3} value={profile.about} maxLength={2000} placeholder="Your role, interests, and how you like to work." onChange={event => setProfile({ ...profile, about: event.target.value })} /></label>
        <p className="muted small">Shared across your vorlds in this data folder. Your crew uses this as context when you work together.</p>
        <h3>Vorld</h3>
        <label>Name<input className="field" dir="auto" value={w.name} maxLength={60} onChange={(e) => setW({ ...w, name: e.target.value })} /></label>
        <label>What it is for<textarea className="field" dir="auto" rows={2} value={w.about} maxLength={400} placeholder="The project, company or activity this vorld runs. Every crew member reads this." onChange={(e) => setW({ ...w, about: e.target.value })} /></label>
        <ProfileFields value={vp} onChange={setVp} office={vorld.mode === 'office'} />
        <LogoField vorld={wid} revision={vorld.vorld.logo_revision ?? ''} onSaved={(view) => { const updated = { ...view, profile: vorld.profile }; setState({ vorld: updated }); emit('vorld', updated); }} />

        <h3>Brains</h3>
        <p className="muted">Found on this computer: {s.detected.map((d: any) => d.label).join(', ') || 'no agent CLI'} <button className="link" onClick={async () => { const d = await api('/detect', { body: {} }).catch(() => null); if (d) setS({ ...s, detected: d }); }}>look again</button>. Pick each member's brain in their settings (⚙).</p>
        <AddYourBrain onFound={(d) => setS({ ...s, detected: d })} />
        <CrewBrain />
        <h4>Model endpoints (OpenAI-compatible)</h4>
        {endpoints.map((p, i) => (
          <div key={i} className="endpoint endpoint-row">
            <b>{p.name}</b>
            <input className="field" placeholder="base URL" value={p.base_url ?? ''} onChange={(e) => setEndpoint(p, { base_url: e.target.value })} />
            <span className="key-box">
              <input className="field" type={looksLikeEnvName(p.key_input ?? p.api_key_env ?? '') ? 'text' : 'password'} autoComplete="off" spellCheck={false} title="Paste a key or an environment variable name. A saved key is never shown; paste a new one to replace it."
                placeholder={p.has_key && p.key_input === undefined ? 'Key saved ✓' : 'API key, or env var name'}
                value={p.key_input ?? (p.has_key ? '' : p.api_key_env ?? '')} onChange={(e) => setEndpoint(p, { key_input: e.target.value })} />
              {p.has_key && p.key_input === undefined && <button type="button" className="btn small" title="Forget the key saved on this computer" onClick={() => setEndpoint(p, { key_input: '' })}>Forget key</button>}
            </span>
            <button className="btn small" onClick={() => setS((x: any) => ({ ...x, providers: x.providers.filter((q: any) => q !== p) }))}>Remove</button>
          </div>
        ))}
        <div className="row wrap">{Object.keys(presets).map((p) => <button key={p} className="btn small" onClick={() => addEndpoint(p)}>+ {p}</button>)}</div>
        <p className="muted small">Paste the key itself and it stays on this computer (never in the vorld file, a chat or a message), or type the name of an environment variable such as <code>OPENROUTER_API_KEY</code> set before OpenVorld starts. <b>+ openai-compatible</b> is for any other address.</p>

        <h3>Voice</h3>
        <p className="muted">Who hears you and who speaks for the crew. Off by default: with both off, there is no voice anywhere in the app.</p>
        {services.view && <ServicesForm view={services.view} draft={services.draft} setDraft={services.setDraft} />}

        <ProjectFolder />
        <DefaultFolder />
        <h3>Display</h3>
        <HintSetting />
        <h3>Sound</h3>
        <label className="form-row"><span>Effects</span><input type="range" min={0} max={1} step={0.05} defaultValue={0.8} onChange={(e) => { setSfxVolume(Number(e.target.value)); play('ui.click'); }} /></label>
        <h3>Notifications</h3>
        <NotifySettings />
        <h3>Delete this vorld</h3>
        <DeleteVorld />
        <div className="settings-about"><p className="muted small">Saved on this computer in <code>{s.storage.vorld}</code></p><button className="link" onClick={openAbout}>About OpenVorld</button></div>
        <div className="row end"><button className="btn" onClick={close}>Cancel</button><button className="btn primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button></div>
      </div>
    </div>
  );
}

/** One brain for the whole crew at once: every member, the companion included. Each member can still pick another in their settings. */
function CrewBrain() {
  const wid = useStore((s) => s.vorldId)!;
  const { choices } = useBrainChoices(wid);
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const apply = async () => {
    if (!pick || busy) return;
    const [provider, name] = pick.split('#');
    setBusy(true);
    try { const next = await api(`/vorlds/${wid}/brain`, { method: 'PUT', body: { brain: { provider, name: name || undefined } } }); setState({ vorld: next }); emit('vorld', next); play('seal.approved'); toast({ kind: 'info', title: 'The whole crew uses this brain now' }); }
    catch (e: any) { toast({ kind: 'error', title: e.message }); play('ui.error'); }
    finally { setBusy(false); }
  };
  return (
    <div className="row wrap crew-brain">
      <label className="grow">Brain for the whole crew<select className="field" value={pick} onChange={(e) => setPick(e.target.value)}>
        <option value="">Choose…</option>
        {choices.map((c: any) => <option key={c.value} value={c.value}>{c.label}</option>)}
      </select></label>
      <button type="button" className="btn small" disabled={!pick || busy} onClick={apply}>{busy ? 'Applying…' : 'Use for everyone'}</button>
    </div>
  );
}

/** The vorld's project folder: shared by the whole crew (read for everyone, writes by writ). */
function ProjectFolder() {
  const wid = useStore((s) => s.vorldId)!;
  const project = useStore((s) => s.vorld)?.vorld?.project;
  const { native, choose } = useFolderDialog('fs.write');
  const [folder, setFolder] = useState(project?.path ?? '');
  const [typing, setTyping] = useState(false);
  const save = async (p: string | null) => {
    try { const w = await api(`/vorlds/${wid}`, { method: 'PUT', body: { project: p } }); setState({ vorld: w }); emit('vorld', w); setTyping(false); }
    catch (e: any) { toast({ kind: 'error', title: e.message }); }
  };
  const change = async () => {
    if (!native) { setTyping(true); return; }
    try { const p = await choose(project?.path); if (p) await save(p); } catch (e: any) { toast({ kind: 'error', title: e.message }); }
  };
  if (!project) return null;
  return (
    <>
      <h3>Project folder</h3>
      <p className="muted">The one folder the whole crew works on. Everyone can read it; changing files in it needs your writ.</p>
      {!typing ? (
        <div className="pf-row">
          <code className="pf-path" title={project.path}>{tail(project.path)}</code>
          {!project.exists && <span className="error small">missing</span>}
          <button className="btn small" onClick={change}>Change</button>
          {project.chosen && <button className="btn small" onClick={() => save(null)}>Back to the vorld's own folder</button>}
        </div>
      ) : (
        <>
          <FolderPicker label="Project folder" value={folder} onChange={setFolder} capability="fs.write" />
          <div className="row"><button className="btn small primary" disabled={!folder.trim()} onClick={() => save(folder)}>Use this folder</button><button className="btn small" onClick={() => setTyping(false)}>Cancel</button></div>
        </>
      )}
    </>
  );
}

/** The folder every crew member's own work folder is made in. */
function DefaultFolder() {
  const wid = useStore((s) => s.vorldId)!;
  const space = useStore((s) => s.vorld)?.benches;
  const { native, choose } = useFolderDialog('fs.write');
  const [folder, setFolder] = useState(space?.base ?? '');
  const [typing, setTyping] = useState(false);
  const save = async (base: string | null) => {
    try { const w = await api(`/vorlds/${wid}`, { method: 'PUT', body: { bench_base: base } }); setState({ vorld: w }); emit('vorld', w); setTyping(false); }
    catch (e: any) { toast({ kind: 'error', title: e.message }); }
  };
  const change = async () => {
    if (!native) { setTyping(true); return; }
    try { const p = await choose(space?.base); if (p) await save(p); } catch (e: any) { toast({ kind: 'error', title: e.message }); }
  };
  if (!space) return null;
  return (
    <>
      <h3>Workbenches</h3>
      <p className="muted">Each crew member's Main bench is made inside this folder, unless you give them another folder in their settings. They can have more workbenches there too.</p>
      {!typing ? (
        <div className="pf-row">
          <code className="pf-path" title={space.base}>{tail(space.base)}</code>
          <button className="btn small" onClick={change}>Change</button>
          {space.custom && <button className="btn small" onClick={() => save(null)}>Back to the vorld folder</button>}
        </div>
      ) : (
        <>
          <FolderPicker label="Default folder" value={folder} onChange={setFolder} capability="fs.write" />
          <div className="row"><button className="btn small primary" disabled={!folder.trim()} onClick={() => save(folder)}>Use this folder</button><button className="btn small" onClick={() => setTyping(false)}>Cancel</button></div>
        </>
      )}
    </>
  );
}

/** How the crew gets your attention: a chime when someone needs you, and desktop notifications while the window is out of sight. */
/** The walking hint at the bottom of the map; the choice is kept in this browser and takes effect at once. */
function HintSetting() {
  const hidden = useHintHidden();
  return <label className="check"><input type="checkbox" checked={!hidden} onChange={(e) => setHintHidden(!e.target.checked)} /> Show the hint at the bottom of the map (how to walk and talk)</label>;
}

function NotifySettings() {
  const [prefs, setPrefs] = useState(notifyPrefs());
  const set = (patch: Partial<typeof prefs>) => { setNotifyPrefs(patch); setPrefs(notifyPrefs()); };
  const mac = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform);
  const sendTest = async () => {
    const r = await notify({ kind: 'attention', title: 'OpenVorld', body: 'This is how a notification looks.' }, { force: true });
    const chime = r.sound ? 'The chime played.' : 'The chime is switched off.';
    const banner = { sent: mac ? 'A desktop notification was sent to macOS. No banner? macOS holds banners while the display is asleep (they wait in Notification Center) and a Focus mode mutes them; also check System Settings → Notifications → OpenVorld allows banners and sounds.' : 'A desktop notification was sent.', blocked: 'Desktop notifications are blocked here. Allow them for OpenVorld in your system or browser settings.', unsupported: 'This window cannot show desktop notifications.', off: 'Desktop notifications are switched off above.', 'not-needed': '' }[r.desktop];
    toast({ kind: r.desktop === 'blocked' || r.desktop === 'unsupported' ? 'error' : 'info', title: 'Test sent', body: `${chime} ${banner}`.trim() }, 9000);
  };
  return (
    <>
      <label className="check"><input type="checkbox" checked={prefs.sound} onChange={(e) => set({ sound: e.target.checked })} /> Play a chime when someone needs me</label>
      <label className="check"><input type="checkbox" checked={prefs.desktop} onChange={(e) => set({ desktop: e.target.checked })} /> Show a desktop notification when OpenVorld is in the background</label>
      <p className="muted small">The crew's work itself (tool calls, typing) is silent. A notification means someone is waiting for your answer, or a job ended while you were away.</p>
      <div className="row"><button className="btn small" onClick={() => void sendTest()}>Send a test</button></div>
    </>
  );
}

/** Delete the vorld for good: its crew, chats, memory, vaults and sign-ins go. The folders it worked on are yours and stay. */
function DeleteVorld() {
  const wid = useStore((s) => s.vorldId)!, name = useStore((s) => s.vorld.vorld.name) as string;
  const [ask, dialog] = useConfirm();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    let typed = '';
    const yes = await ask({ title: `Delete ${name} for good?`, danger: true, ok: 'Delete the vorld',
      body: 'This deletes the crew, every chat, their memory, saved secrets and sign-ins. It cannot be undone. The project folder and other folders on this computer that the crew worked on are not touched.',
      input: { label: `Type "${name}" to confirm`, max: 120 }, onText: (t) => { typed = t; } });
    if (!yes) return;
    if (typed.trim() !== name.trim()) { toast({ kind: 'error', title: 'The name did not match: nothing was deleted' }); return; }
    setBusy(true);
    try {
      await api(`/vorlds/${wid}`, { method: 'DELETE', body: { confirm: typed } });
      try { localStorage.removeItem('ov.lastVorld'); sessionStorage.setItem('ov.atTitle', '1'); } catch { /* storage unavailable */ }
      location.reload();
    } catch (e: any) { toast({ kind: 'error', title: e.message }); play('ui.error'); setBusy(false); }
  };
  return (
    <>
      <p className="muted small">Delete everything OpenVorld keeps for this vorld. Your own folders stay.</p>
      <div className="row"><button type="button" className="btn small danger" disabled={busy} onClick={() => void go()}>{busy ? 'Deleting…' : 'Delete this vorld…'}</button></div>
      {dialog}
    </>
  );
}
