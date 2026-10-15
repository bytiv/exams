// Small rewards for answering: short synthesized sounds (Web Audio, no audio files) and a light vibration
// (Android only; iOS browsers ignore it). Sound is off until you turn it on (people expect optional sounds
// to be silent, and extra sound can distract from learning); the choice is remembered per browser.

const SOUND_KEY = 'exams:sound'

export function getSound(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) === 'on'
  } catch {
    return false
  }
}

export function setSound(on: boolean) {
  try {
    localStorage.setItem(SOUND_KEY, on ? 'on' : 'off')
  } catch {
    // ignore
  }
}

let audio: AudioContext | null = null

/** One soft note: quick attack, exponential fade, so nothing clicks. */
function note(freq: number, at: number, length: number, volume = 0.07, type: OscillatorType = 'sine') {
  if (!audio) return
  const t = audio.currentTime + at
  const osc = audio.createOscillator()
  const gain = audio.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t)
  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.exponentialRampToValueAtTime(volume, t + 0.012)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length)
  osc.connect(gain).connect(audio.destination)
  osc.start(t)
  osc.stop(t + length + 0.05)
}

export type Cue = 'correct' | 'wrong' | 'streak' | 'complete'

export function play(cue: Cue) {
  if (!getSound()) return
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
  } catch {
    return
  }
  switch (cue) {
    case 'correct': // a bright rising fifth
      note(880, 0, 0.14)
      note(1318.5, 0.07, 0.26)
      break
    case 'wrong': // a soft step down, in the range phone speakers play well; never harsh
      note(622.3, 0, 0.14, 0.04, 'triangle')
      note(523.3, 0.09, 0.22, 0.04, 'triangle')
      break
    case 'streak': // a quick sparkle up the scale
      ;[1046.5, 1318.5, 1568, 2093].forEach((f, i) => note(f, i * 0.055, 0.2, 0.05))
      break
    case 'complete': // a major arpeggio for finishing
      ;[523.3, 659.3, 784, 1046.5].forEach((f, i) => note(f, i * 0.1, i === 3 ? 0.6 : 0.3, 0.06))
      break
  }
}

/** A light tick for good moments only: a miss shouldn't feel like a penalty. */
export function buzz(cue: Cue) {
  if (cue === 'wrong' || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  try {
    navigator.vibrate?.(cue === 'correct' ? 12 : [10, 40, 10, 40, 24])
  } catch {
    // not supported
  }
}

/** Sound and vibration together, the usual way to reward an answer. */
export function cheer(cue: Cue) {
  play(cue)
  buzz(cue)
}
