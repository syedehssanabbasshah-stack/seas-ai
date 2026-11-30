/* ══════════════════════════════════════════════
   cloud.js — the SEAS worker bridge
   Talks to _worker.js: streaming brain, cloud
   voice, speech-to-text, news, search, pages,
   images and YouTube. Degrades quietly: when the
   worker is not reachable every call reports it
   and the app falls back to its local layers.
   ══════════════════════════════════════════════ */

import { idToken } from './auth.js';

const FALLBACK = 'https://seas-ai-agent.pages.dev';

/** The signed-in Google ID token rides along when login is enforced. */
const authHeaders = () => {
  const token = idToken();
  return token ? { 'x-google-token': token } : {};
};

export const cloud = {
  base: '',
  ready: false,
  status: null,
  info: '',

  /** Try same origin first, then the published site. */
  async detect() {
    const bases = [''];
    try {
      const cfg = await (await fetch('cloud.json', { cache: 'no-store' })).json();
      const url = String(cfg?.url || '').replace(/\/+$/, '');
      if (url && !location.origin.startsWith(url)) bases.push(url);
    } catch {
      /* no cloud.json (web build) */
    }
    // Only a bundled desktop page (no http(s) origin of its own) asks the published site.
    // A local http preview stays quiet instead of tripping CORS on the live worker.
    if (!/^https?:$/.test(location.protocol) && !bases.includes(FALLBACK)) bases.push(FALLBACK);

    for (const base of bases) {
      try {
        const res = await fetch(`${base}/api/status`, { cache: 'no-store', signal: AbortSignal.timeout(6000) });
        if (!res.ok) continue;
        const data = await res.json();
        if (!data || typeof data !== 'object') continue;
        this.base = base;
        this.status = data;
        this.ready = Boolean(data.ai || data.gemini || data.llm);
        this.info = [
          data.ai ? 'brain' : '',
          data.gemini ? 'gemini voice' : '',
          data.tts ? 'voice' : '',
          data.stt ? 'ears' : '',
        ].filter(Boolean).join(' · ') || 'worker online, no brains bound';
        return data;
      } catch {
        /* try the next origin */
      }
    }
    this.ready = false;
    this.info = '';
    return null;
  },

  async post(path, body, { timeout = 45000 } = {}) {
    const res = await fetch(`${this.base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify(body || {}),
      signal: AbortSignal.timeout(timeout),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) throw new Error(data.error || `worker ${res.status}`);
    return data;
  },

  /** Streaming brain: NDJSON lines of {d} deltas, then {done}. */
  async brain(messages, { onDelta, mode = 'fast', tools = [] } = {}) {
    const res = await fetch(`${this.base}/api/brain`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ messages, tools, mode, stream: true }),
      signal: AbortSignal.timeout(90000),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `worker ${res.status}`);
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let text = '';
    let final = null;

    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let cut;
      while ((cut = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, cut).trim();
        buffer = buffer.slice(cut + 1);
        if (!line) continue;
        let obj;
        try {
          obj = JSON.parse(line);
        } catch {
          continue;
        }
        if (obj.error) throw new Error(obj.error);
        if (obj.d) {
          text += obj.d;
          onDelta?.(obj.d);
        }
        if (obj.done) final = obj;
      }
    }
    if (buffer.trim()) {
      try {
        const obj = JSON.parse(buffer);
        if (obj.d) {
          text += obj.d;
          onDelta?.(obj.d);
        }
        if (obj.done) final = obj;
      } catch {
        /* trailing partial line */
      }
    }
    if (!text && final?.message?.content) text = final.message.content;
    return { text: String(text || '').trim(), raw: final };
  },

  async tts(text, male) {
    const data = await this.post('/api/tool/tts', { text: String(text).slice(0, 1200), male: Boolean(male) }, { timeout: 60000 });
    if (!data.audio) throw new Error('no audio');
    return { audio: data.audio, mime: data.mime || 'audio/L16;codec=pcm;rate=24000' };
  },

  async stt(base64Wav, mime = 'audio/wav', hint = '') {
    const data = await this.post('/api/tool/stt', { audio: base64Wav, mime, hint }, { timeout: 60000 });
    return String(data.text || '').trim();
  },

  async news() {
    const res = await fetch(`${this.base}/api/tool/news`, { cache: 'no-store', headers: authHeaders(), signal: AbortSignal.timeout(12000) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) throw new Error(data.error || 'news unavailable');
    return Array.isArray(data.items) ? data.items : [];
  },

  async search(query) {
    const data = await this.post('/api/tool/search', { query });
    return data.result ?? data;
  },

  async readPage(url) {
    const data = await this.post('/api/tool/read_page', { url });
    return String(data.result || '');
  },

  async image(prompt) {
    const data = await this.post('/api/tool/image', { prompt }, { timeout: 90000 });
    if (!data.image) throw new Error(data.error || 'no image');
    return { data: data.image, mime: data.mime || 'image/png' };
  },

  async youtube(query) {
    const data = await this.post('/api/tool/youtube', { query });
    if (!data.id) throw new Error(data.error || 'no video');
    return data;
  },
};

/** base64 PCM → a playable WAV blob */
export function pcmToWav(base64, sampleRate = 24000, channels = 1) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const write = (offset, text) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  write(0, 'RIFF');
  view.setUint32(4, 36 + bytes.length, true);
  write(8, 'WAVE');
  write(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  write(36, 'data');
  view.setUint32(40, bytes.length, true);
  return new Blob([header, bytes], { type: 'audio/wav' });
}
