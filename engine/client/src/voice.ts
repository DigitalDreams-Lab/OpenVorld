// Talking with the crew out loud, in a village or an office. A loop: listen, send what was said, wait for the answer, speak it in
// the member's own voice, listen again. Who hears you and who speaks are the services the founder picked (Settings > Voice and web):
//   hearing  gradium        the microphone streams to Gradium's speech-to-text (the browser opens the socket with a single-use token)
//            openai_speech  the microphone is recorded and the recording is sent to the speech server through OpenVorld's server
//   speaking gradium        each member's own Gradium voice, streamed sentence by sentence
//            openai_speech  each sentence is spoken by the speech server (Kokoro, OpenAI…) through OpenVorld's server
//            system         this computer's own voices, offline
// The keys stay on the server. Where the words go is decided by the server's mediator: one member, the whole crew, or a move.
import { useSyncExternalStore } from 'react';
import { api, speechAudio, transcribeAudio } from './api';
import { play } from './audio/sfx';
import { emit, getState, memberOf, on, setState, toast } from './store';
import { sentencesOf, spokenText } from './speechText';
export { sentencesOf, spokenText };

export type Phase = 'idle' | 'starting' | 'listening' | 'thinking' | 'speaking';
export type VoiceState = { mode: 'off' | 'on'; phase: Phase; target: string | null; heard: string; saying: { who: string; text: string } | null; error: string; muted: boolean; near: string | null; ptt: boolean; holding: boolean };
type Slot = { provider: string; label: string; ready: boolean; missing?: string; voice?: string };
export type VoiceConfig = { listen: Slot; speak: Slot; router: boolean };

let state: VoiceState = { mode: 'off', phase: 'idle', target: null, heard: '', saying: null, error: '', muted: false, near: null, ptt: false, holding: false };
const subs = new Set<() => void>();
const set = (patch: Partial<VoiceState>) => { state = { ...state, ...patch }; subs.forEach((f) => f()); };
// who the founder stands next to (the member the "E" prompt shows), told by the map
on('near', (id: string | null) => { if (id !== state.near) set({ near: id ?? null }); });
let viaTalkButton = false;                     // the talk button: where the founder stands decides who hears them; a call from a member's panel stays with that member
export const voiceState = () => state;
export function useVoice(): VoiceState { return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state); }

// ---------------------------------------------------------------- which services
let config: VoiceConfig | null = null;
const cfgSubs = new Set<() => void>();
/** Ask the server which speech services are picked and ready (again after Settings changed them). */
export async function loadVoiceConfig() {
  try { config = await api<VoiceConfig>('/voice/config'); } catch { config = null; }
  cfgSubs.forEach((f) => f());
  return config;
}
export const voiceConfig = () => config;
export function useVoiceConfig(): VoiceConfig | null { return useSyncExternalStore((f) => { cfgSubs.add(f); return () => cfgSubs.delete(f); }, () => config); }
/** Can the founder talk out loud now? (Something hears them.) */
export const canListen = () => !!config?.listen.ready;

let audio: AudioContext | null = null;
/** One audio context for playing, started by a click or a key (the browser allows sound only after one). */
function player() { audio ??= new AudioContext(); if (audio.state === 'suspended') void audio.resume(); return audio; }

// ---------------------------------------------------------------- speaking
/** One member's spoken answer: sentences go in as they are written, the audio plays in order, `done` when it has been heard. */
interface Utterance { push(sentence: string): void; end(): void; stopNow(): void; readonly done: Promise<void> }
type Speaker = { id: string; name: string; gender?: string | null; speech?: { id: string } | null };

let speakChain: Promise<void> = Promise.resolve();
let speakGen = 0;                                          // bumped by stopSpeaking: lines queued before it are dropped
const utterances = new Set<Utterance>();
const b64ToBytes = (b64: string) => { const bin = atob(b64); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; };
const fetchToken = () => api<{ token: string; tts: string; asr: string }>('/voice/token');
const socketUrl = (base: string, token: string) => `${base}?token=${encodeURIComponent(token)}`;

/** The pieces every kind of utterance shares: its turn in line (`gate`), and finishing once. */
abstract class Base implements Utterance {
  readonly done: Promise<void>;
  protected closed = false; protected open = false;
  private finishIt!: (e?: Error) => void;
  constructor(protected gen: number, gate: Promise<void>) {
    this.done = new Promise<void>((resolve, reject) => { this.finishIt = (e) => { if (this.closed) return; this.closed = true; utterances.delete(this); this.cleanup(); e ? reject(e) : resolve(); }; });
    utterances.add(this);
    void gate.then(() => { if (this.closed) return; this.open = true; this.start(); });
  }
  protected finish(e?: Error) { this.finishIt(e); }
  protected cleanup() {}
  protected abstract start(): void;
  abstract push(sentence: string): void;
  abstract end(): void;
  stopNow() { this.finish(); }
}

