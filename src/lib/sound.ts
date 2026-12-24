// A short two-note chime for new orders, generated in the browser (no audio files).
let context: AudioContext | null = null;

/** Browsers only allow sound after a tap; call this from a click handler. */
export function unlockSound() {
  try {
    context ??= new AudioContext();
    void context.resume();
  } catch {
    context = null;
  }
}

export function playChime() {
  if (!context || context.state !== 'running') return;
  const start = context.currentTime;
  for (const [index, frequency] of [880, 1175, 880, 1175].entries()) {
    const at = start + index * 0.18;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.25, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.16);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(at);
    oscillator.stop(at + 0.17);
  }
}

// ---------- Ringing, like a phone call, for riders and restaurants ----------

let ringTimer: number | null = null;
let ringEnd: number | null = null;

/** One ring: two quick trills, like a phone. */
function ringOnce() {
  if (!context || context.state !== 'running') return;
  const start = context.currentTime;
  for (let burst = 0; burst < 2; burst++) {
    for (let step = 0; step < 10; step++) {
      const at = start + burst * 0.6 + step * 0.04;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'triangle';
      oscillator.frequency.value = step % 2 ? 1320 : 1046;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.35, at + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.038);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(at);
      oscillator.stop(at + 0.04);
    }
  }
}

function vibrate(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // Some browsers (iPhone) cannot vibrate.
  }
}

/**
 * Rings and vibrates every 2.5 seconds until stopRing() is called, or `seconds` pass.
 * Sound needs one tap on the page first (unlockSound); iPhones cannot vibrate from a website.
 */
export function startRing(seconds = 60) {
  stopRing();
  // The phone apps may play sound without a tap first.
  unlockSound();
  const ring = () => {
    if (context?.state === 'suspended') void context.resume();
    ringOnce();
    vibrate([600, 200, 600]);
  };
  ring();
  ringTimer = window.setInterval(ring, 2500);
  ringEnd = window.setTimeout(stopRing, seconds * 1000);
}

export function stopRing() {
  if (ringTimer !== null) window.clearInterval(ringTimer);
  if (ringEnd !== null) window.clearTimeout(ringEnd);
  ringTimer = ringEnd = null;
  vibrate(0);
}
