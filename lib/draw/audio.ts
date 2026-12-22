"use client";

import type { SoundId, SpinSoundId } from "./types";

/** Christmas jingle and party effects. Audio starts on the first user gesture. */
const TRACK_URL = "/music/christmas.mp3";
const TRACK_KEY = "__track";

class EngineAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private progress = 0;
  private muted = false;
  private spinMode: SpinSoundId = "track";
  private altBus: GainNode | null = null;
  private altTimer: ReturnType<typeof setInterval> | null = null;
  private altOffTimer: ReturnType<typeof setTimeout> | null = null;
  private altNext = 0;
  /** bus for one-shot effects: dry + a synthetic room reverb, which is what makes them sound real */
  private fx: GainNode | null = null;
  private room: AudioBuffer | null = null;
  private cueGain: GainNode | null = null;
  private cueEffects: GainNode | null = null;
  private disposed = false;

  constructor(private readonly isolated = false) {}

  createPreview(volume: number) {
    const preview = new EngineAudio(true);
    preview.setVolume(volume || 0.8);
    preview.customRaw = new Map(this.customRaw);
    preview.custom = new Map(this.custom);
    preview.ensure();
    return preview;
  }

  dispose() {
    this.disposed = true;
    if (this.altTimer) clearInterval(this.altTimer);
    if (this.altOffTimer) clearTimeout(this.altOffTimer);
    void this.ctx?.close().catch(() => {});
  }

  private createEffects(output: GainNode) {
    const ctx = this.ctx!;
    const input = ctx.createGain();
    const verb = ctx.createConvolver();
    verb.buffer = this.room;
    const wet = ctx.createGain();
    wet.gain.value = 0.32;
    input.connect(output);
    input.connect(verb).connect(wet).connect(output);
    return input;
  }

  private get effectsOutput() {
    return this.cueEffects ?? this.fx!;
  }
  /** the user's own sound files, per cue (raw bytes until the AudioContext exists) */
  private customRaw = new Map<string, ArrayBuffer>();
  private custom = new Map<string, AudioBuffer>();
  private customLoop: AudioBufferSourceNode | null = null;
  private customLoopGain: GainNode | null = null;
  /** the user's own loop speeds up during the draw; the built-in song keeps its tempo */
  private loopFollowsProgress = false;
  private trackRequested = false;
  private volume = 0.8;

  get ready() {
    return this.ctx !== null && this.ctx.state === "running";
  }

  /** Call from a click / keydown handler. Safe to call repeatedly. */
  ensure() {
    if (this.disposed) return;
    try {
      if (!this.ctx) {
        const Ctor =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (!Ctor) return;
        // a hot reload during development makes a fresh engine; close the old
        // engine's context first, or the browser runs out of audio contexts
        const g = globalThis as { __luckyDrawAudio?: AudioContext };
        const ctx = new Ctor();
        if (!this.isolated) {
          void g.__luckyDrawAudio?.close().catch(() => {});
          g.__luckyDrawAudio = ctx;
        }
        this.ctx = ctx;
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.ratio.value = 6;
        comp.attack.value = 0.003;
        comp.release.value = 0.2;
        this.master = ctx.createGain();
        this.master.gain.value = this.muted ? 0 : this.volume;
        this.master.connect(comp).connect(ctx.destination);

        this.noise = makeNoise(ctx, 3);

        this.room = makeRoom(ctx, 2.4);
        this.fx = this.createEffects(this.master);
        for (const key of this.customRaw.keys()) {
          if (!this.custom.has(key)) this.decodeCustom(key);
        }
        if (!this.customRaw.has(TRACK_KEY)) this.loadTrack();
      }
      if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => {});
    } catch (err) {
      // audio is optional — the show goes on, but say why it is silent
      console.warn("[lucky-draw] audio unavailable:", err);
    }
  }

  setMuted(m: boolean) {
    this.muted = m;
    this.applyVolume();
  }

  setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    this.applyVolume();
  }

  private applyVolume() {
    if (!this.ctx || !this.master) return;
    this.master.gain.setTargetAtTime(
      this.muted ? 0 : this.volume,
      this.ctx.currentTime,
      0.05,
    );
  }

  setProgress(progress: number) {
    this.progress = Math.min(1, Math.max(0, progress));
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const load = this.progress;
    if (this.loopFollowsProgress)
      this.customLoop?.playbackRate.setTargetAtTime(0.9 + load * 0.35, t, 0.05);
  }

  /** Mechanical clunk when an odometer slot locks. */
  clunk(delay = 0) {
    this.ensure();
    const ctx = this.ctx;
    if (!ctx || !this.noise || !this.master) return;
    const t = ctx.currentTime + Math.max(0, delay);
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 1800;
    f.Q.value = 3;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.7, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random() * 2, 0.1);
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.setValueAtTime(180, t);
    o.frequency.exponentialRampToValueAtTime(70, t + 0.12);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.6, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    o.connect(og).connect(this.master);
    o.start(t);
    o.stop(t + 0.15);
  }

  /**
   * Bright bell chime (replaces the old horn).
   * "win": a rising four-note arpeggio that blooms into a chord — the reveal.
   * "confirm": a short two-note "ding-ding" — a winner is saved.
   */
  chime(delay = 0, kind: "win" | "confirm" = "win") {
    this.ensure();
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime + Math.max(0, delay);

    // one struck bell: fundamental + inharmonic partials, each with its own decay
    const bell = (freq: number, t: number, peak: number, ring: number) => {
      const out = ctx.createGain();
      out.gain.value = peak;
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 300;
      out.connect(hp).connect(this.effectsOutput);
      const partials: [number, number, number][] = [
        // ratio, level, decay (s)
        [1, 1, ring],
        [2.01, 0.42, ring * 0.6],
        [3.01, 0.2, ring * 0.4],
        [4.17, 0.12, ring * 0.25],
        [5.43, 0.07, ring * 0.18],
      ];
      for (const [ratio, level, decay] of partials) {
        const o = ctx.createOscillator();
        o.type = "sine";
        o.frequency.value = freq * ratio;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(level, t + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
        o.connect(g).connect(out);
        o.start(t);
        o.stop(t + decay + 0.05);
      }
    };

    if (kind === "confirm") {
      bell(1046.5, t0, 0.16, 1.1); // C6
      bell(1568, t0 + 0.13, 0.16, 1.6); // G6
      return;
    }
    const notes = [783.99, 1046.5, 1318.5, 1568]; // G5 C6 E6 G6
    notes.forEach((f, i) => bell(f, t0 + i * 0.085, 0.13, 1.4));
    // final shimmering chord
    const tc = t0 + notes.length * 0.085 + 0.05;
    for (const f of [1046.5, 1318.5, 1568, 2093]) bell(f, tc, 0.09, 2.4);
  }

  /**
   * Play one of the one-shot effects. `big` makes crowd sounds last longer.
   */
  play(id: SoundId, delay = 0, big = false, cue = "") {
    this.ensure();
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const now = ctx.currentTime;
    const previous = this.cueGain;
    if (previous) {
      previous.gain.setTargetAtTime(0, now, 0.015);
      setTimeout(() => previous.disconnect(), 100);
    }
    this.cueGain = null;
    if (id === "none") return;
    this.cueGain = ctx.createGain();
    this.cueGain.connect(this.master);
    this.cueEffects = id === "custom" ? null : this.createEffects(this.cueGain);
    const crowd = big ? 3.4 : 2.2;
    switch (id) {
      case "chime":
        this.chime(delay, "win");
        this.cheer(delay, crowd);
        break;
      case "cymbal":
        this.cymbal(delay);
        this.cheer(delay + 0.15, crowd);
        break;
      case "sparkle":
        this.sparkle(delay);
        break;
      case "applause":
        this.applause(delay, crowd + 1);
        break;
      case "cheer":
        this.cheer(delay, crowd + 0.6);
        break;
      case "ding":
        this.chime(delay, "confirm");
        break;
      case "custom":
        this.playCustom(cue, delay);
        break;
    }
    this.cueEffects = null;
  }

  /** Prepare the built-in song before the first gesture unlocks playback. */
  loadTrack() {
    if (this.disposed || this.trackRequested || typeof fetch === "undefined") return;
    this.trackRequested = true;
    fetch(TRACK_URL)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
      .then(async (data) => {
        let decoded: AudioBuffer | undefined;
        if (typeof OfflineAudioContext !== "undefined") {
          try {
            const decoder = new OfflineAudioContext(1, 1, 48000);
            decoded = await decoder.decodeAudioData(data.slice(0));
          } catch {
            // The live AudioContext can try decoding when it is available.
          }
        }
        this.setCustom(TRACK_KEY, data, decoded);
      })
      .catch((err) => {
        this.trackRequested = false;
        console.warn("[lucky-draw] spin song not loaded:", err);
      });
  }

  /* --------------------------- the user's own files --------------------------- */

  /** Register (or clear, with null) the user's own sound file for a cue. */
  async decodeFile(data: ArrayBuffer) {
    this.ensure();
    if (!this.ctx) throw new Error("Audio unavailable");
    return this.ctx.decodeAudioData(data.slice(0));
  }

  setCustom(cue: string, data: ArrayBuffer | null, decoded?: AudioBuffer) {
    if (this.disposed) return;
    this.custom.delete(cue);
    this.customRaw.delete(cue);
    if (!data) return;
    this.customRaw.set(cue, data);
    if (decoded) this.custom.set(cue, decoded);
    else if (this.ctx) this.decodeCustom(cue);
  }

  private decodeCustom(cue: string) {
    const ctx = this.ctx;
    const raw = this.customRaw.get(cue);
    if (!ctx || !raw) return;
    ctx
      .decodeAudioData(raw.slice(0))
      .then((buf) => {
        if (this.customRaw.get(cue) === raw) this.custom.set(cue, buf);
      })
      .catch(() => {
        /* not an audio file the browser can read */
      });
  }

  private playCustom(cue: string, delay = 0) {
    this.ensure();
    const ctx = this.ctx;
    const buf = this.custom.get(cue);
    if (!ctx || !buf || !this.master) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.cueGain ?? this.master); // a recording already has its own room
    src.start(ctx.currentTime + Math.max(0, delay));
  }

  /* ---------------------- sound while the names spin ---------------------- */

  /** Start the spinning sound; its pace follows setProgress(). */
  spinStart(mode: SpinSoundId): void {
    this.ensure();
    this.spinStop(0.04);
    this.spinMode = mode;
    if (mode === "none") return;
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    if (mode === "custom" || mode === "track") {
      const buf = this.custom.get(mode === "track" ? TRACK_KEY : "spin");
      if (!buf) {
        this.loadTrack();
        return this.spinStart("drumroll");
      }
      this.loopFollowsProgress = mode === "custom";
      const src = ctx.createBufferSource();
      src.buffer = buf;
      // The song plays once, through the reveal. It never loops; spinStop() fades it out on confirm.
      src.loop = mode === "custom";
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(1, ctx.currentTime + 0.08);
      src.connect(g).connect(this.master);
      src.start(); // from the top every draw
      src.onended = () => {
        src.disconnect();
        g.disconnect();
        if (this.customLoop === src) {
          this.customLoop = null;
          this.customLoopGain = null;
        }
      };
      this.customLoop = src;
      this.customLoopGain = g;
      return;
    }
    if (this.altOffTimer) {
      clearTimeout(this.altOffTimer);
      this.altOffTimer = null;
    }
    if (!this.altBus) {
      this.altBus = ctx.createGain();
      this.altBus.connect(this.fx!);
    }
    const now = ctx.currentTime;
    this.altBus.gain.cancelScheduledValues(now);
    this.altBus.gain.setTargetAtTime(1, now, 0.03);
    if (this.altTimer) return;
    this.altNext = now + 0.02;
    this.altTimer = setInterval(() => this.scheduleAlt(), 25);
  }

  /**
   * The draw has ended. The built-in song keeps playing through the reveal until
   * it ends or the result is confirmed (spinStop); other spinning sounds fade out now.
   */
  spinFinish(fade = 0.15) {
    if (this.spinMode === "track" && this.customLoop) return;
    this.spinStop(fade);
  }

  /** Fade the spinning sound out. */
  spinStop(fade = 1.2) {
    const ctx = this.ctx;
    if (ctx && this.customLoop && this.customLoopGain) {
      const now = ctx.currentTime;
      this.customLoopGain.gain.cancelScheduledValues(now);
      this.customLoopGain.gain.setTargetAtTime(0, now, fade / 4);
      this.customLoop.stop(now + fade);
      this.customLoop = null;
      this.customLoopGain = null;
    }
    if (!ctx || !this.altBus || !this.altTimer) return;
    const now = ctx.currentTime;
    this.altBus.gain.cancelScheduledValues(now);
    this.altBus.gain.setTargetAtTime(0, now, Math.min(fade, 0.6) / 4);
    if (this.altOffTimer) clearTimeout(this.altOffTimer);
    this.altOffTimer = setTimeout(
      () => {
        if (this.altTimer) clearInterval(this.altTimer);
        this.altTimer = null;
        this.altOffTimer = null;
      },
      Math.min(fade, 0.6) * 1000 + 100,
    );
  }

  private scheduleAlt() {
    const ctx = this.ctx;
    if (!ctx || !this.noise || !this.altBus) return;
    const horizon = ctx.currentTime + 0.12;
    if (this.altNext < ctx.currentTime - 0.2)
      this.altNext = ctx.currentTime + 0.01;
    while (this.altNext < horizon) {
      const load = this.progress;
      const t = this.altNext;
      if (this.spinMode === "drumroll") {
        // snare roll: faster and louder as the lights climb
        const src = ctx.createBufferSource();
        src.buffer = this.noise;
        const f = ctx.createBiquadFilter();
        f.type = "bandpass";
        f.frequency.value = 1900 + Math.random() * 500;
        f.Q.value = 0.9;
        const g = ctx.createGain();
        const peak = (0.08 + load * 0.32) * (0.8 + Math.random() * 0.4);
        g.gain.setValueAtTime(peak, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
        src.connect(f).connect(g).connect(this.altBus);
        src.start(t, Math.random() * 2.5, 0.08);
        this.altNext += 1 / (9 + load * 17);
      } else {
        // prize-wheel ticker: a pointer clicking over pegs
        const o = ctx.createOscillator();
        o.type = "square";
        o.frequency.value = 2400 + Math.random() * 200;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.12, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.018);
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = 1200;
        o.connect(hp).connect(g).connect(this.altBus);
        o.start(t);
        o.stop(t + 0.03);
        this.altNext += 1 / (3 + load * 20);
      }
    }
  }

  /** Kick + snare hit into a long crash cymbal — the "ta-da!" of a drum kit. */
  cymbal(delay = 0) {
    this.ensure();
    const ctx = this.ctx;
    if (!ctx || !this.noise || !this.master) return;
    const t = ctx.currentTime + Math.max(0, delay);
    // kick: beater click + a fast, short pitch drop (a long drop sounds like a toy)
    const click = ctx.createBufferSource();
    click.buffer = this.noise;
    const ch = ctx.createBiquadFilter();
    ch.type = "highpass";
    ch.frequency.value = 2500;
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.5, t);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.012);
    click.connect(ch).connect(cg).connect(this.effectsOutput);
    click.start(t, Math.random() * 2, 0.02);
    const k = ctx.createOscillator();
    k.frequency.setValueAtTime(95, t);
    k.frequency.exponentialRampToValueAtTime(52, t + 0.06);
    const kg = ctx.createGain();
    kg.gain.setValueAtTime(0.0001, t);
    kg.gain.exponentialRampToValueAtTime(0.9, t + 0.003);
    kg.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    k.connect(kg).connect(this.effectsOutput);
    k.start(t);
    k.stop(t + 0.32);
    // snare body
    const sn = ctx.createBufferSource();
    sn.buffer = this.noise;
    const sf = ctx.createBiquadFilter();
    sf.type = "bandpass";
    sf.frequency.value = 2200;
    sf.Q.value = 0.8;
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.7, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    sn.connect(sf).connect(sg).connect(this.effectsOutput);
    sn.start(t, Math.random() * 2, 0.22);
    // crash: bright noise + clangy square partials, long shimmering tail
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(0.55, t + 0.01);
    out.gain.exponentialRampToValueAtTime(0.12, t + 0.5);
    out.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 5000;
    out.connect(hp).connect(this.effectsOutput);
    const cn = ctx.createBufferSource();
    cn.buffer = this.noise;
    cn.connect(out);
    cn.start(t, Math.random() * 0.1, 2.9);
    for (const f of [263, 400, 421, 474, 587, 845]) {
      const o = ctx.createOscillator();
      o.type = "square";
      o.frequency.value = f * 4.2;
      const og = ctx.createGain();
      og.gain.value = 0.06;
      o.connect(og).connect(out);
      o.start(t);
      o.stop(t + 2.9);
    }
  }

  /** A shower of tiny rising pings over a soft major chord — "magic" reveal. */
  sparkle(delay = 0) {
    this.ensure();
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime + Math.max(0, delay);
    const scale = [
      1046.5, 1174.7, 1318.5, 1568, 1760, 2093, 2349, 2637, 3136, 3520,
    ];
    for (let i = 0; i < 22; i++) {
      const t = t0 + i * 0.045 + Math.random() * 0.02;
      const step = Math.min(
        scale.length - 1,
        Math.floor((i / 22) * scale.length + Math.random() * 2),
      );
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = scale[step];
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.07, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      o.connect(g).connect(this.effectsOutput);
      o.start(t);
      o.stop(t + 0.4);
    }
    // warm pad underneath
    const tp = t0 + 0.1;
    for (const f of [523.25, 659.25, 783.99, 1046.5]) {
      const o = ctx.createOscillator();
      o.type = "triangle";
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, tp);
      g.gain.exponentialRampToValueAtTime(0.06, tp + 0.25);
      g.gain.exponentialRampToValueAtTime(0.0001, tp + 2.2);
      o.connect(g).connect(this.effectsOutput);
      o.start(tp);
      o.stop(tp + 2.3);
    }
  }

  /** Hand-clap applause: many short filtered noise bursts, plus whistles. */
  applause(delay = 0, dur = 3.4) {
    this.ensure();
    const ctx = this.ctx;
    if (!ctx || !this.noise || !this.master) return;
    const t0 = ctx.currentTime + Math.max(0, delay);
    const claps = Math.round(dur * 70);
    for (let i = 0; i < claps; i++) {
      const at = Math.random() * dur;
      // swell in, hold, fade out
      const env =
        Math.min(1, at / 0.4) * Math.min(1, (dur - at) / (dur * 0.45));
      const t = t0 + at;
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const f = ctx.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = 900 + Math.random() * 1600;
      f.Q.value = 1.2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.05 + 0.25 * env, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
      src.connect(f).connect(g).connect(this.effectsOutput);
      src.start(t, Math.random() * 2.5, 0.07);
    }
    this.cheer(delay + 0.2, dur * 0.8);
  }

  /**
   * Crowd cheer: many "voices", each a noise band shaped by vowel formants
   * with its own rise and fall, so it sounds like a room of people rather than hiss.
   */
  cheer(delay = 0, dur = 3.2) {
    this.ensure();
    const ctx = this.ctx;
    if (!ctx || !this.noise || !this.fx) return;
    const t = ctx.currentTime + Math.max(0, delay);
    const crowd = ctx.createGain();
    crowd.gain.setValueAtTime(0.0001, t);
    crowd.gain.exponentialRampToValueAtTime(0.9, t + 0.4);
    crowd.gain.setValueAtTime(0.9, t + dur * 0.5);
    crowd.gain.exponentialRampToValueAtTime(0.001, t + dur);
    crowd.connect(this.effectsOutput);
    // vowel formant pairs (F1, F2): "ah", "eh", "oh", "ay", "ee"
    const vowels = [
      [750, 1200],
      [600, 1800],
      [500, 900],
      [650, 1500],
      [350, 2200],
    ];
    for (let v = 0; v < 10; v++) {
      const [f1, f2] = vowels[v % vowels.length];
      const shift = 0.85 + Math.random() * 0.5; // different voices
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const voice = ctx.createGain();
      voice.gain.value = 0;
      for (const [f, q, lvl] of [
        [f1 * shift, 6, 1],
        [f2 * shift, 8, 0.6],
      ]) {
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = f;
        bp.Q.value = q;
        const g = ctx.createGain();
        g.gain.value = lvl;
        src.connect(bp).connect(g).connect(voice);
      }
      // each voice shouts in its own bursts
      let at = t + Math.random() * 0.3;
      while (at < t + dur) {
        const len = 0.25 + Math.random() * 0.7;
        const peak = 0.25 + Math.random() * 0.45;
        voice.gain.setTargetAtTime(peak, at, 0.05);
        voice.gain.setTargetAtTime(peak * 0.35, at + len, 0.12);
        at += len + Math.random() * 0.25;
      }
      const pan = ctx.createStereoPanner();
      pan.pan.value = Math.random() * 1.6 - 0.8;
      voice.connect(pan).connect(crowd);
      src.start(t, Math.random() * 2);
      src.stop(t + dur + 0.1);
    }
    // a bed of general noise so the gaps never go silent
    const bed = ctx.createBufferSource();
    bed.buffer = this.noise;
    bed.loop = true;
    const bf = ctx.createBiquadFilter();
    bf.type = "bandpass";
    bf.frequency.value = 1100;
    bf.Q.value = 0.5;
    const bg = ctx.createGain();
    bg.gain.value = 0.12;
    bed.connect(bf).connect(bg).connect(crowd);
    bed.start(t, Math.random() * 2);
    bed.stop(t + dur + 0.1);

    // one finger whistle with a natural wobble
    const wt = t + 0.4 + Math.random() * 0.5;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(2300, wt);
    o.frequency.linearRampToValueAtTime(2900, wt + 0.18);
    o.frequency.linearRampToValueAtTime(2600, wt + 0.7);
    const vib = ctx.createOscillator();
    vib.frequency.value = 6;
    const vibG = ctx.createGain();
    vibG.gain.value = 25;
    vib.connect(vibG).connect(o.frequency);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, wt);
    og.gain.exponentialRampToValueAtTime(0.045, wt + 0.06);
    og.gain.setValueAtTime(0.045, wt + 0.55);
    og.gain.exponentialRampToValueAtTime(0.0001, wt + 0.75);
    o.connect(og).connect(this.effectsOutput);
    o.start(wt);
    vib.start(wt);
    o.stop(wt + 0.8);
    vib.stop(wt + 0.8);
  }
}

/** synthetic room impulse: decaying stereo noise that darkens as it fades */
function makeRoom(ctx: AudioContext, seconds: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * seconds);
  const buf = ctx.createBuffer(2, len, sr);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const k = 0.15 + 0.8 * Math.exp(-t * 2.2); // brightness falls over time
      lp += k * (Math.random() * 2 - 1 - lp);
      const early = t < 0.012 ? 0 : 1; // a short pre-delay
      d[i] = lp * Math.exp(-t * (6.9 / seconds)) * early;
    }
  }
  return buf;
}

function makeNoise(ctx: AudioContext, seconds: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const buf = ctx.createBuffer(1, Math.floor(sr * seconds), sr);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

export const engine = new EngineAudio();