/**
 * Gradium: streamed sentence by sentence while the answer is still being written. The service allows two sessions at once (the
 * microphone has one), so a member's socket opens only when it is their turn; a long answer is spoken over several sessions
 * (one takes about 1,200 characters), scheduled back to back so it is heard as one voice.
 */
const SESSION_CHARS = 1000;
class GradiumUtterance extends Base {
  private ws: WebSocket | null = null;
  private rate = 48000; private next = 0; private ready = false; private ended = false; private tries = 0;
  private queue: string[] = []; private sources = new Set<AudioBufferSourceNode>();
  private dialing = false; private rotating = false; private endSent = false; private chars = 0; private ending = false;
  constructor(private voiceId: string, gen: number, gate: Promise<void>) { super(gen, gate); }
  protected start() { void this.connect(); }
  protected cleanup() { try { this.ws?.close(); } catch { /* closed */ } }
  private async connect() {
    if (this.dialing || this.ws) return; this.dialing = true;
    try {
      const t = await fetchToken();                          // a token lives only a few seconds: fetched when it is used
      if (this.gen !== speakGen || this.closed) return this.finish();
      const ws = this.ws = new WebSocket(socketUrl(t.tts, t.token)), ctx = player(); this.dialing = false;
      const retry = () => { if (this.ws !== ws || this.tries >= 8) return false; this.tries++; this.ws = null; this.ready = false; try { ws.close(); } catch { /* closed */ } setTimeout(() => void this.connect(), 350); return true; };
      ws.onopen = () => ws.send(JSON.stringify({ type: 'setup', voice_id: this.voiceId, model_name: 'default', output_format: 'pcm' }));
      ws.onerror = () => { if (this.ws === ws) this.finish(new Error('the voice connection failed')); };
      ws.onclose = () => { if (this.ws !== ws) return; if (!this.endSent && this.carryOn(ws)) return; this.ended = true; this.maybeFinish(ctx); };
      ws.onmessage = (ev) => {
        const m = JSON.parse(String(ev.data));
        if (m.type === 'ready') { this.rate = Number(m.sample_rate) || 48000; this.ready = true; this.drain(); }
        else if (m.type === 'audio') {
          const bytes = b64ToBytes(m.audio), n = Math.floor(bytes.length / 2), view = new DataView(bytes.buffer, bytes.byteOffset, n * 2);
          const buf = ctx.createBuffer(1, n, this.rate), ch = buf.getChannelData(0);
          for (let i = 0; i < n; i++) ch[i] = view.getInt16(i * 2, true) / 32768;
          this.play(ctx, buf);
        } else if (m.type === 'end_of_stream') { if (this.carryOn(ws)) return; this.ended = true; this.maybeFinish(ctx); }
        else if (m.type === 'error') { if (/concurrency|expired/i.test(String(m.message)) && retry()) return; if (/too long/i.test(String(m.message)) && this.carryOn(ws)) return; this.finish(new Error(String(m.message ?? 'the voice failed').split('\n')[0])); }
      };
    } catch (e: any) { this.dialing = false; this.finish(e); }
  }
  private play(ctx: AudioContext, buf: AudioBuffer) {
    const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination);
    const at = Math.max(this.next, ctx.currentTime + 0.02); src.start(at); this.next = at + buf.duration;
    this.sources.add(src); src.onended = () => this.sources.delete(src);
  }
  private maybeFinish(ctx: AudioContext) {
    if (this.closed || !this.ended || !this.open) return;
    setTimeout(() => this.finish(), Math.max(0, (this.next - ctx.currentTime) * 1000) + 60);
  }
  private drain() {
    if (this.closed || this.endSent) return;
    if (!this.ws) {
      if (this.open && this.queue.length) void this.connect();
      else if (this.open && this.ending) { this.ending = false; this.endSent = true; this.ended = true; this.maybeFinish(player()); }
      return;
    }
    if (!this.ready || this.ws.readyState !== 1 || this.rotating) return;
    while (this.queue.length) {
      const q = this.queue[0];
      if (this.chars > 0 && this.chars + q.length > SESSION_CHARS) { this.rotating = true; this.ws.send(JSON.stringify({ type: 'end_of_stream' })); return; }
      this.queue.shift(); this.chars += q.length; this.ws.send(JSON.stringify({ type: 'text', text: q }));
    }
    if (this.ending) { this.ws.send(JSON.stringify({ type: 'end_of_stream' })); this.ending = false; this.endSent = true; }
  }
  private carryOn(ws: WebSocket): boolean {
    if (this.ws !== ws || this.closed || this.endSent) return false;
    if (!this.rotating && ++this.tries > 8) return false;
    this.rotating = false; this.ws = null; this.ready = false; this.chars = 0;
    try { ws.close(); } catch { /* closed */ }
    this.drain();
    return true;
  }
  push(sentence: string) { if (!sentence.trim() || this.closed) return; this.queue.push(sentence); this.drain(); }
  end() { if (this.closed) return; this.ending = true; this.drain(); }
  stopNow() { this.sources.forEach((x) => { try { x.stop(); } catch { /* ended */ } }); this.finish(); }
}

