// Sound: synthesized Web Audio by default; ASSET_FILES hook lets verified ogg files replace one-shots/loops.
import { TILE_M } from './config.js';

// name -> url. Empty until the user verifies Pixabay picks (see docs/sound-candidates.md).
export const ASSET_FILES = {};

export const engineFreq = (speed) => 40 + 14 * Math.max(0, speed);

// Enemy fire mix from listener-relative offset. Yaw = compass bearing (heading = (sin, -cos)).
export function spatialMix(dx, dz, listenerYaw) {
  const dist = Math.hypot(dx, dz);
  const rel = Math.atan2(dx, -dz) - listenerYaw;
  return { pan: Math.sin(rel), gain: 1 / (1 + dist / (10 * TILE_M)) };
}

// Sound cues from two consecutive snapshots (no event stream reaches clients). listenerYaw = camera bearing.
export function cuesFor(prev, cur, listenerYaw = 0) {
  if (!prev || !cur) return [];
  const out = [], a = prev.you, b = cur.you;
  if (b.reload > a.reload + 0.01) out.push({ name: 'fire' });
  else if (a.reload > 0 && b.reload === 0 && b.alive) out.push({ name: 'reload', gain: 0.6 });
  if (a.alive && !b.alive) out.push({ name: a.hp > 1 ? 'hitCrit' : 'hitNon' }, { name: 'kill' });
  else if (a.alive && b.alive && b.hp < a.hp) out.push({ name: 'hitNon' });
  if (!a.alive && b.alive) out.push({ name: 'respawn' });
  if ((cur.scouts || []).length > (prev.scouts || []).length) out.push({ name: 'radar' });
  const mine = b.team;
  if (cur.score && prev.score && cur.score[mine] > prev.score[mine]) out.push({ name: 'kill', gain: 0.7 });
  for (const m of cur.marks || []) {
    if ((prev.marks || []).some((p) => p.t === m.t && p.x === m.x && p.z === m.z)) continue;
    out.push({ name: 'fire', ...spatialMix(m.x - b.x, m.z - b.z, listenerYaw) });
  }
  return out;
}

