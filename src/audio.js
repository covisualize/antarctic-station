/**
 * Synthesised blizzard soundscape + narration.
 * Narration uses ElevenLabs if localStorage has `elevenKey` (optional `elevenVoice`),
 * otherwise falls back to the browser's speech synthesis.
 */
export function createAudio() {
  let ac, on = false, paused = false, nodes = {};

  function noiseBuffer(kind) {
    const len = ac.sampleRate * 5, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    let b = 0, l = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'brown') { l = (l + 0.02 * w) / 1.02; d[i] = l * 3.5; }
      else if (kind === 'pink') { b = 0.97 * b + 0.03 * w; d[i] = b * 4 + w * 0.15; }
      else d[i] = w;
    }
    // cross-fade loop seam
    const f = 2000; for (let i = 0; i < f; i++) { const k = i / f; d[len - f + i] = d[len - f + i] * (1 - k) + d[i] * k; }
    return buf;
  }
  const loop = (kind, offset = 0) => { const s = ac.createBufferSource(); s.buffer = noiseBuffer(kind); s.loop = true; s.start(0, offset); return s; };

  function init() {
    if (ac) return;
    ac = new (window.AudioContext || window.webkitAudioContext)();
    const out = ac.createGain(); out.gain.value = 0.9; out.connect(ac.destination);
    const silent = () => { const g = ac.createGain(); g.gain.value = 0; return g; };
    const chain = (src, filt, gain = silent()) => { src.connect(filt); filt.connect(gain); gain.connect(out); return gain; };
    const f = (type, freq, q = 0.7) => { const n = ac.createBiquadFilter(); n.type = type; n.frequency.value = freq; n.Q.value = q; return n; };
    nodes.rumbleF = f('lowpass', 160); nodes.rumble = chain(loop('brown'), nodes.rumbleF);
    nodes.howlF = f('bandpass', 500, 2.2); nodes.howl = chain(loop('pink', 1.1), nodes.howlF);
    nodes.hissF = f('highpass', 3200); nodes.hiss = chain(loop('white', 2.3), nodes.hissF);
    nodes.flapF = f('bandpass', 1400, 1.5); nodes.flap = silent();
    const flapAM = ac.createGain(); flapAM.gain.value = 0; const lfo = ac.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 17;
    const lfoG = ac.createGain(); lfoG.gain.value = 0.5; lfo.connect(lfoG); lfoG.connect(flapAM.gain); lfo.start();
    const fs = loop('white', 3.1); fs.connect(nodes.flapF); nodes.flapF.connect(flapAM); flapAM.connect(nodes.flap); nodes.flap.connect(out);
    // engine idle: detuned saws -> lowpass, with amplitude "chug"
    nodes.engine = ac.createGain(); nodes.engine.gain.value = 0;
    const eF = f('lowpass', 220, 1); const chug = ac.createGain(); chug.gain.value = 0.6;
    const chugLfo = ac.createOscillator(); chugLfo.frequency.value = 11; const chugD = ac.createGain(); chugD.gain.value = 0.4; chugLfo.connect(chugD); chugD.connect(chug.gain); chugLfo.start();
    for (const fr of [36, 54.3, 72.1]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr; o.connect(eF); o.start(); }
    eF.connect(chug); chug.connect(nodes.engine); nodes.engine.connect(out);
    ac.suspend();
  }

  function creak() {
    if (!ac || !on || paused) return;
    const o = ac.createOscillator(), g = ac.createGain(), fl = ac.createBiquadFilter(), t = ac.currentTime, f0 = 80 + Math.random() * 140;
    o.type = 'sawtooth'; fl.type = 'bandpass'; fl.frequency.value = 500 + Math.random() * 800; fl.Q.value = 9;
    o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * (0.6 + Math.random() * 0.8), t + 1.4);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.045, t + 0.4); g.gain.linearRampToValueAtTime(0, t + 1.4);
    o.connect(fl); fl.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 1.5);
  }
  setInterval(() => Math.random() < 0.45 && creak(), 4500);

  let voice;
  async function speak(text) {
    if (!on || paused) return;
    const key = localStorage.getItem('elevenKey');
    if (key) {
      try {
        const id = localStorage.getItem('elevenVoice') || '21m00Tcm4TlvDq8ikWAM';
        const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${id}`, {
          method: 'POST', headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
          body: JSON.stringify({ text, model_id: 'eleven_multilingual_v2' }),
        });
        if (r.ok) { voice?.pause(); voice = new Audio(URL.createObjectURL(await r.blob())); voice.volume = 0.9; voice.play(); return; }
      } catch { /* fall through to browser TTS */ }
    }
    if ('speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(text); u.rate = 0.9; u.pitch = 0.85; u.volume = 0.8;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    }
  }

  return {
    init,
    get on() { return on; },
    setOn(v) { init(); on = v; v && !paused ? ac.resume() : ac.suspend(); if (!v) { speechSynthesis?.cancel(); voice?.pause(); } },
    setPaused(p) { paused = p; if (ac && on) p ? ac.suspend() : ac.resume(); if (p) { speechSynthesis?.cancel(); voice?.pause(); } else voice?.play?.(); },
    speak,
    /** @param {number} gust 0..1.5, @param {number} dist distance to tractor (m), @param {number} speed player speed */
    update(gust, dist) {
      if (!ac || !on) return;
      const t = ac.currentTime, s = (n, v, k = 0.25) => n.gain.setTargetAtTime(v, t, k);
      s(nodes.rumble, 0.35 + gust * 0.5, 0.3);
      s(nodes.howl, 0.05 + gust * 0.28, 0.2); nodes.howlF.frequency.setTargetAtTime(320 + gust * 900, t, 0.2);
      s(nodes.hiss, 0.01 + gust * 0.05); s(nodes.flap, 0.02 + gust * 0.05);
      s(nodes.engine, 0.28 * Math.max(0, 1 - dist / 40) ** 1.5, 0.3);
    },
  };
}

