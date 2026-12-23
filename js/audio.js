// AudioEngine – wählt immer die beste verfügbare Stufe.
//  Stufe 1: vorab gerenderte/Muttersprachler-Clips (audio/<id>.mp3 oder item.audio_url mit .mp3-Ziel im Manifest)
//  Stufe 2: Neural-URL (item.audio_url, config.NEURAL_TTS_URL) + Forvo-Link als "Original-Check"
//  Stufe 3: Browser speechSynthesis (nl-NL), klar als TTS-Fallback markiert
let cfg = {};
let manifest = null;          // { "<id>": "audio/<id>.mp3" | "https://..." }
let manifestTried = false;
const probe = new Map();      // url -> Promise<boolean>
let current = null;           // laufendes HTMLAudioElement
let currentUrl = null;
const listeners = new Set();

export const AudioEngine = {
  setConfig(c) { cfg = c || {}; },
  onTier(fn) { listeners.add(fn); return () => listeners.delete(fn); },

  async loadManifest() {
    if (manifestTried) return manifest;
    manifestTried = true;
    try {
      const r = await fetch('audio/manifest.json', { cache: 'no-cache' });
      if (r.ok) manifest = await r.json();
    } catch { /* offline/kein Manifest – dann wird pro Clip geprüft */ }
    return manifest;
  },

  async exists(url) {
    if (!probe.has(url)) {
      probe.set(url, fetch(url, { method: 'HEAD' }).then(r => r.ok).catch(() => false));
    }
    return probe.get(url);
  },

  /** Ermittelt die beste Stufe: {tier:1|2|3, url?} */
  async resolve(item, slow = false) {
    await this.loadManifest();
    const id = item.id;
    if (id) {
      if (slow && manifest && manifest[id + '~slow']) return { tier: 1, url: manifest[id + '~slow'], native: true };
      if (manifest && manifest[id]) return { tier: 1, url: manifest[id] };
      if (!manifest && await this.exists(`audio/${id}.mp3`)) return { tier: 1, url: `audio/${id}.mp3` };
    }
    if (item.audio_url) {
      const local = !/^https?:/i.test(item.audio_url);
      return { tier: local ? 1 : 2, url: item.audio_url };
    }
    if (cfg.NEURAL_TTS_URL && item.text) {
      return { tier: 2, url: cfg.NEURAL_TTS_URL.replace('{text}', encodeURIComponent(item.text)) };
    }
    return { tier: 3 };
  },

  stop() {
    if (current) { current.pause(); current = null; }
    if (currentUrl) { URL.revokeObjectURL(currentUrl); currentUrl = null; }
    if ('speechSynthesis' in window) speechSynthesis.cancel();
  },

  /** item: {id?, text, audio_url?}. rate: 1 normal, 0.7 langsam. Liefert die genutzte Stufe. */
  async play(item, { slow = false } = {}) {
    this.stop();
    const r = await this.resolve(item, slow);
    const rate = slow && !r.native ? 0.7 : 1;   // echter Langsam-Clip hat schon das richtige Tempo
    if (r.tier < 3) {
      try {
        // Als Blob laden → Service Worker cached die komplette Datei (kein Range-Problem).
        const resp = await fetch(r.url);
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        const blob = await resp.blob();
        currentUrl = URL.createObjectURL(blob);
        const a = new Audio(currentUrl);
        a.preservesPitch = true; a.playbackRate = rate;
        current = a;
        await a.play();
        this.emit(r.tier);
        return r.tier;
      } catch (e) {
        console.warn('Audio-Clip fehlgeschlagen, falle zurück', e);
      }
    }
    const ok = this.speak(item.text, slow ? 0.7 : 1);
    this.emit(ok ? 3 : 0);
    return ok ? 3 : 0;
  },

  speak(text, rate = 1) {
    if (!('speechSynthesis' in window) || !text) return false;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'nl-NL'; u.rate = Math.min(1.2, rate * 0.95);
    const v = speechSynthesis.getVoices().find(x => /^nl[-_]/i.test(x.lang));
    if (v) u.voice = v;
    speechSynthesis.speak(u);
    return true;
  },

  emit(t) { listeners.forEach(f => f(t)); },
  forvoUrl(word) {
    return 'https://forvo.com/search/' + encodeURIComponent(String(word).replace(/^(de|het|een)\s+/i, '')) + '/nl/';
  },
  tierLabel(t) {
    return t === 1 ? 'Clip' : t === 2 ? 'Neural-URL' : t === 3 ? 'TTS-Fallback' : 'kein Audio';
  },
};
if ('speechSynthesis' in window) speechSynthesis.getVoices();
