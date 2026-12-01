// The mediator: who is the founder talking to when they speak out loud, and what do they want done? From each sentence:
//   person : one crew member (called by name, or the one the founder is already talking with). The answer goes into that member's
//            voice chat of the day; the talk ends when the founder says goodbye, turns to the crew, or goes quiet
//   team   : the whole crew. The all-hands room answers (the right person, or a few); nobody walks anywhere
//   action : a move: "come here", "meet" (the mode's meeting place), "take a break" (its lounge), "back to work" (home)
// With the big talk button, standing next to a member sends the words to them, and standing away from everyone sends them to the crew.
// Rules answer first (a name, "everyone", goodbye, a move), so most sentences need no model; the rest go to the quick model when
// one is set up (think.mjs: Gemini, Gemini Decision 1, or any OpenAI-compatible model), else a safe default.
import { askJson, thinker } from './think.mjs';
import { nameCalled } from './voice.mjs';

const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
export const IDLE_MS = 150_000;                       // a conversation with a person that went quiet this long is over

const ALL = /\b(everyone|everybody|all of you|you all|whole (team|crew)|the (team|crew)|team|crew|guys|folks|alle zusammen|ihr alle|das team|tous|toute l'équipe|todos|el equipo|todo el equipo|todos vocês|a equipe)\b/i;
// the moves, in the words of both modes: an office's meeting room, lounge and desks, a village's Party Hall, plaza and homes
const ACTIONS = [
  ['summon', /\b(come (here|over|to me)|come see me|come and see me|get over here|over here|kommt (mal )?(zu mir|her)|komm(t)? (mal )?her|venez (ici|me voir)|viens (ici|me voir)|vengan|ven aquí|venham|vem aqui)\b/i],
  ['gather', /\b(meeting room|conference room|party hall|let'?s (have a )?meeting|team meeting|let'?s meet|gather (up|everyone|in|round|around)|besprechungsraum|meetingraum|salle de réunion|sala de reuniones|sala de reunião)\b/i],
  ['lounge', /\b(sofa|couch|lounge|plaza|town square|take a (short )?break|have a break|chill out|relax a bit|auf das sofa|aufs sofa|pause machen|canapé|faites une pause|el sofá|un descanso|o sofá|uma pausa)\b/i],
  ['dismiss', /\b(back to (your )?(desks?|work|seats?|homes?|houses?)|get back to work|go back to (your )?(desks?|work|homes?|houses?)|go home|dismissed|zurück an (die|eure) arbeit|zurück an eure plätze|retournez (à|au) (vos|votre)|vuelvan a (sus|su)|voltem para)\b/i],
];
const BYE = /^(ok(ay)?[,. ]+)?(thanks?( you)?( (a lot|so much))?|thank you( (so much|very much))?|bye( bye)?|goodbye|that'?s (all|it|enough)|talk (to you )?later|see you( later)?|never ?mind|cheers|danke( schön)?|tschüss|merci|au revoir|gracias|adiós|obrigad[oa]|tchau)\b[^?]{0,40}$/i;
const words = (t) => String(t).trim().split(/\s+/).filter(Boolean).length;

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    mode: { type: 'STRING', enum: ['person', 'team'], description: 'person: the founder is talking with ONE crew member (named, or continuing with the current partner). team: everyone, or no one in particular.' },
    who: { type: 'ARRAY', items: { type: 'STRING' }, description: 'person: exactly one id. team: the one or two ids whose job owns the topic (most often one).' },
  },
  required: ['mode', 'who'],
};

const line = (ctx, e) => `${e.role ? ctx.member(e.role)?.name ?? e.role : 'Founder'}: ${String(e.text).replace(/\s+/g, ' ').slice(0, 160)}`;
export const lastLines = (ctx, events, n = 4) => events.filter((e) => (e.type === 'founder.message' || e.type === 'agent.text') && e.text).slice(-n).map((e) => line(ctx, e));
const ids = (v) => (Array.isArray(v) ? v.map(String) : []);

/**
 * Decide what a spoken sentence is. `state`: { target (the member the founder is talking with now, or null), recent: lines of the
 * current conversation (newest last), near (sent by the big talk button: the member the founder stands next to, or null) }. Returns
 * { mode: 'person' | 'team', who: ids, end: boolean, action: null | { type, who: ids }, via: 'rule' | 'near' | 'far' | 'model' | 'decision' | 'fallback' }.
 */
