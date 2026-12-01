// Voice and web: who hears you, who speaks for the crew, who reads and searches the web, and the quick model for small
// jobs (packs/core/services.yaml). One form, used when founding a vorld and in Settings; the choice is shared by every vorld.
// Keys typed here go to the server and stay on this computer; a saved key is never shown again.
import { useEffect, useState } from 'react';
import { api } from '../api';

export type ServicesView = { slots: Record<string, any>; providers: Record<string, any>; choices: Record<string, any> };
export type ServicesDraft = Record<string, any>;

const looksLikeEnvName = (s: string) => /^[A-Z_][A-Z0-9_]{1,63}$/.test(String(s).trim());

/** The services the server knows, and a draft of the founder's edits (null until loaded). */
export function useServices() {
  const [view, setView] = useState<ServicesView | null>(null);
  const [draft, setDraft] = useState<ServicesDraft>({});
  useEffect(() => { api('/services').then(setView).catch(() => setView(null)); }, []);
  const changed = Object.keys(draft).length > 0;
  /** Send the edits (only when there are some); returns the new view. */
  const save = async () => {
    if (!changed) return view;
    const next = await api('/services', { method: 'PUT', body: draft });
    setView(next); setDraft({});
    return next;
  };
  return { view, draft, setDraft, changed, save };
}

/** One line that says what is picked, for a folded form. */
export function servicesSummary(view: ServicesView, draft: ServicesDraft = {}) {
  return Object.entries(view.slots).map(([slot, def]) => `${def.label}: ${view.providers[(draft[slot] ?? view.choices[slot])?.provider]?.label ?? 'Off'}`).join(' · ');
}

export function ServicesForm({ view, draft, setDraft }: { view: ServicesView; draft: ServicesDraft; setDraft: (f: (d: ServicesDraft) => ServicesDraft) => void }) {
  const current = (slot: string) => ({ ...view.choices[slot], ...(draft[slot] ?? {}) });
  const set = (slot: string, patch: any) => setDraft((d) => ({ ...d, [slot]: { ...current(slot), ...patch } }));
  const fieldsOf = (p: any, slot: string) => Object.entries(p?.fields ?? {}).filter(([, f]: any) => !Array.isArray(f?.slots) || f.slots.includes(slot));
  const pick = (slot: string, provider: string) => {
    const fields = Object.fromEntries(fieldsOf(view.providers[provider], slot).map(([k, f]: any) => [k, view.choices[slot]?.provider === provider ? view.choices[slot][k] ?? f.default : f.default ?? '']));
    setDraft((d) => ({ ...d, [slot]: { provider, ...fields } }));
  };
  return (
    <div className="services">
      {Object.entries(view.slots).map(([slot, def]: any) => {
        const c = current(slot), p = view.providers[c.provider] ?? {};
        const keyLabel = p.has_key ? 'Key saved ✓' : p.key_from ? `Using ${p.key_from}` : p.key_optional ? 'API key (if it needs one)' : `API key, or env var name (${p.key})`;
        return (
          <div key={slot} className="service">
            <label className="service-pick"><span><b>{def.label}</b><small className="muted"> {def.help}</small></span>
              <select className="field" value={c.provider} onChange={(e) => pick(slot, e.target.value)}>
                {(def.providers ?? []).map((id: string) => <option key={id} value={id}>{view.providers[id]?.label ?? id}</option>)}
              </select>
            </label>
            {(p.note || p.site) && <p className="muted small service-note">{p.note} {p.site && <a href={p.site} target="_blank" rel="noreferrer noopener">{new URL(p.site).host}</a>}</p>}
            {(fieldsOf(p, slot).length > 0 || p.key) && (
              <div className="service-fields">
                {fieldsOf(p, slot).map(([k, f]: any) => (
                  <label key={k}>{f.label ?? k}<input className="field" spellCheck={false} value={c[k] ?? ''} placeholder={f.default ?? ''} onChange={(e) => set(slot, { [k]: e.target.value })} /></label>
                ))}
                {p.key && (
                  <label>Key<span className="key-box">
                    <input className="field" type={looksLikeEnvName(c.key_input ?? '') ? 'text' : 'password'} autoComplete="off" spellCheck={false}
                      title="Paste a key or an environment variable name. A saved key is never shown; paste a new one to replace it."
                      placeholder={keyLabel} value={c.key_input ?? ''} onChange={(e) => set(slot, { key_input: e.target.value })} />
                    {p.has_key && c.key_input === undefined && <button type="button" className="btn small" title="Forget the key saved on this computer" onClick={() => set(slot, { key_input: '' })}>Forget key</button>}
                  </span></label>
                )}
              </div>
            )}
          </div>
        );
      })}
      <p className="muted small">Shared by every vorld on this computer. Keys stay on this computer and are never shown again; you can also give the name of an environment variable set before OpenVorld starts.</p>
    </div>
  );
}