/** An OpenAI-compatible speech server (Kokoro, OpenAI…): each sentence's audio is asked for as soon as it is written, and played in order. */
class ServerUtterance extends Base {
  private fetches: Array<Promise<AudioBuffer | null>> = []; private ending = false; private playing = false; private next = 0;
  private sources = new Set<AudioBufferSourceNode>();
  constructor(private who: Speaker, gen: number, gate: Promise<void>) { super(gen, gate); }
  protected start() { void this.pump(); }
  private fetchOne(text: string): Promise<AudioBuffer | null> {
    return speechAudio(text, this.who.id, this.who.gender ?? null).then((buf) => player().decodeAudioData(buf))
      .catch((e) => { this.finish(e instanceof Error ? e : new Error(String(e))); return null; });
  }
  private async pump() {
    if (this.playing || !this.open || this.closed) return;
    this.playing = true;
    while (this.fetches.length && !this.closed && this.gen === speakGen) {
      const buf = await this.fetches.shift()!;
      if (!buf || this.closed) break;
      const ctx = player(), src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination);
      const at = Math.max(this.next, ctx.currentTime + 0.02); src.start(at); this.next = at + buf.duration;
      this.sources.add(src); src.onended = () => this.sources.delete(src);
    }
    this.playing = false;
    if (this.closed) return;
    if (this.gen !== speakGen) return this.finish();
    if (this.fetches.length) return void this.pump();
    if (this.ending) setTimeout(() => this.finish(), Math.max(0, (this.next - player().currentTime) * 1000) + 60);
  }
  push(sentence: string) { if (!sentence.trim() || this.closed) return; this.fetches.push(this.fetchOne(sentence)); void this.pump(); }
  end() { if (this.closed) return; this.ending = true; void this.pump(); }
  stopNow() { this.sources.forEach((x) => { try { x.stop(); } catch { /* ended */ } }); this.finish(); }
}

// this computer's voices: a member gets one that fits their gender (by its name, the usual system voices), else any English one
const FEMALE = /samantha|karen|moira|tessa|victoria|allison|ava|susan|zoe|serena|fiona|kate|female|woman|zira|hazel|jenny|aria|nicky/i;
const MALE = /daniel|alex|fred|tom|oliver|aaron|arthur|gordon|rishi|male|man|david|mark|guy|george|ryan/i;
const hash = (s: string) => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
function systemVoice(who: Speaker, language: string) {
  const all = typeof speechSynthesis !== 'undefined' ? speechSynthesis.getVoices() : [];
  const lang = all.filter((v) => v.lang?.toLowerCase().startsWith(language)), pool = lang.length ? lang : all;
  const want = who.gender === 'male' ? MALE : FEMALE, fit = pool.filter((v) => want.test(v.name) && !(who.gender === 'male' ? FEMALE : MALE).test(v.name));
  const list = fit.length ? fit : pool;
  return list.length ? list[hash(who.id) % list.length] : null;
}
/** This computer's own voices (speechSynthesis): offline and free. */
class SystemUtterance extends Base {
  private queue: string[] = []; private ending = false; private speaking = 0;
  constructor(private who: Speaker, private language: string, gen: number, gate: Promise<void>) { super(gen, gate); }
  protected start() { this.flush(); }
  protected cleanup() { if (this.speaking) try { speechSynthesis.cancel(); } catch { /* none */ } }
  private flush() {
    if (!this.open || this.closed) return;
    if (typeof speechSynthesis === 'undefined') return this.finish(new Error('this browser has no voices'));
    const voice = systemVoice(this.who, this.language);
    for (const text of this.queue.splice(0)) {
      const u = new SpeechSynthesisUtterance(text);
      if (voice) { u.voice = voice; u.lang = voice.lang; }
      if (!voice || !(this.who.gender === 'male' ? MALE : FEMALE).test(voice.name)) u.pitch = this.who.gender === 'male' ? 0.85 : 1.15;     // no voice of their gender: at least the pitch fits
      this.speaking++;
      u.onend = u.onerror = () => { this.speaking--; this.check(); };
      speechSynthesis.speak(u);
    }
    this.check();
  }
  private check() { if (this.ending && !this.speaking && !this.queue.length) this.finish(); }
  push(sentence: string) { if (!sentence.trim() || this.closed) return; this.queue.push(sentence); this.flush(); }
  end() { if (this.closed) return; this.ending = true; this.flush(); }
  stopNow() { try { speechSynthesis.cancel(); } catch { /* none */ } this.finish(); }
}

