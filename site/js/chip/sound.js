/** Sound for the wires: a quiet hum, and a soft low tone for each wire that swells while it's pointed at. */

/** Top wire to bottom wire, in Hz. Any two of these sound fine together, and over the hum. */
export const TONES = [110, 130.81, 146.83, 164.81, 196, 220];
const HUM = [{ frequency: 55, gain: 0.03 }, { frequency: 110, gain: 0.015 }, { frequency: 165, gain: 0.005 }];
/** Each tone has a quiet octave above it, because small speakers can hardly play the low note. */
const PARTIALS = [{ multiple: 1, gain: 0.03 }, { multiple: 2, gain: 0.01 }];

/** These are time constants: a fade is 95% done after three of them. */
const TURN_ON = 0.65;
const TURN_OFF = 0.15;
/**
 * Tones swell and fade at the same rate. Only one is ever asked for, so as one fades the next can't grow
 * faster, and together they never pass the level of a single tone, however quickly the wires are crossed.
 */
const SWELL = 0.4;

/** The most the speakers can ever be sent, where 1 is full volume. The plucked strings this replaced reached 0.3. */
export const LOUDEST = [...HUM, ...PARTIALS].reduce((sum, { gain }) => sum + gain, 0);

/** @param {AudioParam} level @param {number} value @param {number} now @param {number} pace */
const fade = (level, value, now, pace) => level.setTargetAtTime(value, now, pace);

/** Everything between the oscillators and the speakers, silent to begin with. @param {BaseAudioContext} context */
export function buildSound(context) {
  const silent = (into) => {
    const level = context.createGain();
    level.gain.value = 0;
    level.connect(into);
    return level;
  };
  const play = (frequency, gain, into) => {
    const tone = context.createOscillator();
    const level = context.createGain();
    tone.frequency.value = frequency;
    level.gain.value = gain;
    tone.connect(level).connect(into);
    tone.start();
  };
  const master = silent(context.destination);
  for (const { frequency, gain } of HUM) play(frequency, gain, master);
  const tones = TONES.map((frequency) => {
    const tone = silent(master);
    for (const { multiple, gain } of PARTIALS) play(frequency * multiple, gain, tone);
    return tone;
  });
  return {
    /** @param {boolean} on @param {number} [now] */
    setOn(on, now = context.currentTime) { fade(master.gain, on ? 1 : 0, now, on ? TURN_ON : TURN_OFF); },
    /** @param {number} index a wire, or -1 for none @param {number} [now] */
    swell(index, now = context.currentTime) { tones.forEach((tone, i) => fade(tone.gain, i === index ? 1 : 0, now, SWELL)); },
  };
}

export function createSound() {
  /** Nothing exists until someone turns the sound on. @type {AudioContext | null} */
  let context = null;
  /** @type {ReturnType<typeof buildSound> | null} */
  let sound = null;
  let on = false;
  let audible = true;
  let wire = -1;
  let rest = 0;

  /** Fade in or out, and let the audio engine rest once it's silent. */
  function applyVolume() {
    const ac = context;
    if (!ac) return;
    const playing = on && audible;
    clearTimeout(rest);
    if (playing) ac.resume();
    else rest = window.setTimeout(() => ac.suspend(), 1200);
    sound?.setOn(playing);
  }

  return {
    /** Call from a click, which browsers require. @returns {boolean} whether sound is now on */
    toggle() {
      if (!context) {
        context = new AudioContext();
        sound = buildSound(context);
        sound.swell(wire);
      }
      on = !on;
      applyVolume();
      return on;
    },
    /** @param {boolean} now */
    setAudible(now) {
      audible = now;
      applyVolume();
    },
    /** Swell one wire's tone and let the others fade. @param {number} index a wire, or -1 for none */
    point(index) {
      wire = index;
      sound?.swell(index);
    },
  };
}
