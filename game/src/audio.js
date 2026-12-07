// Synthesised sound effects, all WebAudio, no audio files: a kick thump, a referee's
// whistle, a goal cheer (filtered noise swelling like a crowd), a UI click and a soft
// bounce tick. Nothing is created until the first user gesture unlocks audio.

export function createAudio() {
  let ctx = null;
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
    osc.connect(gain).connect(c.destination);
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
    src.connect(filter).connect(gain).connect(c.destination);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  return {
    unlock() { ensure(); },
    toggleMute() { muted = !muted; return muted; },
    isMuted() { return muted; },
    /** A boot hitting the ball. */
    kick() { tone(140, 0.12, 'sine', 0.5, 55); noise(0.06, 0.12, 900); },
    /** A soft tick when the ball hits a post or the boards. */
    bounce() { tone(320, 0.05, 'triangle', 0.12, 200); },
    /** The referee's whistle: one blast, or two short + one long for full time. */
    whistle(fullTime) {
      tone(2350, 0.22, 'square', 0.1);
      tone(2480, 0.22, 'square', 0.07);
      if (fullTime) {
        setTimeout(() => { tone(2350, 0.22, 'square', 0.1); tone(2480, 0.22, 'square', 0.07); }, 300);
        setTimeout(() => { tone(2350, 0.65, 'square', 0.12); tone(2480, 0.65, 'square', 0.08); }, 650);
      }
    },
    /** The crowd roaring after a goal. */
    cheer() {
      noise(2.4, 0.35, 700, 1400);
      tone(523, 0.5, 'triangle', 0.06, 784);
      tone(659, 0.5, 'triangle', 0.05, 880);
    },
    /** A UI click for menu actions. */
    click() { tone(660, 0.07, 'triangle', 0.15, 880); },
  };
}