/** Nobody speaks (no voice service): the words are only shown. */
class SilentUtterance extends Base {
  private ending = false;
  protected start() { if (this.ending) this.finish(); }
  push() {}
  end() { this.ending = true; if (this.open) this.finish(); }
}

/** Start an utterance in a member's voice: it waits its turn behind the ones before it. */
function utterance(who: Speaker): Utterance {
  const prev = speakChain, provider = config?.speak.ready ? config.speak.provider : 'none';
  const language = getState().vorld?.vorld?.language ?? 'en';
  const u = provider === 'gradium' && who.speech?.id ? new GradiumUtterance(who.speech.id, speakGen, prev)
    : provider === 'openai_speech' ? new ServerUtterance(who, speakGen, prev)
    : provider === 'system' || provider === 'gradium' ? new SystemUtterance(who, language, speakGen, prev)
    : new SilentUtterance(speakGen, prev);
  speakChain = u.done.catch(() => {});
  return u;
}

/** Read a whole text aloud (an acknowledgement). Resolves when it has been heard. */
export function speak(text: string, who: Speaker): Promise<void> {
  const sentences = spokenText(text);
  if (!sentences.length) return Promise.resolve();
  const u = utterance(who);
  sentences.forEach((x) => u.push(x)); u.end();
  return u.done.catch((e) => { set({ error: String(e?.message ?? e) }); });
}
export const isSpeaking = () => utterances.size > 0;
/** Stop talking now and forget what was waiting to be said. */
export function stopSpeaking() {
  speakGen++;
  for (const u of [...utterances]) u.stopNow();
  speakChain = Promise.resolve();
}

// ---------------------------------------------------------------- listening
type Listen = { done: Promise<string>; cancel: () => void; send: () => void; inject: (text: string) => void; release: () => void };
const TIMED_OUT = /time ?out|timed out|inactiv|idle|no (audio|speech)|session (expired|limit|duration)|max(imum)? (duration|length|time)|too long|expired/i;
const RATES = [8000, 16000, 22050, 24000, 44100, 48000];
const toB64 = (buf: ArrayBuffer) => { let s = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
let mic: { stop: () => void } | null = null;
let muted = false;                                        // while a member is talking, so the speakers are not heard as the founder
const gate = () => state.holding || (!state.ptt && !muted && !state.muted);     // push to talk: only while Space is held

/** The microphone, at a rate the speech services take, with the tap that hands out 16-bit PCM chunks. */
async function openMic() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  let ctx = new AudioContext();
  const rate = RATES.includes(ctx.sampleRate) ? ctx.sampleRate : 48000;
  if (ctx.sampleRate !== rate) { await ctx.close(); ctx = new AudioContext({ sampleRate: rate }); }
  await ctx.audioWorklet.addModule('/mic-tap.js');
  const node = new AudioWorkletNode(ctx, 'ov-mic-tap');
  ctx.createMediaStreamSource(stream).connect(node);
  const close = () => { try { node.disconnect(); } catch { /* gone */ } try { stream.getTracks().forEach((t) => t.stop()); } catch { /* gone */ } try { void ctx.close(); } catch { /* closed */ } };
  return { node, rate, close };
}

