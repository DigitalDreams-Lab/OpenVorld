// The microphone tap (an AudioWorklet): it turns what the microphone hears into 16-bit PCM chunks of about 80 ms and posts them to
// the page (voice.ts). A file of its own, so the page's content policy can allow it ('self') without allowing scripts from blobs.
class MicTap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = []; this.n = 0; this.want = Math.round(sampleRate * 0.08); }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    this.buf.push(new Float32Array(ch)); this.n += ch.length;
    if (this.n >= this.want) {
      const out = new Int16Array(this.n); let o = 0;
      for (const b of this.buf) for (let i = 0; i < b.length; i++) out[o++] = Math.max(-32768, Math.min(32767, Math.round(b[i] * 32767)));
      this.port.postMessage(out.buffer, [out.buffer]); this.buf = []; this.n = 0;
    }
    return true;
  }
}
registerProcessor('ov-mic-tap', MicTap);
