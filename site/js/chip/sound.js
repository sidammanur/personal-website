/** Sound for the wires: plucked strings over a low hum. Nothing exists until someone turns it on. */

/** Top wire to bottom wire: a guitar in standard tuning, in Hz. */
export const STRINGS = [82.41, 110, 146.83, 196, 246.94, 329.63];

const HUM = [{ frequency: 55, gain: 0.035 }, { frequency: 110, gain: 0.018 }, { frequency: 165, gain: 0.006 }];
const PLUCK_SECONDS = 1.8;
const FADE_SECONDS = 0.3;
const PLUCK_GAIN = 0.32;
const MASTER_GAIN = 0.8;
const MASTER_FADE = 0.12;
const DECAY = 0.997;

/**
 * Karplus-Strong. Start with one period of noise, then make each sample a little less than the average
 * of the two samples one period back. The averaging wears away the high notes first, like a real string.
 *
 * Averaging samples `delay` and `delay - 1` back gives a period of delay - 0.5, so half a sample is added.
 *
 * @param {number} sampleRate @param {number} frequency @param {number} seconds @param {() => number} random
 */
export function pluckedString(sampleRate, frequency, seconds, random) {
  const delay = Math.round(sampleRate / frequency + 0.5);
  const samples = new Float32Array(Math.round(sampleRate * seconds));
  for (let i = 0; i < samples.length; i++) {
    samples[i] = i < delay ? random() * 2 - 1 : (DECAY * (samples[i - delay] + samples[i - delay + 1])) / 2;
  }
  // The low strings are still ringing at the end, so fade them out instead of cutting them off.
  const fade = Math.min(samples.length, Math.round(sampleRate * FADE_SECONDS));
  for (let i = 0; i < fade; i++) samples[samples.length - 1 - i] *= i / fade;
  return samples;
}

export function createSound() {
  /** @type {AudioContext | null} */
  let context = null;
  /** @type {GainNode} */
  let master;
  /** @type {AudioBuffer[]} */
  let notes = [];
  let on = false;
  let audible = true;
  let rest = 0;

  function build() {
    const ac = new AudioContext();
    master = ac.createGain();
    master.gain.value = 0;
    master.connect(ac.destination);
    notes = STRINGS.map((frequency) => {
      const samples = pluckedString(ac.sampleRate, frequency, PLUCK_SECONDS, Math.random);
      const buffer = ac.createBuffer(1, samples.length, ac.sampleRate);
      buffer.copyToChannel(samples, 0);
      return buffer;
    });
    for (const { frequency, gain } of HUM) {
      const tone = ac.createOscillator();
      const level = ac.createGain();
      tone.frequency.value = frequency;
      level.gain.value = gain;
      tone.connect(level).connect(master);
      tone.start();
    }
    context = ac;
  }

  /** Fade to the right volume, and let the audio engine rest once it's silent. */
  function applyVolume() {
    const ac = context;
    if (!ac) return;
    const playing = on && audible;
    clearTimeout(rest);
    if (playing) ac.resume();
    else rest = window.setTimeout(() => ac.suspend(), 1000);
    master.gain.setTargetAtTime(playing ? MASTER_GAIN : 0, ac.currentTime, MASTER_FADE);
  }

  return {
    /** Call from a click, which browsers require. @returns {boolean} whether sound is now on */
    toggle() {
      if (!context) build();
      on = !on;
      applyVolume();
      return on;
    },
    /** @param {boolean} now */
    setAudible(now) {
      audible = now;
      applyVolume();
    },
    /** @param {number} index */
    pluck(index) {
      if (!on || !audible || !context) return;
      const source = context.createBufferSource();
      const level = context.createGain();
      source.buffer = notes[index];
      level.gain.value = PLUCK_GAIN;
      source.connect(level).connect(master);
      source.start();
    },
  };
}
