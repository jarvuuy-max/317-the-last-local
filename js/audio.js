// ============================================================================
// 3:17 — The Last Local · audio.js
// 100% procedural WebAudio. No samples, no external files.
//
// Design notes (film-sound approach):
//  - Everything sits in one space: a generated-impulse convolver (empty
//    station hall) + a feedback echo (platform roof slap) are send buses.
//    Dry sounds stay close and intimate; distant things get verb/echo.
//  - Ambience is layered, never static: wind (two band-passed noise beds
//    with slow, non-syncing LFOs), a 48/72 Hz drone you feel more than
//    hear, monsoon rain patter, randomised water drips into the echo,
//    and very rare distant crows / a far dog.
//  - Danger is physiological: a two-thump heartbeat that accelerates
//    55 -> 130 bpm under a detuned string cluster that fades in.
//  - The Signalman is heard before he is seen: a heavy boot, then the
//    lamp-chain jingle a fraction later (tiny inharmonic partials).
//  - Gains are conservative everywhere; master -> compressor -> out.
// ============================================================================

const clamp01 = (v) => Math.min(1, Math.max(0, Number(v) || 0));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.master = null;      // master gain -> compressor -> destination
    this.comp = null;
    this.verbIn = null;      // send: station-hall convolver
    this.echoIn = null;      // send: platform-roof echo
    this.onCaption = null;   // callback(text) for subtitles

    this._volume = 0.9;
    this._muted = false;

    this._noiseBuf = null;   // white noise, 3 s loop
    this._pinkBuf = null;    // pink-ish noise (wind / rain body)
    this._brownBuf = null;   // brown noise (rumble)

    this._layers = new Map();      // name -> {sources, nodes, gain, ...}
    this._timers = new Set();      // setTimeout ids
    this._intervals = new Set();   // setInterval ids
    this._live = new Set();        // one-shot sources (for stopAll)

    this._ambienceOn = false;
    this._danger = 0;
    this._powerOn = false;
    this._sanity = 0;
    this._trainIdleOn = false;

    this._nextBeat = 0;
    this._beatTimer = null;
    this._footSide = 1;            // alternate L/R pan for footsteps
    this._lastWhisper = -Infinity;
    this._lastHover = -Infinity;

    // Ghost presence (v2.0): proximity + looking-at-him drive breathing,
    // a whisper bed, ambience ducking and the heartbeat. Fed per frame by
    // main.js via setGhostPresence(signalman.getPresence()).
    this._ghost = { dread: 0, proximity: 0, looking01: 0, hiding: false, active: false };
    this._ghostAt = -Infinity;     // last setGhostPresence timestamp (ms)
    this._ghostAppliedAt = 0;      // throttle for AudioParam updates
    this._ghostWhisperAt = 0;      // next allowed distorted-whisper one-shot
    this._duck = 1;                // current ambience duck factor
  }

  // ------------------------------------------------------------------ setup
  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;

    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -18;
    this.comp.knee.value = 20;
    this.comp.ratio.value = 8;
    this.comp.attack.value = 0.003;
    this.comp.release.value = 0.25;
    this.comp.connect(ctx.destination);

    this.master = ctx.createGain();
    this.master.gain.value = this._muted ? 0 : 0.9 * this._volume;
    this.master.connect(this.comp);

    // --- station-hall reverb (generated impulse) ---
    const verb = ctx.createConvolver();
    verb.buffer = this._makeImpulse(2.8, 2.6);
    const verbOut = ctx.createGain();
    verbOut.gain.value = 0.55;
    verb.connect(verbOut).connect(this.master);
    this.verbIn = ctx.createGain();
    this.verbIn.gain.value = 1;
    this.verbIn.connect(verb);

    // --- platform echo: 270 ms slap with darkening feedback ---
    const delay = ctx.createDelay(1.0);
    delay.delayTime.value = 0.27;
    const fbFilter = ctx.createBiquadFilter();
    fbFilter.type = 'lowpass';
    fbFilter.frequency.value = 1700;
    const fb = ctx.createGain();
    fb.gain.value = 0.34;
    const echoOut = ctx.createGain();
    echoOut.gain.value = 0.5;
    delay.connect(fbFilter).connect(fb).connect(delay);
    delay.connect(echoOut).connect(this.master);
    delay.connect(this.verbIn); // echoes bloom into the hall a little
    this.echoIn = ctx.createGain();
    this.echoIn.gain.value = 1;
    this.echoIn.connect(delay);

    this._noiseBuf = this._makeNoise('white');
    this._pinkBuf = this._makeNoise('pink');
    this._brownBuf = this._makeNoise('brown');

    if (ctx.state === 'suspended') ctx.resume().catch(() => {});

    // Honour any state set before init() (e.g. settings applied early).
    if (this._danger > 0) this.setDanger(this._danger);
    if (this._powerOn) { this._powerOn = false; this.setPower(true); }
    if (this._sanity > 0) this.sanityDrone(this._sanity);
  }

  setVolume(v01) {
    this._volume = clamp01(v01);
    if (this.master && !this._muted) {
      this.master.gain.setTargetAtTime(0.9 * this._volume, this.ctx.currentTime, 0.03);
    }
  }

  setMuted(bool) {
    this._muted = !!bool;
    if (this.master) {
      this.master.gain.setTargetAtTime(
        this._muted ? 0 : 0.9 * this._volume, this.ctx.currentTime, 0.03);
    }
  }

  // ------------------------------------------------------------- primitives
  _now() { return this.ctx.currentTime; }

  _caption(text) {
    if (typeof this.onCaption === 'function') {
      try { this.onCaption(text); } catch (e) { /* subtitle sink must not break audio */ }
    }
  }

  _makeNoise(kind) {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 3;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'pink') {
        b0 = 0.997 * b0 + 0.029591 * w;
        b1 = 0.985 * b1 + 0.032534 * w;
        b2 = 0.95 * b2 + 0.048056 * w;
        d[i] = (b0 + b1 + b2 + w * 0.05) * 3.2;
      } else if (kind === 'brown') {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      } else {
        d[i] = w;
      }
    }
    // soften loop seam
    const fade = Math.floor(ctx.sampleRate * 0.05);
    for (let i = 0; i < fade; i++) {
      const k = i / fade;
      d[i] = d[i] * k + d[len - fade + i] * (1 - k);
    }
    return buf;
  }

  _makeImpulse(dur, decay) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const w = Math.random() * 2 - 1;
        lp += 0.22 * (w - lp); // walls eat the highs first
        d[i] = lp * Math.pow(1 - t, decay) * 1.6;
      }
    }
    return buf;
  }

  _panner(pan) {
    if (this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan || 0));
      return p;
    }
    return this.ctx.createGain();
  }

  // Track a one-shot source so stopAll() can kill it and nodes get freed.
  _track(src, nodes) {
    this._live.add(src);
    src.onended = () => {
      this._live.delete(src);
      for (const n of nodes) { try { n.disconnect(); } catch (e) {} }
    };
  }

  _later(fn, ms) {
    const id = setTimeout(() => { this._timers.delete(id); fn(); }, ms);
    this._timers.add(id);
    return id;
  }

  _every(fn, ms) {
    const id = setInterval(fn, ms);
    this._intervals.add(id);
    return id;
  }

  /**
   * One-shot oscillator with pitch glide + amplitude envelope.
   * opts: type, f0, f1, dur, gain, attack, pan, when (s offset),
   *       filterType, filterFreq, filterFreqEnd, q, verb, echo, detune
   */
  _tone(o) {
    if (!this.ctx) return null;
    const ctx = this.ctx;
    const t = this._now() + (o.when || 0);
    const dur = o.dur || 0.3;
    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(Math.max(1, o.f0 || 440), t);
    if (o.f1) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f1), t + dur);
    if (o.detune) osc.detune.value = o.detune;

    const g = ctx.createGain();
    const peak = o.gain != null ? o.gain : 0.1;
    const atk = Math.min(o.attack != null ? o.attack : 0.005, dur * 0.9);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + atk);
    if (o.sustain) {
      g.gain.setValueAtTime(peak, t + dur - (o.release || dur * 0.3));
    }
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const nodes = [osc, g];
    let head = osc;
    if (o.filterType) {
      const f = ctx.createBiquadFilter();
      f.type = o.filterType;
      f.frequency.setValueAtTime(o.filterFreq || 1000, t);
      if (o.filterFreqEnd) {
        f.frequency.exponentialRampToValueAtTime(o.filterFreqEnd, t + dur);
      }
      f.Q.value = o.q || 0.7;
      head.connect(f); head = f; nodes.push(f);
    }
    const pan = this._panner(o.pan || 0);
    head.connect(g).connect(pan).connect(this.master);
    nodes.push(pan);
    if (o.verb) {
      const s = ctx.createGain(); s.gain.value = o.verb;
      g.connect(s).connect(this.verbIn); nodes.push(s);
    }
    if (o.echo) {
      const s = ctx.createGain(); s.gain.value = o.echo;
      g.connect(s).connect(this.echoIn); nodes.push(s);
    }
    this._track(osc, nodes);
    osc.start(t);
    osc.stop(t + dur + 0.05);
    return osc;
  }

  /**
   * One-shot filtered noise burst.
   * opts: dur, gain, attack, pan, when, type (filter), f0, f1, q,
   *       buf ('white'|'pink'|'brown'), rate, verb, echo, sustain
   */
  _noise(o) {
    if (!this.ctx) return null;
    const ctx = this.ctx;
    const t = this._now() + (o.when || 0);
    const dur = o.dur || 0.2;
    const src = ctx.createBufferSource();
    src.buffer = o.buf === 'pink' ? this._pinkBuf
      : o.buf === 'brown' ? this._brownBuf : this._noiseBuf;
    src.loop = true;
    src.playbackRate.value = o.rate || rand(0.92, 1.08);

    const f = ctx.createBiquadFilter();
    f.type = o.type || 'lowpass';
    f.frequency.setValueAtTime(o.f0 || 1000, t);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t + dur);
    f.Q.value = o.q || 0.7;

    const g = ctx.createGain();
    const peak = o.gain != null ? o.gain : 0.1;
    const atk = Math.min(o.attack != null ? o.attack : 0.004, dur * 0.9);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + atk);
    if (o.sustain) g.gain.setValueAtTime(peak, t + dur - (o.release || dur * 0.35));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const pan = this._panner(o.pan || 0);
    src.connect(f).connect(g).connect(pan).connect(this.master);
    const nodes = [src, f, g, pan];
    if (o.verb) {
      const s = ctx.createGain(); s.gain.value = o.verb;
      g.connect(s).connect(this.verbIn); nodes.push(s);
    }
    if (o.echo) {
      const s = ctx.createGain(); s.gain.value = o.echo;
      g.connect(s).connect(this.echoIn); nodes.push(s);
    }
    this._track(src, nodes);
    src.start(t, rand(0, 2));
    src.stop(t + dur + 0.05);
    return src;
  }

  // Persistent layer bookkeeping -------------------------------------------
  _newLayer(name) {
    this._stopLayer(name, 0.05);
    const layer = { sources: [], nodes: [], gain: null };
    this._layers.set(name, layer);
    return layer;
  }

  _layerGain(layer, value, ramp = 1.2) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, this._now());
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, value), this._now() + ramp);
    g.connect(this.master);
    layer.gain = g;
    layer.baseGain = value; // remembered so ghost ducking can scale/restore
    layer.nodes.push(g);
    return g;
  }

  _loopNoise(layer, buf, rate = 1) {
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.playbackRate.value = rate;
    src.start(0, rand(0, 2));
    layer.sources.push(src);
    layer.nodes.push(src);
    return src;
  }

  _osc(layer, type, freq, detune = 0) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = detune;
    o.start();
    layer.sources.push(o);
    layer.nodes.push(o);
    return o;
  }

  _lfo(layer, rateHz, depth, param, base) {
    const o = this._osc(layer, 'sine', rateHz);
    const g = this.ctx.createGain();
    g.gain.value = depth;
    o.connect(g).connect(param);
    if (base != null) param.value = base;
    layer.nodes.push(g);
    return o;
  }

  _stopLayer(name, fade = 0.4) {
    const layer = this._layers.get(name);
    if (!layer) return;
    this._layers.delete(name);
    if (layer.flicker) {
      clearInterval(layer.flicker);
      this._intervals.delete(layer.flicker);
      layer.flicker = null;
    }
    const t = this.ctx ? this._now() : 0;
    if (layer.gain && this.ctx) {
      layer.gain.gain.cancelScheduledValues(t);
      layer.gain.gain.setTargetAtTime(0.0001, t, Math.max(0.02, fade / 3));
    }
    const kill = () => {
      for (const s of layer.sources) { try { s.stop(); } catch (e) {} }
      for (const n of layer.nodes) { try { n.disconnect(); } catch (e) {} }
    };
    if (fade > 0.02 && this.ctx) this._later(kill, fade * 1000 + 80);
    else kill();
  }

  // -------------------------------------------------------------- ambience
  startAmbience() {
    if (!this.ctx || this._ambienceOn) return;
    this._ambienceOn = true;
    const ctx = this.ctx;

    // Wind bed: pink noise through a slowly wandering band-pass.
    {
      const layer = this._newLayer('wind');
      const out = this._layerGain(layer, 0.05, 3);
      const src = this._loopNoise(layer, this._pinkBuf, 0.7);
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass'; f.Q.value = 0.45;
      this._lfo(layer, 0.07, 190, f.frequency, 420);
      const swell = ctx.createGain(); swell.gain.value = 0.75;
      this._lfo(layer, 0.043, 0.32, swell.gain, 0.75);
      src.connect(f).connect(swell).connect(out);
      layer.nodes.push(f, swell);
      // A second, thinner whistle through broken roofing — comes and goes.
      const src2 = this._loopNoise(layer, this._pinkBuf, 1.3);
      const f2 = ctx.createBiquadFilter();
      f2.type = 'bandpass'; f2.Q.value = 9;
      this._lfo(layer, 0.11, 260, f2.frequency, 980);
      const g2 = ctx.createGain(); g2.gain.value = 0.05;
      this._lfo(layer, 0.029, 0.045, g2.gain, 0.05);
      src2.connect(f2).connect(g2).connect(out);
      layer.nodes.push(f2, g2);
    }

    // Low drone: 48 Hz + a slightly sharp 72 Hz fifth. Felt, not heard.
    {
      const layer = this._newLayer('drone');
      const out = this._layerGain(layer, 1, 4);
      const mk = (freq, gain, detune) => {
        const o = this._osc(layer, 'sine', freq, detune);
        const g = ctx.createGain(); g.gain.value = gain;
        o.connect(g).connect(out);
        layer.nodes.push(g);
        return g;
      };
      const g1 = mk(48, 0.032, 0);
      mk(72.4, 0.018, 4);
      mk(96.2, 0.007, -6);
      this._lfo(layer, 0.05, 0.009, g1.gain, 0.032); // slow breathing
    }

    // Monsoon rain: high, soft, constant patter bed.
    {
      const layer = this._newLayer('rain');
      const out = this._layerGain(layer, 0.013, 2.5);
      const src = this._loopNoise(layer, this._noiseBuf, 1);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass'; hp.frequency.value = 2600;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 8200;
      const swell = ctx.createGain(); swell.gain.value = 0.8;
      this._lfo(layer, 0.06, 0.25, swell.gain, 0.8);
      src.connect(hp).connect(lp).connect(swell).connect(out);
      layer.nodes.push(hp, lp, swell);
    }

    this._scheduleDrip();
    this._scheduleRainTick();
    this._scheduleWildlife();
  }

  _scheduleDrip() {
    if (!this._ambienceOn) return;
    this._later(() => {
      if (!this._ambienceOn || !this.ctx) return;
      // A drip somewhere in the dark: sine blip, pitch falling, into echo.
      const pan = rand(-0.8, 0.8);
      const f0 = rand(1100, 1750);
      this._tone({
        f0, f1: f0 * rand(0.42, 0.55), dur: rand(0.14, 0.22),
        gain: rand(0.02, 0.05), attack: 0.002, pan, echo: 0.9, verb: 0.5,
      });
      if (Math.random() < 0.3) { // a second, answering drip
        this._tone({
          f0: f0 * 0.8, f1: f0 * 0.38, dur: 0.16, gain: 0.025,
          attack: 0.002, pan: -pan * 0.7, when: rand(0.35, 0.7), echo: 0.9, verb: 0.5,
        });
      }
      this._scheduleDrip();
    }, rand(2400, 9000));
  }

  _scheduleRainTick() {
    if (!this._ambienceOn) return;
    this._later(() => {
      if (!this._ambienceOn || !this.ctx) return;
      // Individual drops on tin / stone, near and far.
      this._noise({
        dur: 0.03, gain: rand(0.003, 0.011), type: 'bandpass',
        f0: rand(2400, 5200), q: 2.5, pan: rand(-0.9, 0.9), attack: 0.001,
      });
      this._scheduleRainTick();
    }, rand(180, 1100));
  }

  _scheduleWildlife() {
    if (!this._ambienceOn) return;
    this._later(() => {
      if (!this._ambienceOn || !this.ctx) return;
      if (Math.random() < 0.65) this._crow();
      else this._dogBark();
      this._scheduleWildlife();
    }, rand(20000, 55000));
  }

  _crow() {
    // Distant crow: harsh saw through a formant band, two caws, far away.
    const pan = rand(-0.85, 0.85);
    const caws = Math.random() < 0.5 ? 2 : 3;
    for (let i = 0; i < caws; i++) {
      const when = i * rand(0.34, 0.44);
      this._tone({
        type: 'sawtooth', f0: rand(680, 780), f1: rand(400, 470),
        dur: 0.24, gain: 0.016, attack: 0.02, when, pan,
        filterType: 'bandpass', filterFreq: 1150, q: 1.6, verb: 0.8,
      });
      this._noise({
        dur: 0.2, gain: 0.006, type: 'bandpass', f0: 1600, q: 1,
        when, pan, attack: 0.03, verb: 0.8,
      });
    }
  }

  _dogBark() {
    // A dog, streets away. Two short barks, muffled by distance.
    const pan = rand(-0.9, 0.9);
    for (let i = 0; i < 2; i++) {
      const when = i * 0.42;
      this._tone({
        type: 'triangle', f0: 240, f1: 135, dur: 0.16, gain: 0.02,
        attack: 0.008, when, pan, filterType: 'lowpass', filterFreq: 850, verb: 0.7,
      });
      this._noise({
        dur: 0.12, gain: 0.01, type: 'bandpass', f0: 720, q: 1.2,
        when, pan, attack: 0.006, verb: 0.7,
      });
    }
  }

  // -------------------------------------------------------- danger / heart
  setDanger(level01) {
    this._danger = clamp01(level01);
    if (!this.ctx) return;
    const d = this._danger;

    // Tension string cluster: detuned saws under a low-pass, fading in.
    if (d > 0.02) {
      let layer = this._layers.get('tension');
      if (!layer) {
        layer = this._newLayer('tension');
        const out = this._layerGain(layer, 0.0001, 0.5);
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass'; lp.frequency.value = 620; lp.Q.value = 0.6;
        lp.connect(out);
        layer.nodes.push(lp);
        layer.lp = lp;
        // A minor-ish cluster that never sits still.
        for (const [freq, g] of [[110, 0.5], [116.5, 0.42], [164.8, 0.3], [233.1, 0.22]]) {
          const o = this._osc(layer, 'sawtooth', freq, rand(-7, 7));
          const og = this.ctx.createGain(); og.gain.value = g;
          o.connect(og).connect(lp);
          layer.nodes.push(og);
          this._lfo(layer, rand(0.13, 0.3), 5, o.detune, o.detune.value);
        }
      }
      const target = 0.0001 + Math.pow(d, 1.6) * 0.05;
      layer.gain.gain.setTargetAtTime(target, this._now(), 0.6);
      layer.lp.frequency.setTargetAtTime(500 + d * 900, this._now(), 0.6);
    } else {
      this._stopLayer('tension', 1.2);
    }

    this._updateHeartbeatScheduler();
  }

  // Effective physiological danger: gameplay danger OR ghost dread
  // (proximity x looking-at-him), whichever is worse. Staring at him
  // from a hiding spot still makes your heart pound.
  _effectiveDanger() {
    const ghostStale = performance.now() - this._ghostAt > 3000;
    const ghost = ghostStale ? 0 : this._ghost.dread * 0.92;
    return clamp01(Math.max(this._danger, ghost));
  }

  _updateHeartbeatScheduler() {
    if (!this.ctx) return;
    const d = this._effectiveDanger();
    // Heartbeat scheduler (lookahead, so tempo changes feel organic).
    if (d > 0.03 && !this._beatTimer) {
      this._nextBeat = this._now() + 0.1;
      this._beatTimer = this._every(() => this._pumpHeartbeat(), 90);
    } else if (d <= 0.03 && this._beatTimer) {
      clearInterval(this._beatTimer);
      this._intervals.delete(this._beatTimer);
      this._beatTimer = null;
    }
  }

  _pumpHeartbeat() {
    if (!this.ctx) return;
    const d = this._effectiveDanger();
    if (d <= 0.03) { this._updateHeartbeatScheduler(); return; }
    const bpm = 55 + d * 75; // 55 -> 130
    const interval = 60 / bpm;
    // If danger just dropped, don't leave a long silent gap.
    if (this._nextBeat > this._now() + interval) this._nextBeat = this._now() + interval;
    while (this._nextBeat < this._now() + 0.25) {
      const when = Math.max(0, this._nextBeat - this._now());
      const vol = 0.1 + d * 0.3;
      this._thump(when, vol);
      this._thump(when + Math.min(0.19, interval * 0.32), vol * 0.62); // lub-DUB
      this._nextBeat += interval;
    }
  }

  _thump(when, vol) {
    this._tone({
      f0: 60, f1: 37, dur: 0.16, gain: vol, attack: 0.006, when,
      filterType: 'lowpass', filterFreq: 220,
    });
    this._noise({
      dur: 0.05, gain: vol * 0.12, type: 'lowpass', f0: 320, when, attack: 0.003,
    });
  }

  heartbeatOnce() {
    if (!this.ctx) return;
    const vol = 0.16 + this._danger * 0.24;
    this._thump(0, vol);
    this._thump(0.18, vol * 0.62);
  }

  // ------------------------------------------------------------------ power
  setPower(on) {
    this._powerOn = !!on;
    if (!this.ctx) return;
    if (!on) { this._stopLayer('power', 0.25); return; }
    if (this._layers.has('power')) return;

    const layer = this._newLayer('power');
    const out = this._layerGain(layer, 1, 0.8);
    const mk = (type, freq, gain) => {
      const o = this._osc(layer, type, freq);
      const g = this.ctx.createGain(); g.gain.value = gain;
      o.connect(g).connect(out);
      layer.nodes.push(g);
      return g;
    };
    mk('sine', 50, 0.016);    // mains hum (India: 50 Hz)
    mk('sine', 100, 0.009);
    mk('sine', 150, 0.004);
    // Fluorescent buzz: harmonic stack through a band, flickering.
    const buzzGain = mk('square', 100, 0.0035);
    const buzz2 = this._osc(layer, 'sawtooth', 300);
    const bg2 = this.ctx.createGain(); bg2.gain.value = 0.0016;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 0.8;
    buzz2.connect(bp).connect(bg2).connect(out);
    layer.nodes.push(bg2, bp);
    layer.flicker = this._every(() => {
      if (!this._layers.has('power')) return;
      const dip = Math.random() < 0.16 ? rand(0.1, 0.45) : rand(0.85, 1.1);
      buzzGain.gain.setTargetAtTime(0.0035 * dip, this._now(), 0.012);
      bg2.gain.setTargetAtTime(0.0016 * dip, this._now(), 0.012);
    }, 110);
  }

  powerSurge() {
    if (!this.ctx) return;
    // Rising whine as the old wiring takes the load...
    this._tone({
      type: 'sawtooth', f0: 90, f1: 420, dur: 0.85, gain: 0.045,
      attack: 0.08, filterType: 'bandpass', filterFreq: 500, filterFreqEnd: 2200, q: 2,
    });
    this._tone({ f0: 50, f1: 100, dur: 0.85, gain: 0.05, attack: 0.1 });
    // ...a heavy clunk as the breaker seats...
    this._tone({ f0: 82, f1: 38, dur: 0.28, gain: 0.3, attack: 0.003, when: 0.82 });
    this._noise({ dur: 0.09, gain: 0.14, type: 'lowpass', f0: 700, when: 0.82 });
    // ...and a burst of buzz + spark crackle.
    for (let i = 0; i < 7; i++) {
      this._noise({
        dur: rand(0.02, 0.06), gain: rand(0.03, 0.08), type: 'highpass',
        f0: 3200, when: 0.85 + i * rand(0.03, 0.09), pan: rand(-0.3, 0.3),
      });
    }
    this._tone({
      type: 'square', f0: 100, dur: 0.5, gain: 0.02, attack: 0.01, when: 0.85,
      filterType: 'bandpass', filterFreq: 1800, q: 1,
    });
  }

  // -------------------------------------------------------------- footsteps
  footstep(surface, running) {
    if (!this.ctx) return;
    this._footSide *= -1;
    const pan = this._footSide * 0.09;
    const run = running ? 1.45 : 1;
    const pitch = rand(0.9, 1.1) * (running ? 1.08 : 1);

    switch (surface) {
      case 'gravel': {
        // Crunch: several grains settling under weight.
        for (let i = 0; i < 4; i++) {
          this._noise({
            dur: rand(0.05, 0.11), gain: rand(0.05, 0.11) * run,
            type: 'bandpass', f0: rand(1200, 2600) * pitch, q: 0.8,
            pan: pan + rand(-0.05, 0.05), when: i * rand(0.018, 0.04),
            attack: 0.004, verb: 0.12,
          });
        }
        this._noise({ dur: 0.09, gain: 0.07 * run, type: 'lowpass', f0: 420, pan });
        break;
      }
      case 'wood': {
        this._noise({
          dur: 0.13, gain: 0.13 * run, type: 'bandpass', f0: 340 * pitch,
          q: 3.5, pan, verb: 0.2,
        });
        this._tone({ f0: 138 * pitch, f1: 88, dur: 0.13, gain: 0.1 * run, pan });
        if (Math.random() < 0.35) { // the board complains
          this._tone({
            type: 'sawtooth', f0: rand(160, 240), f1: rand(120, 170),
            dur: 0.22, gain: 0.012, attack: 0.06, pan,
            filterType: 'bandpass', filterFreq: 900, q: 9,
          });
        }
        break;
      }
      case 'metal': {
        this._noise({
          dur: 0.1, gain: 0.1 * run, type: 'bandpass', f0: 2300 * pitch,
          q: 2, pan, verb: 0.3,
        });
        for (const [f, g, d] of [[612, 0.045, 0.32], [1244, 0.028, 0.22], [1876, 0.016, 0.14]]) {
          this._tone({ f0: f * pitch, dur: d, gain: g * run, pan, verb: 0.35 });
        }
        this._tone({ f0: 96, f1: 60, dur: 0.12, gain: 0.08 * run, pan });
        break;
      }
      case 'concrete':
      default: {
        this._noise({
          dur: 0.085, gain: 0.16 * run, type: 'lowpass', f0: 880 * pitch,
          pan, verb: 0.18,
        });
        this._noise({ // heel tick
          dur: 0.025, gain: 0.05 * run, type: 'highpass', f0: 2400,
          pan, when: 0.012,
        });
        this._tone({ f0: 82 * pitch, f1: 52, dur: 0.09, gain: 0.07 * run, pan });
        break;
      }
    }
  }

  entityFootstep(distance01) {
    if (!this.ctx) return;
    const closeness = 1 - clamp01(distance01);
    const vol = 0.04 + Math.pow(closeness, 1.5) * 0.42;
    const pan = rand(-0.22, 0.22);

    // Slow, heavy boot. You feel the weight before you hear the scuff.
    this._tone({
      f0: 68, f1: 34, dur: 0.3, gain: vol, attack: 0.008, pan,
      filterType: 'lowpass', filterFreq: 260, verb: 0.25,
    });
    this._noise({
      dur: 0.2, gain: vol * 0.5, type: 'lowpass', f0: 380, pan,
      attack: 0.01, verb: 0.3,
    });
    this._noise({ // grit under the sole
      dur: 0.14, gain: vol * 0.22, type: 'bandpass', f0: 1500, q: 0.8,
      pan, when: 0.03, attack: 0.02, verb: 0.25,
    });
    // Coat hem dragging on stone behind the step — cloth, not a stride.
    // He glides; the drag is the tell that something long is moving.
    this._noise({
      dur: rand(0.35, 0.55), gain: vol * 0.16, type: 'lowpass', f0: 520,
      f1: 260, pan: pan * 0.7, when: 0.05, attack: 0.16, verb: 0.3,
    });

    // Then the lamp chain, a fraction later. Tiny metallic partials.
    const jingleAt = rand(0.07, 0.16);
    const hits = 4 + Math.floor(Math.random() * 3);
    for (let i = 0; i < hits; i++) {
      this._tone({
        f0: rand(2700, 5400), dur: rand(0.05, 0.16),
        gain: (0.004 + closeness * 0.02) * rand(0.5, 1),
        attack: 0.001, pan: pan + rand(-0.12, 0.12),
        when: jingleAt + i * rand(0.02, 0.055), verb: 0.5, echo: 0.3,
      });
    }
  }

  // ------------------------------------------------- ghost presence (v2.0)
  // Fed every frame from main.js: setGhostPresence(signalman.getPresence()).
  // Dread (proximity x looking-at-him, computed in entity.js) drives:
  //   - his breathing, close and wet, louder while you hide;
  //   - a whisper bed under it that only exists at high dread;
  //   - ambience ducking — the station goes quiet around him;
  //   - the heartbeat (via _effectiveDanger);
  //   - rare distorted-whisper one-shots when you stare at him up close.
  // If updates stop (pause / game over / title) everything fades by
  // itself within ~1.5 s; nothing can get stuck on.
  setGhostPresence(p) {
    if (!p) {
      this._ghost = { dread: 0, proximity: 0, looking01: 0, hiding: false, active: false };
    } else {
      this._ghost = {
        dread: clamp01(p.dread),
        proximity: clamp01(p.proximity),
        looking01: clamp01(p.looking01),
        hiding: !!p.hiding,
        active: !!p.active,
      };
    }
    this._ghostAt = performance.now();
    if (!this.ctx) return;
    // Watchdog: if presence updates stop (pause/game over/title), fade
    // breathing/whisper/ducking out instead of leaving them running.
    if (!this._ghostWatchdog) {
      this._ghostWatchdog = this._every(() => {
        if (performance.now() - this._ghostAt > 3000
          && (this._layers.has('ghostBreath') || this._layers.has('ghostWhisper')
            || this._duck < 0.99)) {
          this._applyGhostPresence();
        }
      }, 500);
    }
    const nowMs = performance.now();
    if (nowMs - this._ghostAppliedAt < 90) return; // throttle param writes
    this._ghostAppliedAt = nowMs;
    this._applyGhostPresence();
  }

  _applyGhostPresence() {
    if (!this.ctx) return;
    const stale = performance.now() - this._ghostAt > 3000;
    const dread = stale ? 0 : this._ghost.dread;
    const t = this._now();

    // --- breathing + whisper bed layers (created lazily, kept while hot)
    if (dread > 0.04) {
      if (!this._layers.has('ghostBreath')) this._makeGhostBreathLayer();
      if (!this._layers.has('ghostWhisper')) this._makeGhostWhisperLayer();
    }
    const breath = this._layers.get('ghostBreath');
    if (breath) {
      const hideBoost = this._ghost.hiding ? 1.6 : 1;
      const target = Math.pow(dread, 1.7) * 0.06 * hideBoost;
      breath.gain.gain.setTargetAtTime(Math.max(0.0001, target), t, 0.25);
      if (breath.filter) {
        breath.filter.frequency.setTargetAtTime(520 + dread * 560, t, 0.4);
      }
      if (dread <= 0.02) this._stopLayer('ghostBreath', 0.8);
    }
    const whisperBed = this._layers.get('ghostWhisper');
    if (whisperBed) {
      const target = Math.pow(dread, 3) * 0.022;
      whisperBed.gain.gain.setTargetAtTime(Math.max(0.0001, target), t, 0.35);
      if (dread <= 0.02) this._stopLayer('ghostWhisper', 0.8);
    }

    // --- ambience ducking: wind/rain/drone/power sink as dread rises.
    // The tension strings and heartbeat are NOT ducked — they are him.
    const duck = 1 - dread * 0.58;
    this._duck = duck;
    // Applied unconditionally (throttled above): a layer recreated while
    // ducked (e.g. power toggled) must inherit the duck, not full gain.
    for (const name of ['wind', 'rain', 'drone', 'power']) {
      const layer = this._layers.get(name);
      if (layer && layer.gain && layer.baseGain != null) {
        layer.gain.gain.setTargetAtTime(
          Math.max(0.0001, layer.baseGain * duck), t, 0.3);
      }
    }

    this._updateHeartbeatScheduler();

    // --- rare distorted whisper when staring at him up close.
    const nowMs = performance.now();
    if (!stale && dread > 0.5 && this._ghost.looking01 > 0.55
      && nowMs > this._ghostWhisperAt) {
      this._ghostWhisperAt = nowMs + rand(9000, 17000);
      this._distortedWhisper(dread);
    }
  }

  _makeGhostBreathLayer() {
    const ctx = this.ctx;
    const layer = this._newLayer('ghostBreath');
    const out = this._layerGain(layer, 0.0001, 0.6);
    // Slow pan drift: he is never quite where the breathing says he is.
    const pan = this._panner(0);
    out.disconnect();
    out.connect(pan).connect(this.master);
    layer.nodes.push(pan);
    if (pan.pan) this._lfo(layer, 0.045, 0.4, pan.pan, 0);
    // Breath body: pink noise through a wandering band-pass, amplitude
    // LFO at ~10 breaths/min — too slow, and it never quite stops.
    const src = this._loopNoise(layer, this._pinkBuf, 0.8);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.85;
    this._lfo(layer, 0.07, 180, bp.frequency, 700);
    const breathGain = ctx.createGain(); breathGain.gain.value = 0.62;
    this._lfo(layer, 0.165, 0.38, breathGain.gain, 0.62);
    src.connect(bp).connect(breathGain).connect(out);
    layer.nodes.push(bp, breathGain);
    layer.filter = bp;
    // Wet detail on top: a thin high hiss riding the same breath cycle.
    const src2 = this._loopNoise(layer, this._noiseBuf, 0.9);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 3400;
    const hissGain = ctx.createGain(); hissGain.gain.value = 0.1;
    this._lfo(layer, 0.165, 0.08, hissGain.gain, 0.1);
    src2.connect(hp).connect(hissGain).connect(out);
    layer.nodes.push(hp, hissGain);
  }

  _makeGhostWhisperLayer() {
    const ctx = this.ctx;
    const layer = this._newLayer('ghostWhisper');
    const out = this._layerGain(layer, 0.0001, 0.8);
    const src = this._loopNoise(layer, this._noiseBuf, 0.85);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 480;
    src.connect(hp);
    layer.nodes.push(hp);
    // Two narrow formants gliding against each other, gain LFOs out of
    // sync — syllables that almost form, under the breathing.
    for (const [freq, g, lfoRate, depth] of [[880, 0.8, 0.31, 260], [1420, 0.5, 0.23, 420]]) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = 8;
      this._lfo(layer, lfoRate, depth, bp.frequency, freq);
      const fg = ctx.createGain(); fg.gain.value = g;
      this._lfo(layer, lfoRate * 1.7, g * 0.55, fg.gain, g);
      hp.connect(bp).connect(fg).connect(out);
      layer.nodes.push(bp, fg);
    }
  }

  // One distorted whisper, too close: reversed-feel envelope (slow swell,
  // sudden cut), formants falling, a sub tone underneath. Captioned for
  // subtitle users; cooldown keeps it rare.
  _distortedWhisper(dread) {
    if (!this.ctx) return;
    this._caption('[breathing — too close]');
    const ctx = this.ctx;
    const t = this._now();
    const dur = rand(1.4, 2.0);
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuf;
    src.loop = true;
    src.playbackRate.value = rand(0.72, 0.85); // slowed = wrong
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 420;
    const voice = ctx.createGain();
    voice.gain.setValueAtTime(0.0001, t);
    voice.gain.exponentialRampToValueAtTime(0.02 + dread * 0.055, t + dur * 0.72);
    voice.gain.exponentialRampToValueAtTime(0.0001, t + dur); // cut, not fade
    const pan = this._panner(rand(-0.5, 0.5));
    if (pan.pan) pan.pan.linearRampToValueAtTime(rand(-0.6, 0.6), t + dur);
    const verbSend = ctx.createGain(); verbSend.gain.value = 0.45;
    voice.connect(pan).connect(this.master);
    voice.connect(verbSend).connect(this.verbIn);
    const nodes = [src, hp, voice, pan, verbSend];
    src.connect(hp);
    for (const [f0, f1, g] of [[760, 340, 1], [1350, 720, 0.55], [2200, 1150, 0.3]]) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.Q.value = 6;
      bp.frequency.setValueAtTime(f0, t);
      bp.frequency.exponentialRampToValueAtTime(f1, t + dur);
      const fg = ctx.createGain(); fg.gain.value = g;
      hp.connect(bp).connect(fg).connect(voice);
      nodes.push(bp, fg);
    }
    this._track(src, nodes);
    src.start(t, rand(0, 2));
    src.stop(t + dur + 0.05);
    this._tone({ f0: 54, f1: 41, dur, gain: 0.03 + dread * 0.04, attack: dur * 0.5 });
  }

  // He was there. Now the chain rattles somewhere else. Played by main.js
  // when he repositions while unobserved — a direction hint, never a jump.
  ghostVanish(pan = 0) {
    if (!this.ctx) return;
    this._caption('[a lamp chain rattles in the dark]');
    const p = Math.max(-0.85, Math.min(0.85, pan || 0));
    // Breath out, where he was.
    this._noise({
      dur: 0.7, gain: 0.035, type: 'bandpass', f0: 1300, f1: 480, q: 1.1,
      attack: 0.1, pan: p, verb: 0.5,
    });
    // Chain settling at the new spot: tiny partials, opposite ear.
    for (let i = 0; i < 6; i++) {
      this._tone({
        f0: rand(2600, 5200), dur: rand(0.05, 0.15),
        gain: rand(0.006, 0.018), attack: 0.001,
        pan: -p * 0.8 + rand(-0.1, 0.1),
        when: 0.12 + i * rand(0.03, 0.07), verb: 0.6, echo: 0.35,
      });
    }
    this._tone({ f0: 62, f1: 36, dur: 0.4, gain: 0.07, attack: 0.01, pan: -p * 0.5 });
  }

  // ------------------------------------------------------- voice-ish horror
  whisper(text) {
    if (!this.ctx) return;
    const nowMs = performance.now();
    if (nowMs - this._lastWhisper < 700) return;
    this._lastWhisper = nowMs;
    this._caption(text || '[whispering]');

    const ctx = this.ctx;
    const t = this._now();
    const dur = rand(1.9, 2.8);

    // Breathy noise through three wandering formants = a voice with no words.
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuf;
    src.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 500;

    const voice = ctx.createGain();
    voice.gain.setValueAtTime(0.0001, t);
    // Syllable envelope: uneven pulses, like speech rhythm gone wrong.
    let cursor = t + 0.12;
    while (cursor < t + dur - 0.25) {
      const syl = rand(0.1, 0.24);
      voice.gain.exponentialRampToValueAtTime(rand(0.03, 0.075), cursor + syl * 0.4);
      voice.gain.exponentialRampToValueAtTime(rand(0.004, 0.014), cursor + syl);
      cursor += syl + rand(0.02, 0.14);
    }
    voice.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const pan = this._panner(0);
    if (pan.pan) { // it moves around your head
      pan.pan.setValueAtTime(rand(-0.7, 0.7), t);
      pan.pan.linearRampToValueAtTime(rand(-0.7, 0.7), t + dur * 0.5);
      pan.pan.linearRampToValueAtTime(rand(-0.4, 0.4), t + dur);
    }
    const verbSend = ctx.createGain(); verbSend.gain.value = 0.7;
    voice.connect(pan).connect(this.master);
    voice.connect(verbSend).connect(this.verbIn);

    const nodes = [src, hp, voice, pan, verbSend];
    src.connect(hp);
    const formantSets = [[520, 1480, 2520], [380, 1150, 2300], [640, 1720, 2900], [300, 900, 2100]];
    for (let i = 0; i < 3; i++) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = i === 0 ? 4 : 7;
      bp.frequency.setValueAtTime(formantSets[0][i], t);
      let c = t;
      while (c < t + dur) { // glide between vowel shapes
        const set = pick(formantSets);
        bp.frequency.exponentialRampToValueAtTime(set[i] * rand(0.9, 1.1), c + rand(0.14, 0.3));
        c += rand(0.14, 0.3);
      }
      const fg = ctx.createGain();
      fg.gain.value = [1, 0.55, 0.3][i];
      hp.connect(bp).connect(fg).connect(voice);
      nodes.push(bp, fg);
    }
    this._track(src, nodes);
    src.start(t, rand(0, 2));
    src.stop(t + dur + 0.05);

    // Inhale first — something drawing breath, close.
    this._noise({
      dur: 0.35, gain: 0.02, type: 'bandpass', f0: 900, f1: 1700, q: 1.2,
      attack: 0.22, pan: rand(-0.5, 0.5), verb: 0.4,
    });
  }

  announcement() {
    if (!this.ctx) return;
    this._caption('[station announcement]');
    const ctx = this.ctx;

    // The classic PA ding-dong, through a tinny horn speaker.
    const chime = (freq, when) => {
      this._tone({
        f0: freq, dur: 1.1, gain: 0.09, attack: 0.004, when,
        filterType: 'bandpass', filterFreq: 1600, q: 0.5, verb: 0.8, echo: 0.4,
      });
      this._tone({ f0: freq * 2, dur: 0.6, gain: 0.03, when, verb: 0.8 });
      this._tone({ f0: freq * 3.01, dur: 0.3, gain: 0.012, when, verb: 0.8 });
    };
    chime(659.25, 0.05);   // E5 — ding
    chime(523.25, 0.62);   // C5 — dong

    // Garbled voice: a saw fundamental through sweeping formants,
    // telephone EQ, syllable gating. Words almost form. They don't.
    const t = this._now() + 1.45;
    const dur = 3.1;
    const src = ctx.createOscillator();
    src.type = 'sawtooth';
    src.frequency.setValueAtTime(118, t);
    let c = t;
    while (c < t + dur) { // pitch contour of a sentence
      src.frequency.linearRampToValueAtTime(rand(95, 145), c + rand(0.15, 0.35));
      c += rand(0.15, 0.35);
    }
    const voice = ctx.createGain();
    voice.gain.setValueAtTime(0.0001, t);
    cursor: {
      let cur = t + 0.05;
      while (cur < t + dur - 0.2) {
        const syl = rand(0.09, 0.2);
        voice.gain.exponentialRampToValueAtTime(rand(0.05, 0.1), cur + syl * 0.35);
        voice.gain.exponentialRampToValueAtTime(rand(0.006, 0.02), cur + syl);
        cur += syl + rand(0.015, 0.1);
        if (Math.random() < 0.18) cur += rand(0.15, 0.35); // phrase pause
      }
    }
    voice.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const eq = ctx.createBiquadFilter();
    eq.type = 'bandpass'; eq.frequency.value = 1100; eq.Q.value = 0.45;
    const verbSend = ctx.createGain(); verbSend.gain.value = 0.9;
    const echoSend = ctx.createGain(); echoSend.gain.value = 0.35;
    voice.connect(eq).connect(this.master);
    eq.connect(verbSend).connect(this.verbIn);
    eq.connect(echoSend).connect(this.echoIn);

    const nodes = [src, voice, eq, verbSend, echoSend];
    const formantSets = [[560, 1400], [420, 1100], [700, 1650], [340, 950]];
    for (let i = 0; i < 2; i++) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.Q.value = 5;
      bp.frequency.setValueAtTime(formantSets[0][i], t);
      let cc = t;
      while (cc < t + dur) {
        bp.frequency.exponentialRampToValueAtTime(
          pick(formantSets)[i] * rand(0.92, 1.08), cc + rand(0.1, 0.22));
        cc += rand(0.1, 0.22);
      }
      const fg = ctx.createGain(); fg.gain.value = i === 0 ? 1 : 0.6;
      src.connect(bp).connect(fg).connect(voice);
      nodes.push(bp, fg);
    }
    this._track(src, nodes);
    src.start(t);
    src.stop(t + dur + 0.05);

    // Crackle and a dying-speaker buzz under the voice.
    for (let i = 0; i < 22; i++) {
      this._noise({
        dur: rand(0.008, 0.03), gain: rand(0.008, 0.035), type: 'highpass',
        f0: 2800, when: 1.4 + rand(0, dur), pan: rand(-0.2, 0.2),
      });
    }
    this._tone({
      type: 'square', f0: 100, dur: dur, gain: 0.006, attack: 0.05, when: 1.45,
      filterType: 'bandpass', filterFreq: 900, q: 2,
    });
    // Click off. Silence where the timetable should be.
    this._noise({ dur: 0.03, gain: 0.05, type: 'bandpass', f0: 1800, q: 2, when: 1.5 + dur });
  }

  // ---------------------------------------------------------------- stinger
  stinger(big) {
    if (!this.ctx) return;
    const scale = big ? 1 : 0.5;
    const dur = big ? 1.9 : 1.0;

    // Dissonant brass-ish cluster: saws a semitone apart, filter slamming shut.
    for (const f of [98, 103.8, 146.8, 155.6, 392, 415.3]) {
      this._tone({
        type: 'sawtooth', f0: f * rand(0.995, 1.005), dur,
        gain: (f < 200 ? 0.11 : 0.05) * scale, attack: 0.004,
        filterType: 'lowpass', filterFreq: 3200, filterFreqEnd: 380,
        verb: 0.6,
      });
    }
    // Noise crash + metallic tear.
    this._noise({
      dur: dur * 0.7, gain: 0.22 * scale, type: 'bandpass', f0: 2600,
      f1: 500, q: 0.6, attack: 0.002, verb: 0.7,
    });
    for (const f of [1244, 1866, 2489]) {
      this._tone({ f0: f * rand(0.98, 1.02), dur: 0.5, gain: 0.03 * scale, verb: 0.8 });
    }
    // Sub drop — the floor of the stomach.
    this._tone({ f0: 92, f1: 27, dur: dur * 0.85, gain: 0.5 * scale, attack: 0.004 });
    if (big) {
      this._later(() => this.heartbeatOnce(), 420);
      this._tone({ // a second, wrong note blooming in the tail
        type: 'sawtooth', f0: 110.5, f1: 104, dur: 1.6, gain: 0.05,
        attack: 0.5, when: 0.35, filterType: 'lowpass', filterFreq: 700, verb: 0.9,
      });
      // Caught: a distorted inhale-scream right in the ear — breath noise
      // through falling formants over a detuned saw glissando. It should
      // feel like the face in front of you is making the sound.
      this._noise({
        dur: 0.85, gain: 0.16, type: 'bandpass', f0: 2400, f1: 620, q: 1.6,
        attack: 0.02, verb: 0.55,
      });
      this._tone({
        type: 'sawtooth', f0: 620, f1: 148, dur: 0.8, gain: 0.055,
        attack: 0.015, filterType: 'bandpass', filterFreq: 1500,
        filterFreqEnd: 480, q: 2.2, verb: 0.6,
      });
      this._tone({
        type: 'sawtooth', f0: 655, f1: 141, dur: 0.8, gain: 0.04,
        attack: 0.015, detune: 18, filterType: 'bandpass', filterFreq: 1750,
        filterFreqEnd: 520, q: 2.2, verb: 0.6,
      });
    }
  }

  // ------------------------------------------------------------------ train
  trainApproach() {
    if (!this.ctx) return 12;
    const T = 12;

    // Rumble: brown noise swelling under a rising low-pass.
    this._noise({
      buf: 'brown', dur: T + 1, gain: 0.34, attack: T * 0.72,
      type: 'lowpass', f0: 65, f1: 240, sustain: true, release: 1.2, verb: 0.2,
    });
    this._tone({ f0: 36, f1: 44, dur: T, gain: 0.1, attack: T * 0.7, sustain: true, release: 1 });

    // Two-tone horn, Indian loco style — a minor third, far then near.
    const horn = (when, gain, dur, pan) => {
      for (const f of [311.1, 370]) { // Eb4 + F#4
        this._tone({
          type: 'sawtooth', f0: f, dur, gain, attack: 0.14, when, pan,
          sustain: true, release: 0.35,
          filterType: 'lowpass', filterFreq: 950, verb: 1.0, echo: 0.5,
        });
        this._tone({
          type: 'square', f0: f / 2, dur, gain: gain * 0.5, attack: 0.14,
          when, pan, sustain: true, release: 0.35,
          filterType: 'lowpass', filterFreq: 600, verb: 1.0,
        });
      }
    };
    horn(0.6, 0.016, 1.9, -0.55);   // somewhere beyond the points
    horn(4.6, 0.04, 2.3, -0.35);    // answering itself, closer
    horn(8.7, 0.075, 1.5, -0.12);   // here. It should not be here.

    // Clickety-clack over rail joints, accelerating, growing.
    let t = 1.2;
    let gap = 0.95;
    while (t < 10.6) {
      const prog = (t - 1.2) / 9.4;
      const vol = 0.015 + Math.pow(prog, 1.7) * 0.2;
      const pan = -0.55 + prog * 0.5;
      for (const off of [0, gap * 0.34]) { // bogie pair: ta-tak
        this._noise({
          dur: 0.07, gain: vol, type: 'bandpass', f0: 850, q: 1.4,
          when: t + off, pan, verb: 0.4,
        });
        this._tone({
          f0: 95, f1: 55, dur: 0.1, gain: vol * 0.8, when: t + off, pan,
        });
      }
      t += gap;
      gap = Math.max(0.3, gap * 0.93);
    }

    // Brake squeal and flange scream as it hauls itself to a stop.
    this._tone({
      f0: 2480, f1: 1790, dur: 2.4, gain: 0.028, attack: 0.7, when: 9.4,
      sustain: true, release: 0.8, pan: -0.1, verb: 0.6,
    });
    this._noise({
      dur: 2.4, gain: 0.02, type: 'bandpass', f0: 3300, f1: 2400, q: 6,
      attack: 0.7, when: 9.4, sustain: true, release: 0.8, verb: 0.6,
    });
    // Air brakes exhale.
    this._noise({
      dur: 1.6, gain: 0.07, type: 'highpass', f0: 3800, attack: 0.06,
      when: 11.3, sustain: true, release: 1.1, verb: 0.4,
    });
    this._tone({ f0: 58, f1: 34, dur: 0.9, gain: 0.22, when: 11.25, verb: 0.4 }); // final settle
    return T;
  }

  trainIdle() {
    if (!this.ctx || this._trainIdleOn) return;
    this._trainIdleOn = true;
    const ctx = this.ctx;
    const layer = this._newLayer('trainIdle');
    const out = this._layerGain(layer, 1, 2);

    // Diesel idle: a low saw chugging at ~8.5 Hz amplitude modulation.
    const eng = this._osc(layer, 'sawtooth', 54);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 170;
    const chug = ctx.createGain(); chug.gain.value = 0.045;
    this._lfo(layer, 8.5, 0.03, chug.gain, 0.045);
    eng.connect(lp).connect(chug).connect(out);
    layer.nodes.push(lp, chug);

    const sub = this._osc(layer, 'sine', 36);
    const subG = ctx.createGain(); subG.gain.value = 0.05;
    this._lfo(layer, 8.5, 0.018, subG.gain, 0.05);
    sub.connect(subG).connect(out);
    layer.nodes.push(subG);

    // Steam/air hiss leaking somewhere along the rake.
    const hiss = this._loopNoise(layer, this._noiseBuf, 0.9);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 4200;
    const hissG = ctx.createGain(); hissG.gain.value = 0.007;
    this._lfo(layer, 0.09, 0.004, hissG.gain, 0.007);
    hiss.connect(hp).connect(hissG).connect(out);
    layer.nodes.push(hp, hissG);

    // Occasional air-brake sighs and cooling-metal ticks.
    const sigh = () => {
      if (!this._trainIdleOn || !this.ctx) return;
      this._noise({
        dur: rand(0.8, 1.6), gain: rand(0.02, 0.045), type: 'highpass',
        f0: 3400, attack: 0.08, sustain: true, release: 0.7,
        pan: rand(-0.5, 0.5), verb: 0.4,
      });
      this._later(sigh, rand(7000, 15000));
    };
    this._later(sigh, rand(4000, 8000));
    const tick = () => {
      if (!this._trainIdleOn || !this.ctx) return;
      this._tone({
        f0: rand(900, 2100), dur: 0.07, gain: rand(0.006, 0.016),
        pan: rand(-0.6, 0.6), verb: 0.5,
      });
      this._later(tick, rand(2500, 7000));
    };
    this._later(tick, rand(2000, 5000));
  }

  // ------------------------------------------------------------- small kit
  pickup() {
    if (!this.ctx) return;
    this._noise({ dur: 0.09, gain: 0.05, type: 'bandpass', f0: 1100, q: 0.8 }); // cloth
    this._tone({ f0: 659, dur: 0.14, gain: 0.045, verb: 0.25 });
    this._tone({ f0: 880, dur: 0.2, gain: 0.04, when: 0.07, verb: 0.25 });
  }

  pagePickup() {
    if (!this.ctx) return;
    // Dry paper lifted off stone: a sweep with crinkle grains.
    this._noise({
      dur: 0.34, gain: 0.09, type: 'bandpass', f0: 750, f1: 2600, q: 0.9,
      attack: 0.03, verb: 0.2,
    });
    for (let i = 0; i < 6; i++) {
      this._noise({
        dur: rand(0.02, 0.05), gain: rand(0.02, 0.05), type: 'highpass',
        f0: 3000, when: rand(0, 0.26), pan: rand(-0.15, 0.15),
      });
    }
  }

  keyPickup() {
    if (!this.ctx) return;
    // Iron key off concrete: scrape, then the ring of the bow.
    this._noise({ dur: 0.08, gain: 0.05, type: 'bandpass', f0: 2600, q: 2 });
    for (let i = 0; i < 3; i++) {
      const when = 0.03 + i * rand(0.05, 0.09);
      for (const [f, g] of [[3180, 0.035], [4270, 0.022], [5610, 0.012]]) {
        this._tone({
          f0: f * rand(0.97, 1.03), dur: rand(0.12, 0.3), gain: g * (1 - i * 0.25),
          when, pan: rand(-0.1, 0.1), verb: 0.4,
        });
      }
    }
  }

  doorCreak() {
    if (!this.ctx) return;
    const dur = rand(0.9, 1.4);
    const f0 = rand(85, 120);
    // Slow pitch bend through a resonant band = tortured wood + hinge.
    this._tone({
      type: 'sawtooth', f0, f1: f0 * rand(1.5, 1.9), dur, gain: 0.035,
      attack: dur * 0.3, sustain: true, release: dur * 0.35,
      filterType: 'bandpass', filterFreq: 620, filterFreqEnd: 1450, q: 11,
      verb: 0.45,
    });
    this._tone({
      type: 'sawtooth', f0: f0 * 2.02, f1: f0 * 3.1, dur: dur * 0.9,
      gain: 0.012, attack: dur * 0.35, sustain: true, release: dur * 0.3,
      filterType: 'bandpass', filterFreq: 1100, filterFreqEnd: 2100, q: 13,
      verb: 0.45,
    });
    this._noise({ // wood grain groan
      dur, gain: 0.018, type: 'bandpass', f0: 300, f1: 520, q: 3,
      attack: dur * 0.3, sustain: true, release: dur * 0.3, verb: 0.3,
    });
    this._tone({ // hinge squeak, barely
      f0: rand(1650, 1950), f1: rand(1400, 1600), dur: dur * 0.6,
      gain: 0.006, attack: dur * 0.25, when: dur * 0.2, verb: 0.4,
    });
  }

  lockedRattle() {
    if (!this.ctx) return;
    // Handle worked twice against a lock that will not give.
    for (let i = 0; i < 3; i++) {
      const when = i * rand(0.13, 0.18);
      this._noise({
        dur: 0.05, gain: 0.09, type: 'bandpass', f0: 2100, q: 2.5, when, verb: 0.3,
      });
      this._tone({ f0: rand(1400, 1700), dur: 0.09, gain: 0.025, when, verb: 0.35 });
      this._tone({ f0: 92, f1: 58, dur: 0.1, gain: 0.1, when: when + 0.01 }); // door shudders
    }
  }

  leverPull() {
    if (!this.ctx) return;
    // Ratchet teeth, then the frame takes the strain and clunks home.
    for (let i = 0; i < 7; i++) {
      this._noise({
        dur: 0.03, gain: 0.05 + i * 0.008, type: 'bandpass',
        f0: rand(1300, 1900), q: 3, when: i * 0.075, verb: 0.3,
      });
    }
    const at = 0.58;
    this._tone({ f0: 84, f1: 36, dur: 0.4, gain: 0.34, attack: 0.003, when: at, verb: 0.3 });
    this._noise({ dur: 0.12, gain: 0.16, type: 'lowpass', f0: 650, when: at, verb: 0.3 });
    for (const [f, g] of [[523, 0.05], [1046, 0.03], [1568, 0.018]]) {
      this._tone({ f0: f * rand(0.99, 1.01), dur: 0.5, gain: g, when: at, verb: 0.5 });
    }
    this._noise({ // spring singing after
      dur: 0.35, gain: 0.014, type: 'bandpass', f0: 2900, f1: 2400, q: 14,
      when: at + 0.05, attack: 0.02, verb: 0.5,
    });
  }

  fuseInsert() {
    if (!this.ctx) return;
    this._noise({ dur: 0.05, gain: 0.07, type: 'bandpass', f0: 1700, q: 2 }); // scrape in
    this._noise({ dur: 0.03, gain: 0.11, type: 'bandpass', f0: 2400, q: 3, when: 0.09 }); // seat click
    this._tone({ f0: 210, f1: 140, dur: 0.08, gain: 0.05, when: 0.09 });
    for (let i = 0; i < 5; i++) { // contact spark
      this._noise({
        dur: rand(0.01, 0.035), gain: rand(0.02, 0.055), type: 'highpass',
        f0: 4200, when: 0.12 + i * rand(0.02, 0.06), pan: rand(-0.15, 0.15),
      });
    }
    this._tone({ f0: 50, dur: 0.35, gain: 0.03, attack: 0.02, when: 0.14 }); // hum blip
  }

  flashlightClick() {
    if (!this.ctx) return;
    this._noise({ dur: 0.025, gain: 0.09, type: 'highpass', f0: 2200, attack: 0.001 });
    this._tone({ f0: 1250, f1: 900, dur: 0.035, gain: 0.03, attack: 0.001 });
    this._noise({ dur: 0.02, gain: 0.04, type: 'bandpass', f0: 1500, q: 2, when: 0.035 });
  }

  uiClick() {
    if (!this.ctx) return;
    this._tone({ f0: 740, f1: 660, dur: 0.07, gain: 0.045, attack: 0.002, verb: 0.15 });
    this._noise({ dur: 0.02, gain: 0.025, type: 'highpass', f0: 3000 });
  }

  uiHover() {
    if (!this.ctx) return;
    const nowMs = performance.now();
    if (nowMs - this._lastHover < 70) return;
    this._lastHover = nowMs;
    this._tone({ f0: 980, dur: 0.045, gain: 0.014, attack: 0.004 });
  }

  // ------------------------------------------------------------ sanity/end
  sanityDrone(level01) {
    this._sanity = clamp01(level01);
    if (!this.ctx) return;
    const s = this._sanity;
    if (s <= 0.02) { this._stopLayer('sanity', 1.4); return; }

    let layer = this._layers.get('sanity');
    if (!layer) {
      layer = this._newLayer('sanity');
      const out = this._layerGain(layer, 0.0001, 0.8);
      // Detuned shimmer: pairs beating slowly against each other.
      for (const [freq, g, lfoRate] of [
        [220, 0.4, 0.17], [226.5, 0.34, 0.23], [440.8, 0.2, 0.31], [659.3, 0.1, 0.13],
      ]) {
        const o = this._osc(layer, 'sine', freq, rand(-5, 5));
        const og = this.ctx.createGain(); og.gain.value = g;
        this._lfo(layer, lfoRate, g * 0.55, og.gain, g);
        o.connect(og).connect(out);
        layer.nodes.push(og);
        this._lfo(layer, rand(0.05, 0.11), 9, o.detune, o.detune.value);
      }
      // Reversed-feel swells: slow rise, sudden absence.
      const swell = () => {
        if (!this._layers.has('sanity') || !this.ctx || this._sanity <= 0.15) {
          if (this._layers.has('sanity')) this._later(swell, 3000);
          return;
        }
        const base = pick([196, 220, 261.6, 293.7]);
        this._tone({
          f0: base, f1: base * rand(1.18, 1.34), dur: rand(1.6, 2.4),
          gain: 0.012 + this._sanity * 0.035, attack: 1.5,
          pan: rand(-0.7, 0.7), verb: 0.9,
        });
        this._later(swell, rand(3800, 7500));
      };
      this._later(swell, rand(1500, 3000));
    }
    layer.gain.gain.setTargetAtTime(
      0.0001 + Math.pow(s, 1.5) * 0.055, this._now(), 0.8);
  }

  endingSting(kind) {
    if (!this.ctx) return;
    if (kind === 'dawn') {
      // Warm major pad, add9. The first kind sound in the game.
      const notes = [130.81, 196, 261.63, 329.63, 392, 587.33];
      notes.forEach((f, i) => {
        this._tone({
          type: 'triangle', f0: f, dur: 7, gain: 0.055 - i * 0.005,
          attack: 1.6, when: i * 0.22, sustain: true, release: 3.2,
          filterType: 'lowpass', filterFreq: 900, filterFreqEnd: 2400, verb: 0.8,
        });
        this._tone({
          f0: f * 2, dur: 6, gain: 0.012, attack: 2, when: i * 0.22 + 0.1,
          sustain: true, release: 3, verb: 0.9,
        });
      });
      // First birds, very far, not caring about any of this.
      for (let i = 0; i < 5; i++) {
        const base = rand(2600, 3400);
        this._tone({
          f0: base, f1: base * rand(1.15, 1.35), dur: 0.16, gain: 0.008,
          attack: 0.03, when: 2.2 + i * rand(0.5, 1.1), pan: rand(-0.8, 0.8), verb: 0.7,
        });
      }
    } else if (kind === 'passenger') {
      // Music-box arpeggio that never resolves — and never stops.
      // Each repeat detunes a little further, like a memory wearing out.
      const pattern = [440, 659.25, 523.25, 493.88, 440, 349.23, 523.25, 415.3];
      let repeat = 0;
      const playBar = () => {
        if (!this.ctx || !this._layers.has('endingLoop')) return;
        const drift = Math.min(38, repeat * 3); // cents, growing wrong
        pattern.forEach((f, i) => {
          const when = i * 0.46;
          this._tone({
            f0: f, dur: 1.5, gain: 0.075, attack: 0.002, when,
            detune: drift + rand(-4, 4), pan: Math.sin(i * 1.3) * 0.35, verb: 0.9,
          });
          this._tone({ // music-box tine harmonic
            f0: f * 3.98, dur: 0.4, gain: 0.014, attack: 0.001, when,
            detune: drift, verb: 0.9,
          });
        });
        // A low note that promises a resolution it never delivers.
        this._tone({
          f0: 110, dur: 3.6, gain: 0.045, attack: 0.4, sustain: true,
          release: 1.4, detune: drift * 0.6, verb: 0.8,
        });
        repeat++;
        this._later(playBar, pattern.length * 460 + 700);
      };
      const layer = this._newLayer('endingLoop'); // marker; stopAll ends it
      layer.gain = null;
      playBar();
    } else { // 'signalman'
      // One lamp bell. Then the drone. Then the platform, forever.
      const base = 587.33;
      for (const [mult, g, d] of [[1, 0.14, 4.5], [2.74, 0.06, 2.6], [5.43, 0.025, 1.3], [0.5, 0.05, 5]]) {
        this._tone({ f0: base * mult, dur: d, gain: g, attack: 0.002, verb: 1.0, echo: 0.5 });
      }
      this._noise({ dur: 0.03, gain: 0.05, type: 'bandpass', f0: 3200, q: 2, verb: 0.6 });
      // Chain settling after the bell.
      for (let i = 0; i < 5; i++) {
        this._tone({
          f0: rand(2800, 5000), dur: rand(0.06, 0.14), gain: 0.012,
          when: 0.25 + i * rand(0.05, 0.12), pan: rand(-0.2, 0.2), verb: 0.7,
        });
      }
      this._tone({ f0: 48, dur: 6.5, gain: 0.055, attack: 1.4, sustain: true, release: 2.5, when: 0.4 });
      this._tone({ f0: 72.4, dur: 6.5, gain: 0.03, attack: 1.8, sustain: true, release: 2.5, when: 0.4 });
      this._later(() => { if (this.ctx) this._crow(); }, 3400);
    }
  }

  // ------------------------------------------------- narration bed (v1.1)
  // Procedural layer under the spoken intro/ending narration. The main
  // ambience (wind/drone/rain) already runs beneath the intro; this adds
  // a sub-drone you feel in your chest plus one-shot cues between lines.
  // All methods are safe no-ops before init().

  narrationBedStart() {
    if (!this.ctx || this._layers.has('narrationBed')) return;
    const ctx = this.ctx;
    const layer = this._newLayer('narrationBed');
    const out = this._layerGain(layer, 1, 2.2);
    const mk = (freq, gain, detune = 0) => {
      const o = this._osc(layer, 'sine', freq, detune);
      const g = ctx.createGain(); g.gain.value = gain;
      o.connect(g).connect(out);
      layer.nodes.push(g);
      return g;
    };
    const g1 = mk(41, 0.05);          // sub root — felt more than heard
    mk(61.7, 0.028, 5);               // fifth, a hair sharp: never settles
    mk(82.4, 0.012, -7);
    this._lfo(layer, 0.045, 0.018, g1.gain, 0.05); // slow breathing swell
    // A whisper of rain close to the ear, under the voice.
    const src = this._loopNoise(layer, this._noiseBuf, 0.85);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 3400;
    const rainG = ctx.createGain(); rainG.gain.value = 0.006;
    this._lfo(layer, 0.07, 0.0025, rainG.gain, 0.006);
    src.connect(hp).connect(rainG).connect(out);
    layer.nodes.push(hp, rainG);
  }

  narrationBedStop(fade = 1.4) {
    this._stopLayer('narrationBed', fade);
  }

  /** One distant station bell. Wrong note, long tail, far platform. */
  distantBell() {
    if (!this.ctx) return;
    const base = rand(392, 415); // around G#4 — never quite in tune
    const pan = rand(-0.55, 0.55);
    for (const [mult, g, d] of [[1, 0.055, 4.2], [2.02, 0.028, 2.8], [2.74, 0.02, 2.0], [3.76, 0.01, 1.1], [0.5, 0.02, 4.6]]) {
      this._tone({
        f0: base * mult, dur: d, gain: g, attack: 0.003, pan,
        verb: 1.0, echo: 0.55,
      });
    }
    this._noise({ // clapper tick
      dur: 0.025, gain: 0.018, type: 'bandpass', f0: 2900, q: 2, pan, verb: 0.6,
    });
  }

  /** A breath between lines. No words. Too close, then gone. */
  whisperBreath() {
    if (!this.ctx) return;
    const pan = rand(-0.65, 0.65);
    // Inhale: band sweeping up. Exhale: band falling, longer, softer.
    this._noise({
      dur: 0.55, gain: 0.028, type: 'bandpass', f0: 700, f1: 1650, q: 1.1,
      attack: 0.34, pan, verb: 0.45,
    });
    this._noise({
      dur: 0.95, gain: 0.02, type: 'bandpass', f0: 1500, f1: 620, q: 1.0,
      attack: 0.28, when: 0.62, pan: pan * 0.6, verb: 0.5,
    });
  }

  /** Heartbeat that grows under the final line: slow, then not slow. */
  heartbeatSwell(beats = 5) {
    if (!this.ctx) return;
    let when = 0.05;
    let gap = 0.92;
    for (let i = 0; i < beats; i++) {
      const k = beats <= 1 ? 1 : i / (beats - 1);
      const vol = 0.1 + k * 0.3;
      this._thump(when, vol);
      this._thump(when + Math.min(0.19, gap * 0.32), vol * 0.62);
      when += gap;
      gap = Math.max(0.52, gap * 0.88);
    }
  }

  // ------------------------------------------------------------------- stop
  stopAll() {
    for (const id of this._timers) clearTimeout(id);
    this._timers.clear();
    for (const id of this._intervals) clearInterval(id);
    this._intervals.clear();
    this._beatTimer = null;

    for (const name of [...this._layers.keys()]) this._stopLayer(name, 0.12);
    // _stopLayer queued its own cleanup timers; let those run, but stop
    // every one-shot (including far-future train notes) right now.
    for (const src of [...this._live]) {
      try { src.stop(); } catch (e) {}
    }
    this._live.clear();

    this._ambienceOn = false;
    this._trainIdleOn = false;
    this._powerOn = false;
    this._danger = 0;
    this._sanity = 0;
    this._ghost = { dread: 0, proximity: 0, looking01: 0, hiding: false, active: false };
    this._ghostAt = -Infinity;
    this._ghostWatchdog = null;
    this._duck = 1;
  }
}

export default GameAudio;
