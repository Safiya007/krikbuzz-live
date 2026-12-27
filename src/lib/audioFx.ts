// Zero-dependency Web Audio synthesizer for crisp leather-on-willow & wicket effects
let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playBatCrack(intensity: 'soft' | 'four' | 'six' = 'soft'): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  // Woody willow transient
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  const baseFreq = intensity === 'six' ? 320 : intensity === 'four' ? 280 : 220;
  osc.frequency.setValueAtTime(baseFreq, now);
  osc.frequency.exponentialRampToValueAtTime(70, now + 0.09);

  gain.gain.setValueAtTime(intensity === 'six' ? 0.24 : 0.16, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.13);

  if (intensity === 'six' || intensity === 'four') {
    // Rising stadium chime accent
    const chord = intensity === 'six' ? [523.25, 659.25, 783.99] : [440, 554.37];
    chord.forEach((freq, i) => {
      const cOsc = ctx.createOscillator();
      const cGain = ctx.createGain();
      cOsc.type = 'sine';
      cOsc.frequency.setValueAtTime(freq, now + 0.08 + i * 0.06);
      cGain.gain.setValueAtTime(0.001, now + 0.08 + i * 0.06);
      cGain.gain.linearRampToValueAtTime(0.055, now + 0.13 + i * 0.06);
      cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.55 + i * 0.06);
      cOsc.connect(cGain);
      cGain.connect(ctx.destination);
      cOsc.start(now + 0.08 + i * 0.06);
      cOsc.stop(now + 0.6 + i * 0.06);
    });
  }
}

export function playWicketTimber(): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  [0, 0.06, 0.12].forEach((offset, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(420 - idx * 60, now + offset);
    osc.frequency.exponentialRampToValueAtTime(110, now + offset + 0.12);
    gain.gain.setValueAtTime(0.11, now + offset);
    gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + offset);
    osc.stop(now + offset + 0.15);
  });
}