/** Gradium: the words come back as they are said; the turn ends on a pause (hands-free) or when Space is let go. */
function listenGradium(language: string, onPartial: (text: string) => void): Listen {
  let cancelled = false, cancel = () => { cancelled = true; }, send = () => {}, inject = (_t: string) => {}, release = () => {};
  const done = new Promise<string>(async (resolve) => {
    let m: Awaited<ReturnType<typeof openMic>> | null = null, ws: WebSocket | null = null;
    let text = '', lastText = 0, finished = false, timer = 0, endTimer = 0;
    const end = (value: string) => {
      if (finished) return; finished = true; clearInterval(timer); clearTimeout(endTimer);
      m?.close();
      try { ws?.send(JSON.stringify({ type: 'end_of_stream' })); ws?.close(); } catch { /* closed */ }
      mic = null; resolve(value.trim());
    };
    cancel = () => { cancelled = true; end(''); };
    inject = (typed: string) => end(typed);
    send = () => { if (text) end(text); };
    release = () => { if (finished) return; try { if (ws?.readyState === 1) ws.send(JSON.stringify({ type: 'end_of_stream' })); } catch { /* closed */ } setTimeout(() => end(text), 1800); };
    if (cancelled) return end('');
    try {
      m = await openMic();
      const t = await fetchToken();
      if (cancelled) return end('');
      ws = new WebSocket(socketUrl(t.asr, t.token));
      mic = { stop: () => end('') };
      const early: ArrayBuffer[] = [];                       // what is said before the socket is ready is kept, not lost
      m.node.port.onmessage = (e) => { if (gate()) { early.push(e.data as ArrayBuffer); if (early.length > 80) early.shift(); } };
      const openedAt = Date.now(), rate = m.rate;
      ws.onopen = () => ws!.send(JSON.stringify({ type: 'setup', model_name: 'default', input_format: `pcm_${rate}`, json_config: { language, delay_in_frames: 14 } }));
      ws.onerror = () => { if (!text && Date.now() - openedAt > 20_000) { end(''); return; } set({ error: 'the microphone connection failed' }); end(text); };
      ws.onclose = () => end(text);
      ws.onmessage = (ev) => {
        const msg = JSON.parse(String(ev.data));
        if (msg.type === 'ready') { for (const b of early.splice(0)) ws!.send(JSON.stringify({ type: 'audio', audio: toB64(b) })); m!.node.port.onmessage = (e) => { if (gate() && ws?.readyState === 1) ws.send(JSON.stringify({ type: 'audio', audio: toB64(e.data as ArrayBuffer) })); }; }
        else if (msg.type === 'text' && msg.text) { text += (text ? ' ' : '') + String(msg.text).trim(); lastText = Date.now(); clearTimeout(endTimer); endTimer = 0; onPartial(text); }
        else if (msg.type === 'step' && text && Array.isArray(msg.vad)) {
          // done when the model is fairly sure nothing more comes in the next two seconds and you have been quiet for a moment
          const p = msg.vad.find((v: any) => v.horizon_s === 2)?.inactivity_prob ?? 0;
          if (!state.ptt && !state.muted && p > 0.6 && Date.now() - lastText > 900 && !endTimer) endTimer = window.setTimeout(() => end(text), 500);
          else if (p <= 0.4 && endTimer) { clearTimeout(endTimer); endTimer = 0; }
        } else if (msg.type === 'error') { if (!TIMED_OUT.test(String(msg.message ?? ''))) set({ error: String(msg.message ?? 'listening failed') }); end(text); }
      };
      timer = window.setInterval(() => { if (!state.ptt && !state.muted && text && Date.now() - lastText > 2600) end(text); }, 200);
    } catch (e: any) {
      set({ error: e?.name === 'NotAllowedError' ? 'Allow the microphone to talk with the crew' : String(e?.message ?? e) });
      end('');
    }
  });
  return { done, cancel: () => cancel(), send: () => send(), inject: (t: string) => inject(t), release: () => release() };
}

/** A WAV file of 16-bit mono PCM chunks. */
function wavOf(chunks: Int16Array[], rate: number) {
  const n = chunks.reduce((a, c) => a + c.length, 0), buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
  let o = 44; for (const c of chunks) for (let i = 0; i < c.length; i++, o += 2) v.setInt16(o, c[i], true);
  return new Blob([buf], { type: 'audio/wav' });
}
/**
 * An OpenAI-compatible speech server (Speaches, faster-whisper, OpenAI…): the microphone is recorded while you speak and the
 * recording is sent when you stop: when Space is let go, or hands-free after a short silence. The text arrives in one piece.
 */