export async function mediate(ctx, text, members, { target = null, recent = [], near } = {}) {
  const t = String(text ?? '').trim();
  const named = [...new Set(members.filter((id) => nameCalled(ctx, t, [id])))];
  const everyone = ALL.test(t);
  const out = (o) => ({ mode: 'team', who: [], end: false, action: null, via: 'rule', ...o });

  for (const [type, re] of ACTIONS) if (re.test(t)) return out({ action: { type, who: named.length && !everyone ? named : members } });

  if (target && words(t) <= 8 && BYE.test(t)) return out({ mode: 'person', who: [target], end: true });
  if (named.length > 1) return out({ mode: 'team', who: named.slice(0, 3) });
  if (named.length === 1 && !everyone) return out({ mode: 'person', who: named });
  if (everyone) return out({ mode: 'team', who: members.slice(0, 3) });
  if (near !== undefined) return near && members.includes(near) ? out({ mode: 'person', who: [near], via: 'near' }) : out({ mode: 'team', who: [], via: 'far' });
  if (target && words(t) <= 3) return out({ mode: 'person', who: [target] });            // "yes", "go on", "why?": the same person

  const fallback = () => out({ mode: target ? 'person' : 'team', who: [target ?? members[0]], via: 'fallback' });
  const s = thinker(ctx.home, ctx.packs);
  if (!s) return fallback();
  if (s.provider === 'gemini' && /decision/i.test(s.model ?? '')) {
    try { return out({ ...(await decide(ctx, t, members, { target, recent, key: s.key, model: s.model })), via: 'decision' }); } catch { return fallback(); }
  }
  const people = members.map((id) => { const m = ctx.member(id); return `${id}: ${m.name}, ${m.job || 'crew member'}. ${(m.function || '').slice(0, 140)}`; }).join('\n');
  try {
    const r = await askJson({
      system: 'You route what the founder says out loud to their crew. If a conversation with one crew member is going on and the new sentence is a follow-up to it (same topic, a short reply, or an answer to their question), it is "person" with that member. If it is a new topic that another member\'s job owns, or for no one in particular, it is "team" with the one member (rarely two) whose job owns the topic. A member\'s name in the sentence means that member. Use only ids from the list.',
      prompt: `Crew:\n${people}\n\nCurrent conversation partner: ${target ?? 'none'}\nLast lines:\n${recent.slice(-4).join('\n') || '(none)'}\n\nThe founder now says: "${t.slice(0, 500)}"`,
      schema: SCHEMA, timeoutMs: 6000,
    }, { home: ctx.home, packs: ctx.packs });
    const who = [...new Set(ids(r.who).filter((id) => members.includes(id)))].slice(0, 2);
    if (r.mode === 'person' && (who[0] || target)) return out({ mode: 'person', who: [who[0] ?? target], via: 'model' });
    return out({ mode: 'team', who: who.length ? who : [members[0]], via: 'model' });
  } catch { return fallback(); }
}

/**
 * Gemini Decision 1 (the Decisions API): no text is written, each typed question comes back as a probability. One call: "is this a
 * follow-up to the person the founder is talking with?" and "whose job owns this?" (a choice among the crew).
 */
export async function decide(ctx, text, members, { target = null, recent = [], key, model, fetchImpl = fetch } = {}) {
  if (!key) throw new Error('no Gemini key');
  const owners = Object.fromEntries(members.map((id) => { const m = ctx.member(id); return [id, `${m.name}, ${m.job || 'crew member'}. ${(m.function || '').slice(0, 140)}`]; }));
  const partner = target ? ctx.member(target)?.name ?? target : null;
  const questions = {
    owner: { type: 'choice', instructions: 'Whose job owns what the founder is saying or asking about now?', criteria: owners },
    ...(target ? { follow_up: { type: 'noul', instructions: `Is the founder's new sentence a follow-up to their conversation with ${partner} (the same topic, a short reply, or an answer to ${partner}'s question), and not a new topic?`, criteria: { true_description: `It continues the conversation with ${partner}.`, false_description: 'It is a new topic or a general question.' } } } : {}),
  };
  const input = `Conversation partner: ${partner ?? 'none'}\nLast lines:\n${recent.slice(-4).join('\n') || '(none)'}\n\nThe founder now says: "${text.slice(0, 500)}"`;
  const res = await fetchImpl(`${GEMINI}/decisions`, { method: 'POST', headers: { 'x-goog-api-key': key, 'content-type': 'application/json' }, signal: AbortSignal.timeout(6000), body: JSON.stringify({ model, input, questions }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message ?? `HTTP ${res.status}`);
  const owner = members.includes(data.answers?.owner?.choice) ? data.answers.owner.choice : members[0];
  if (target && (data.answers?.follow_up?.noul ?? 0) >= 0.5) return { mode: 'person', who: [target] };
  return { mode: 'team', who: [owner] };
}

/** What the one who was asked says when the crew is sent somewhere, in the vorld's language and the mode's words (theme areas). */
export function ackFor(action, { language = 'en', areas = {}, one = false } = {}) {
  const meeting = areas.meeting ?? 'the meeting', lounge = areas.lounge ?? 'the lounge';
  const A = {
    en: { summon1: 'On my way!', lounge1: `Off to the ${lounge}!`, summon: 'On our way!', gather: `Heading to the ${meeting}!`, lounge: `To the ${lounge} we go!`, dismiss: 'Back to work!' },
    de: { summon1: 'Ich komme!', lounge1: 'Kurze Pause!', summon: 'Wir kommen!', gather: 'Auf zur Besprechung!', lounge: 'Kurze Pause!', dismiss: 'Zurück an die Arbeit!' },
    fr: { summon1: "J'arrive !", lounge1: 'Petite pause !', summon: 'On arrive !', gather: 'On va à la réunion !', lounge: 'Petite pause !', dismiss: 'Retour au travail !' },
    es: { summon1: '¡Voy!', lounge1: '¡Un descanso!', summon: '¡Vamos!', gather: '¡A la reunión!', lounge: '¡Un descanso!', dismiss: '¡De vuelta al trabajo!' },
    pt: { summon1: 'Já vou!', lounge1: 'Uma pausa!', summon: 'Já vamos!', gather: 'Para a reunião!', lounge: 'Uma pausa!', dismiss: 'De volta ao trabalho!' },
  };
  const lang = A[language] ?? A.en;
  return (one && lang[`${action}1`]) || lang[action] || '';
}