export function createSound(env = {}) {
  const Ctor = 'AudioContext' in env ? env.AudioContext : (globalThis.AudioContext || globalThis.webkitAudioContext);
  const files = env.files || ASSET_FILES;
  const doFetch = env.fetch || globalThis.fetch;
  let ctx = null, master = null, noiseBuf = null;
  let volume = 1, muted = false, speed = 0, musicOn = false, engineOn = false;
  let engine = null, music = null;
  const buffers = {};
  const masterLevel = () => (muted ? 0 : volume);
  const resume = () => { try { if (ctx.resume) Promise.resolve(ctx.resume()).catch(() => {}); } catch { /* ignore */ } };

  const tone = (out, t, { type = 'sine', f0, f1 = f0, dur, vol = 0.5, at = 0 }) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t + at);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + at + dur);
    g.gain.setValueAtTime(vol, t + at);
    g.gain.exponentialRampToValueAtTime(0.001, t + at + dur);
    o.connect(g); g.connect(out);
    o.start(t + at); o.stop(t + at + dur + 0.02);
  };
  const noise = (out, t, { dur, vol = 0.5, cutoff = 2000, at = 0 }) => {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; f.type = 'lowpass';
    f.frequency.setValueAtTime(cutoff, t + at);
    g.gain.setValueAtTime(vol, t + at);
    g.gain.exponentialRampToValueAtTime(0.001, t + at + dur);
    s.connect(f); f.connect(g); g.connect(out);
    s.start(t + at); s.stop(t + at + dur + 0.02);
  };

  const SYNTH = {
    fire: (o, t) => { noise(o, t, { dur: 0.35, vol: 0.9, cutoff: 1200 }); tone(o, t, { type: 'sine', f0: 140, f1: 40, dur: 0.3, vol: 0.9 }); },
    hitCrit: (o, t) => { noise(o, t, { dur: 0.5, vol: 0.9, cutoff: 3500 }); tone(o, t, { type: 'square', f0: 220, f1: 50, dur: 0.4, vol: 0.5 }); tone(o, t, { type: 'sine', f0: 90, f1: 30, dur: 0.6, vol: 0.8 }); },
    hitNon: (o, t) => { noise(o, t, { dur: 0.15, vol: 0.6, cutoff: 2500 }); tone(o, t, { type: 'triangle', f0: 600, f1: 300, dur: 0.12, vol: 0.4 }); },
    kill: (o, t) => { noise(o, t, { dur: 0.9, vol: 1, cutoff: 900 }); tone(o, t, { type: 'sine', f0: 100, f1: 25, dur: 0.9, vol: 1 }); },
    radar: (o, t) => { tone(o, t, { f0: 1500, f1: 1400, dur: 0.18, vol: 0.3 }); },
    reload: (o, t) => { tone(o, t, { type: 'square', f0: 300, f1: 150, dur: 0.05, vol: 0.3 }); tone(o, t, { type: 'square', f0: 500, f1: 250, dur: 0.07, vol: 0.3, at: 0.18 }); },
    respawn: (o, t) => { [400, 500, 600, 800].forEach((f, i) => tone(o, t, { f0: f, dur: 0.14, vol: 0.3, at: i * 0.09 })); },
  };

  const playBuffer = (buf, out, { loop = false, rate = 1 } = {}) => {
    const s = ctx.createBufferSource();
    s.buffer = buf; s.loop = loop; s.playbackRate.value = rate;
    s.connect(out); s.start(ctx.currentTime);
    return s;
  };

  const loadFiles = () => {
    if (!doFetch) return;
    for (const [name, url] of Object.entries(files)) {
      Promise.resolve().then(() => doFetch(url))
        .then((r) => { if (!r || r.ok === false) throw new Error('missing'); return r.arrayBuffer(); })
        .then((ab) => ctx.decodeAudioData(ab))
        .then((buf) => { buffers[name] = buf; if (name === 'engine' && engineOn) startEngine(); if (name === 'music' && musicOn) startMusic(); })
        .catch(() => {}); // keep synth
    }
  };

  const stopNode = (n) => { try { n.stop(); } catch { /* already stopped */ } };

  const level = (sp) => 0.04 + 0.2 * Math.min(1, Math.max(0, sp) / 6);
  const glide = (param, v) => { if (param.setTargetAtTime) param.setTargetAtTime(v, ctx.currentTime, 0.08); else param.value = v; }; // ramp, no zipper clicks

  // engine loop exists only while engine(true) was asked (in a game); level and pitch follow speed
  function startEngine() {
    if (!ctx || !engineOn) return;
    if (engine) { engine.stop(); engine = null; }
    const g = ctx.createGain(); g.gain.value = level(speed); g.connect(master);
    if (buffers.engine) {
      const s = playBuffer(buffers.engine, g, { loop: true, rate: engineFreq(speed) / engineFreq(0) });
      engine = { set: (sp) => { glide(s.playbackRate, engineFreq(sp) / engineFreq(0)); glide(g.gain, level(sp)); }, stop: () => { stopNode(s); g.disconnect(); } };
      return;
    }
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.value = engineFreq(speed);
    f.type = 'lowpass'; f.frequency.value = 400;
    o.connect(f); f.connect(g); o.start(ctx.currentTime);
    engine = { set: (sp) => { glide(o.frequency, engineFreq(sp)); glide(g.gain, level(sp)); }, stop: () => { stopNode(o); g.disconnect(); } };
  }

  function startMusic() {
    if (!ctx || music) return;
    const g = ctx.createGain(); g.gain.value = 0.08; g.connect(master);
    if (buffers.music) {
      const s = playBuffer(buffers.music, g, { loop: true });
      music = { stop: () => stopNode(s) };
      return;
    }
    const oscs = [55, 82.5, 110.5].map((fr) => { // slow detuned drone chord
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = fr; o.connect(g); o.start(ctx.currentTime); return o;
    });
    music = { stop: () => oscs.forEach(stopNode) };
  }

  return {
    // Call from every user gesture: creates the context once, and re-resumes it each time (iOS suspends/interrupts it).
    unlock() {
      if (ctx) { resume(); return; }
      if (!Ctor) return;
      try {
        ctx = new Ctor();
        resume();
        master = ctx.createGain(); master.gain.value = masterLevel(); master.connect(ctx.destination);
        const n = Math.floor((ctx.sampleRate || 22050) * 1);
        noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate || 22050);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
        loadFiles();
        startEngine();
        if (musicOn) startMusic();
      } catch { // game must never block on audio
        try { if (ctx && ctx.close) ctx.close(); } catch { /* ignore */ }
        ctx = null; engine = null; music = null;
      }
    },
    // One-shots only (fire hitCrit hitNon kill radar reload respawn); other names, incl. engine/music, are ignored. Loops: engine(), music().
    play(name, opts = {}) {
      if (!ctx) return;
      try {
        let out = master;
        if (ctx.createStereoPanner) {
          const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, opts.pan || 0));
          p.connect(master); out = p;
        }
        const g = ctx.createGain(); g.gain.value = opts.gain == null ? 1 : Math.max(0, opts.gain);
        g.connect(out);
        if (!SYNTH[name]) return;
        if (buffers[name]) playBuffer(buffers[name], g);
        else SYNTH[name](g, ctx.currentTime);
      } catch { /* ignore */ }
    },
    setVolume(v) {
      volume = Math.max(0, Math.min(1, v));
      if (master) master.gain.value = masterLevel();
    },
    // mute silences everything (one-shots, engine, music) without losing the volume
    mute(on) {
      muted = !!on;
      if (master) master.gain.value = masterLevel();
    },
    get muted() { return muted; },
    // engine loop on only while in a game
    engine(on) {
      engineOn = !!on;
      if (!ctx) return;
      if (engineOn) startEngine();
      else if (engine) { engine.stop(); engine = null; }
    },
    setEngine(sp) {
      speed = Math.max(0, sp);
      if (engine) engine.set(speed);
    },
    music(on) {
      musicOn = !!on;
      if (!ctx) return;
      if (on) startMusic();
      else if (music) { music.stop(); music = null; }
    },
  };
}