function listenRecorded(language: string, onPartial: (text: string) => void): Listen {
  let cancelled = false, cancel = () => { cancelled = true; }, send = () => {}, inject = (_t: string) => {}, release = () => {};
  const done = new Promise<string>(async (resolve) => {
    let m: Awaited<ReturnType<typeof openMic>> | null = null, finished = false, timer = 0;
    const chunks: Int16Array[] = []; let spoke = false, lastVoice = 0, startedAt = Date.now();
    const close = () => { clearInterval(timer); m?.close(); mic = null; };
    const end = (value: string) => { if (finished) return; finished = true; close(); resolve(value.trim()); };
    const finish = async () => {
      if (finished) return;
      if (!spoke || !chunks.length) return end('');
      finished = true; close();
      onPartial('…');
      try { resolve((await transcribeAudio(wavOf(chunks, m!.rate), language)).trim()); }
      catch (e: any) { set({ error: String(e?.message ?? e) }); resolve(''); }
    };
    cancel = () => { cancelled = true; end(''); };
    inject = (typed: string) => end(typed);
    send = () => void finish();
    release = () => void finish();
    if (cancelled) return end('');
    try {
      m = await openMic();
      if (cancelled) return end('');
      mic = { stop: () => end('') };
      m.node.port.onmessage = (e) => {
        if (!gate()) return;
        const c = new Int16Array(e.data as ArrayBuffer); let sum = 0;
        for (let i = 0; i < c.length; i++) sum += (c[i] / 32768) ** 2;
        const loud = Math.sqrt(sum / Math.max(1, c.length)) > 0.02;           // a simple voice detector: loud enough to be speech
        if (loud) { spoke = true; lastVoice = Date.now(); }
        if (spoke) chunks.push(c);
        else { chunks.push(c); if (chunks.length > 6) chunks.shift(); }        // keep a little before the first word
      };
      startedAt = Date.now();
      // hands-free: a silence of a second and a half after speaking ends the turn; nobody talks for two minutes: the call ends
      timer = window.setInterval(() => {
        if (state.ptt || state.muted) return;
        if (spoke && Date.now() - lastVoice > 1500) void finish();
        else if (!spoke && Date.now() - startedAt > 120_000) end('');
        else if (chunks.length > 60 * 12.5) void finish();                       // at most a minute in one recording
      }, 150);
    } catch (e: any) {
      set({ error: e?.name === 'NotAllowedError' ? 'Allow the microphone to talk with the crew' : String(e?.message ?? e) });
      end('');
    }
  });
  return { done, cancel: () => cancel(), send: () => send(), inject: (t: string) => inject(t), release: () => release() };
}

function listenOnce(language: string, onPartial: (text: string) => void): Listen {
  return config?.listen.provider === 'gradium' ? listenGradium(language, onPartial) : listenRecorded(language, onPartial);
}

// ---------------------------------------------------------------- the conversation
let session = 0;                                            // bumped when a conversation ends: a loop belonging to an older one stops
let current: Listen | null = null;
let cancelAnswer: (() => void) | null = null;
let lastActive = 0;
let typed: string | null = null;                            // something typed while a member was talking: it is heard next

/**
 * Wait for the answer to what was just said and read it out in the speaker's voice: a member's turn ends with their answer, the
 * crew's when the room goes quiet. Resolves once everything was heard (or the turn failed, or the conversation ended).
 */
