// WebAudio SFX, no files; created only after first user gesture.

export function createAudio() {
  let ctx = null;
  let master = null;
  let ambienceNodes = null;
  let muted = false;
  let noiseBuf = null;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.9;
      master.connect(ctx.destination);
      const len = ctx.sampleRate;
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    } catch {
      ctx = null;
    }
    return ctx;
  }

  function tone(freq, dur, type, vol, slideTo) {
    const c = ensure();
    if (!c || muted) return;
    const t = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function noise(dur, vol, filterFreq, slideTo) {
    const c = ensure();
    if (!c || muted || !noiseBuf) return;
    const t = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, t);
    if (slideTo) filter.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter).connect(gain).connect(master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  function ambience() {
    const c = ensure();
    if (!c || ambienceNodes || !noiseBuf) return;
    const src = c.createBufferSource();
    src.buffer = noiseBuf; src.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 520;
    const gain = c.createGain(); gain.gain.value = 0.032;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.07;
    const lfoGain = c.createGain(); lfoGain.gain.value = 0.011;
    lfo.connect(lfoGain).connect(gain.gain);
    src.connect(filter).connect(gain).connect(master);
    src.start(); lfo.start();
    ambienceNodes = { src, lfo, gain };
  }
  function whistleBlast(dur, vol) {
    tone(2350, dur, 'square', vol);
    tone(2480, dur, 'square', vol * 0.7);
  }

  return {
    unlock() { ensure(); ambience(); },
    ambience,
    toggleMute() {
      muted = !muted;
      if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 0.9, ctx.currentTime, 0.03);
      return muted;
    },
    isMuted() { return muted; },
    kick() { tone(140, 0.12, 'sine', 0.5, 55); noise(0.06, 0.12, 900); },
    foul() { whistleBlast(0.16, 0.09); noise(0.7, 0.16, 520, 380); },
    card(red) {
      tone(red ? 196 : 392, 0.22, 'triangle', 0.14, red ? 147 : 330);
      noise(0.9, 0.18, 620, 340);
    },
    save() { tone(180, 0.1, 'sine', 0.28, 90); noise(0.55, 0.13, 900, 480); },
    bounce() { tone(320, 0.05, 'triangle', 0.12, 200); },
    whistle(fullTime) {
      whistleBlast(0.22, 0.1);
      if (fullTime) {
        setTimeout(() => whistleBlast(0.22, 0.1), 300);
        setTimeout(() => whistleBlast(0.65, 0.12), 650);
      }
    },
    cheer() {
      noise(2.4, 0.35, 700, 1400);
      tone(523, 0.5, 'triangle', 0.06, 784);
      tone(659, 0.5, 'triangle', 0.05, 880);
    },
    click() { tone(660, 0.07, 'triangle', 0.15, 880); },
  };
}