function answers(thread: string, kind: 'person' | 'team', gen: number, first: string | null): Promise<void> {
  return new Promise((resolve) => {
    let idle = false;
    const offs: Array<() => void> = [];
    const finish = () => { offs.forEach((f) => f()); if (cancelAnswer === finish) cancelAnswer = null; resolve(); };
    cancelAnswer = finish;
    type Live = { u: Utterance; buf: string; said: string; closed: boolean; who: string };
    const lives = new Map<string, Live>();
    const liveFor = (role: string): Live | null => {
      const who = memberOf(role); if (!who) return null;
      let l = lives.get(role);
      if (!l) { l = { u: utterance(who), buf: '', said: '', closed: false, who: who.name }; lives.set(role, l); l.u.done.catch((e) => set({ error: String(e?.message ?? e) })); set({ phase: 'speaking' }); }
      return l;
    };
    const say = (l: Live, sentences: string[]) => { for (const x of sentences) { for (const piece of spokenText(x)) { if (l.said.length > 1500) break; l.u.push(piece); l.said += (l.said ? ' ' : '') + piece; } } set({ saying: { who: l.who, text: l.said } }); };
    if (kind === 'person' && first) liveFor(first);
    offs.push(on('thread-ev', (m: any) => {
      if (gen !== session || m.thread !== thread || !m.role) return;
      const ev = m.ev;
      if (ev.type === 'delta') {
        const l = liveFor(m.role); if (!l || l.closed) return;
        l.buf += ev.text;
        const r = sentencesOf(l.buf); l.buf = r.rest; l.closed = r.closed; say(l, r.done);
      } else if (ev.type === 'tool') {
        const l = lives.get(m.role);
        if (l) { if (!l.closed) { const r = sentencesOf(l.buf, true); say(l, r.done); } l.buf = ''; l.closed = false; }
      } else if (ev.type === 'turn.done') {
        const l = liveFor(m.role);
        if (l) {
          if (!l.said && !l.buf) l.buf = ev.text ?? '';                    // a brain that did not stream: the whole answer now
          const r = sentencesOf(l.buf, true); l.buf = ''; say(l, r.done);
          const head = sentencesOf(ev.text ?? '', true).done, plain = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
          if (head.length && !plain(l.said).includes(plain(head.join(' ')).slice(0, 40))) say(l, head);
          l.u.end(); lives.delete(m.role);
        }
        if (kind === 'person') idle = true;
      } else if (ev.type === 'turn.error') { if (!ev.stopped) set({ error: ev.message ?? 'the crew member hit a problem' }); for (const l of lives.values()) l.u.end(); idle = true; }
    }));
    offs.push(on('party-idle', (m: any) => { if (gen === session && m.thread === thread) idle = true; }));
    const poll = window.setInterval(() => { if (gen !== session || (idle && !isSpeaking())) { clearInterval(poll); finish(); } }, 200);
    offs.push(() => clearInterval(poll));
    const cap = window.setTimeout(finish, 15 * 60_000);
    offs.push(() => clearTimeout(cap));
  });
}

/** The crew is asked to move. The same four in both modes; each map acts them out its own way. */
function enact(action: { type: string; who: string[] }) {
  const ids = action.who ?? [], office = getState().vorld?.mode === 'office';
  if (action.type === 'summon') emit('summon', { ids });
  else if (action.type === 'gather') emit('gather', { ids });
  else if (action.type === 'dismiss') emit('dismiss', { ids });
  else if (action.type === 'lounge') {
    // an office has a sofa to sit on; a village meets in the plaza
    for (const id of ids) emit('command', { role: id, commands: office ? [{ do: '_sit', ms: 45000 }, { do: '_stand' }] : [{ do: 'walk_to', to: { kind: 'plaza' } }, { do: 'emote', kind: 'wave' }] });
  }
}

async function loop(pinned: string | null, gen: number) {
  const wid = getState().vorldId!, language = getState().vorld?.vorld?.language ?? 'en';
  let pin = pinned;
  while (gen === session) {
    set({ phase: 'listening', heard: '', saying: null });
    muted = false;
    const l = listenOnce(language, (t) => gen === session && set({ heard: t }));
    current = l;
    if (typed) { const t0 = typed; typed = null; l.inject(t0); }
    const heard = await l.done;
    if (gen !== session) return;
    if (!heard) {
      if (state.error) return stop();
      if (state.ptt) { if (Date.now() - lastActive > 90_000) return stop(); continue; }
      if (state.muted) { await new Promise((r) => setTimeout(r, 1000)); continue; }
      return stop();
    }
    lastActive = Date.now();
    set({ phase: 'thinking', heard, error: '' });
    muted = true;
    try {
      const r = await api(`/vorlds/${wid}/voice/say`, { body: { text: heard, ...(pin ? { pinned: pin } : viaTalkButton ? { near: state.near } : {}) } });
      pin = null;
      if (gen !== session) return;
      if (state.holding) continue;
      if (r.mode === 'action') {
        enact(r.action);
        const crew: any[] = getState().vorld?.crew ?? [];
        const by = crew.find((c: any) => c.id === (r.by ?? r.action?.who?.[0])) ?? crew.find((c: any) => c.role === 'companion');
        if (r.ack && by) { set({ phase: 'speaking', saying: { who: by.name, text: r.ack } }); await speak(r.ack, by); }
      } else if (r.mode === 'person') {
        set({ target: r.who[0] });
        setState((s) => ({ threadsVersion: s.threadsVersion + 1 }));
        if (r.newChat) emit('focus-thread', { thread: r.thread });
        await answers(r.thread, 'person', gen, r.who[0]);
        if (r.end) set({ target: null });
      } else {
        set({ target: null });
        await answers(r.thread, 'team', gen, r.who[0]);
      }
    } catch (e: any) { set({ error: e.message }); toast({ kind: 'error', title: e.message }); return stop(); }
  }
}

/** Why talking is not possible right now, or null. */
function notReady(): string | null {
  if (!config) return 'Voice is not available: the server did not answer';
  if (!config.listen.ready) return config.listen.missing ? `To talk out loud, ${config.listen.missing} (Settings > Voice and web)` : 'To talk out loud, pick who hears you in Settings > Voice and web';
  return null;
}
/** Talk out loud: say anything, the server works out whether it is for the crew or one member. */
export function startAllHands() { viaTalkButton = true; begin(null); }
/** Push to talk: hold Space to speak (it starts the call if there is none), let go and it is sent; Space while a member talks interrupts them. */
export function pttDown() {
  if (state.holding) return;
  const fresh = state.mode === 'off';
  if (fresh) { viaTalkButton = true; if (!begin(null, true)) return; }
  lastActive = Date.now();
  set({ holding: true, ptt: true, muted: false });
  if (!fresh && (state.phase === 'speaking' || state.phase === 'thinking')) { stopSpeaking(); cancelAnswer?.(); }
}
export function pttUp() {
  if (!state.holding) return;
  lastActive = Date.now();
  set({ holding: false, muted: true });
  current?.release();
}
/** The same, with the call placed to one member: what you say first is for them (until you turn to someone else). */
export function startCall(role: string) { viaTalkButton = false; begin(role); }
function begin(pinned: string | null, ptt = false): boolean {
  stop();
  const why = notReady();
  if (why) { toast({ kind: 'error', title: why }); play('ui.error'); return false; }
  player();
  const gen = ++session;
  typed = null;
  lastActive = Date.now();
  set({ mode: 'on', target: pinned, phase: 'starting', heard: '', saying: null, error: '', muted: false, ptt, holding: false });
  void loop(pinned, gen);
  return true;
}
/** Hang up: stop listening and stop talking. */
export function stop() {
  const wasOn = state.mode !== 'off', wid = getState().vorldId;
  session++;
  current?.cancel(); current = null; mic?.stop(); mic = null; stopSpeaking(); muted = false;
  typed = null;
  set({ mode: 'off', phase: 'idle', target: null, heard: '', saying: null, muted: false, ptt: false, holding: false });
  if (wasOn) play('voice.end');
  if (wasOn && wid) void api(`/vorlds/${wid}/voice/end`, { body: {} }).catch(() => {});
}
/** Mute or unmute the microphone (to keep the noise around you out): typing still works. */
export function toggleMute() { state.ptt ? set({ ptt: false, muted: false }) : set({ muted: !state.muted }); }
/** Send what has been heard so far, without waiting for the end of the sentence. */
export function sendNow() { current?.send(); }

/**
 * The first day of a vorld drafted from a link: the companion welcomes the founder and each member walks over and says who they are,
 * out loud when the crew has voices (Settings > Voice and web), else as captions. Each introduction is also written into the all-hands
 * chat, once. Talking (or stop()) ends it.
 */
export async function introduce(wid: string) {
  const v = getState().vorld, crew: any[] = v?.crew ?? [];
  if (!v || getState().vorldId !== wid || state.mode !== 'off') return;
  const members = crew.filter((m) => m.role === 'agent' && String(m.intro ?? '').trim());
  if (!members.length) return;
  if (!config) await loadVoiceConfig().catch(() => {});
  const gen = ++session, voiced = !!config?.speak.ready;
  if (voiced) player();
  const lines: Array<{ who: any; text: string }> = [];
  const host = crew.find((c) => c.role === 'companion');
  if (host && (v.vorld?.language ?? 'en') === 'en') lines.push({ who: host, text: `Welcome to ${v.vorld.name}! I am ${host.name}. Let me introduce your crew.` });
  for (const m of members) lines.push({ who: m, text: String(m.intro) });
  const ids = members.map((m) => m.id);
  emit('summon', { ids });
  try {
    for (const l of lines) {
      if (gen !== session) return;
      set({ phase: 'speaking', saying: { who: l.who.name, text: spokenText(l.text).join(' ') } });
      if (l.who.role === 'agent') void api(`/vorlds/${wid}/allhands/intro`, { body: { role: l.who.id } }).catch(() => {});
      const t0 = Date.now();
      await speak(l.text, l.who);
      const rest = voiced ? 300 : 1800 + 45 * l.text.length - (Date.now() - t0);     // captions only: time to read them
      if (rest > 0) await new Promise((r) => setTimeout(r, rest));
    }
  } finally {
    if (gen === session) set({ phase: 'idle', saying: null });
    setTimeout(() => emit('dismiss', { ids }), 2500);
  }
}
