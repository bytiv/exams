// Audio for lessons and questions, read by the local voice server (Piper/Kokoro, 127.0.0.1:8765).
// Each lesson page, quick check and question becomes one MP3, plus where every segment starts and ends
// (a sentence, quote line or table row; or the question, the option labels and the options), so the app can
// highlight, jump, and read shuffled options in screen order. Files live in content/subjects/<s>/audio/<exam>/
// (gitignored): page-<n>.mp3, check-<n>.mp3, q-<id>.mp3 and audio.json.
import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pageSpeech, speechHash, type Segment, type TableReading } from '../src/lib/markdown.ts'
import { ExamAudioSchema, type AudioClip, type Exam, type ExamAudio, type Lang, type LessonPage, type Voice } from '../src/lib/schema.ts'
import { questionSpeech } from '../src/lib/speech.ts'
import { HttpError, P, writeJson } from './paths.ts'

const TTS = process.env.TTS_URL ?? 'http://127.0.0.1:8765'
// One segment is a sentence or a table row; a voice server that takes longer than this has hung. Without a limit, a
// hung one would hold up the audio line, and the publish after it, for good.
const VOICE_TIMEOUT = 5 * 60_000

export const audioDir = (subject: string, exam: string) => path.join(P.subjects, subject, 'audio', exam)

/**
 * Where the published page plays audio from: a public Azure Blob container that mirrors the audio folders
 * (<subject>/audio/<exam>/<file>). scripts/publish.mjs uploads new and changed files before each publish.
 */
export const AZURE = { account: 'examsaudio15246', container: 'audio' }
export const AUDIO_HOST = `https://${AZURE.account}.blob.core.windows.net/${AZURE.container}`

/**
 * Deletes audio from the Azure container right away: a deleted exam's (`<subject>/audio/<exam>`) or a whole subject's
 * (`<subject>`). Runs in the background; if it fails (offline, say), the next publish removes what's left. The files
 * are also dropped from publish's upload record, so a restored exam's audio is uploaded again on the next publish.
 */
export function deleteFromAzure(prefix: string) {
  if (/[*?[\]]/.test(prefix)) return console.warn(`Not deleting "${prefix}" from Azure: wildcards would match other audio`)
  const record = path.join(P.root, '.cache', 'azure-uploaded.json')
  try {
    const uploaded = JSON.parse(fs.readFileSync(record, 'utf8')) as Record<string, string>
    for (const key of Object.keys(uploaded)) if (key.startsWith(`${prefix}/`)) delete uploaded[key]
    fs.writeFileSync(record, JSON.stringify(uploaded, null, 1))
  } catch {
    // nothing uploaded yet
  }
  const args = ['storage', 'blob', 'delete-batch', '--account-name', AZURE.account, '--source', AZURE.container, '--pattern', `${prefix}/*`]
  const child = spawn('az', [...args, '--auth-mode', 'key', '--output', 'none'], { stdio: ['ignore', 'ignore', 'pipe'] })
  let err = ''
  child.stderr?.on('data', (d) => (err += d))
  const warn = (why: string) => console.warn(`Couldn't delete ${prefix} from Azure (the next publish will): ${why}`)
  child.on('error', (e) => warn(e.message))
  child.on('close', (code) => code !== 0 && warn(err.trim().split('\n').pop() ?? `exit ${code}`))
}

// The voice server runs alongside the dev server: the app starts it when the dev server starts (or later, if it
// isn't running when a voice is needed) and stops it when the dev server stops, but only if the app started it.
// A voice server started some other way is never stopped.
const START = process.env.TTS_START ?? path.join(os.homedir(), 'tts', 'start.sh')
// Kept on globalThis so a dev-server reload (which re-imports this file) still knows the process it started.
const voice = ((globalThis as { __examsVoice?: { child: ChildProcess | null; starting?: Promise<void>; hooked?: boolean } }).__examsVoice ??= {
  child: null,
})

const isUp = () =>
  fetch(`${TTS}/api/voices`, { signal: AbortSignal.timeout(1500) }).then(
    (r) => r.ok,
    () => false,
  )

/** Stops the voice server if this app started it (when the dev server exits). */
function stopVoiceServer() {
  voice.child?.kill('SIGTERM')
  voice.child = null
}
if (!voice.hooked) {
  voice.hooked = true
  process.on('exit', stopVoiceServer)
}

/** Starts the voice server unless it's already running (by this app or anything else). */
export async function ensureVoiceServer() {
  if (await isUp()) return
  if (process.env.TTS_URL) throw new HttpError(502, `Can't reach the voice server at ${TTS}. Is it running?`)
  voice.starting ??= (async () => {
    if (!fs.existsSync(START)) throw new HttpError(502, `The voice server isn't running, and ${START} wasn't found to start it.`)
    const child = spawn(START, ['--no-browser'], { stdio: 'ignore' })
    voice.child = child
    child.on('exit', () => voice.child === child && (voice.child = null))
    for (let i = 0; i < 120; i++) {
      await new Promise((r) => setTimeout(r, 500)) // loading the voices takes a few seconds
      if (await isUp()) return
      if (child.exitCode !== null) throw new HttpError(502, 'The voice server stopped while starting.')
    }
    throw new HttpError(504, 'The voice server took too long to start.')
  })().finally(() => (voice.starting = undefined))
  await voice.starting
}

async function tts(pathname: string, init?: RequestInit) {
  await ensureVoiceServer()
  let res: Response
  try {
    res = await fetch(TTS + pathname, init)
  } catch (e) {
    if ((e as Error).name === 'TimeoutError') throw new HttpError(504, `The voice server didn't answer in ${VOICE_TIMEOUT / 60_000} minutes`)
    throw new HttpError(502, `Can't reach the voice server at ${TTS}. Is it running?`)
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null
    throw new HttpError(502, `Voice server: ${body?.error ?? res.statusText}`)
  }
  return res
}

export const voices = async () => (await (await tts('/api/voices')).json()) as Voice[]

/** The 16-bit mono samples of a WAV file and its sample rate. */
function readWav(buf: Buffer) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') throw new HttpError(502, 'The voice server did not return a WAV file')
  let rate = 0
  let format = ''
  for (let at = 12; at + 8 <= buf.length; ) {
    const id = buf.toString('ascii', at, at + 4)
    let size = buf.readUInt32LE(at + 4)
    const body = at + 8
    if (id === 'fmt ') {
      rate = buf.readUInt32LE(body + 4)
      format = `${buf.readUInt16LE(body + 14)}-bit, ${buf.readUInt16LE(body + 2)} channel(s)`
    }
    if (id === 'data') {
      if (format !== '16-bit, 1 channel(s)') throw new HttpError(502, `Unsupported voice audio (${format})`)
      if (!size || body + size > buf.length) size = buf.length - body // streamed WAVs leave the size unset
      return { pcm: buf.subarray(body, body + size - (size % 2)), rate }
    }
    at = body + size + (size % 2)
  }
  throw new HttpError(502, 'The voice server returned a WAV without audio')
}

function encodeMp3(pcm: Buffer, rate: number, out: string) {
  return new Promise<void>((resolve, reject) => {
    const tmp = `${out}.tmp.mp3`
    const ff = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 's16le', '-ar', String(rate), '-ac', '1', '-i', 'pipe:0', '-codec:a', 'libmp3lame', '-b:a', '64k', tmp])
    let err = ''
    ff.stderr.on('data', (d) => (err += d))
    ff.on('error', (e) => reject(new HttpError(500, `ffmpeg could not start: ${e.message}`)))
    ff.on('close', (code) => {
      if (code !== 0) return reject(new HttpError(500, `ffmpeg failed: ${err.trim().slice(-300)}`))
      fs.renameSync(tmp, out)
      resolve()
    })
    ff.stdin.end(pcm)
  })
}

export function readAudio(subject: string, exam: string): ExamAudio | null {
  try {
    const parsed = ExamAudioSchema.safeParse(JSON.parse(fs.readFileSync(path.join(audioDir(subject, exam), 'audio.json'), 'utf8')))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

/** What the voice reads for a page: its fully vowelled copy when it has one that lines up, else the page itself. */
function spokenText(page: LessonPage, lang: Lang, tables?: TableReading): Segment[] {
  const shown = pageSpeech(page, lang, tables)
  const spoken = page.spoken && pageSpeech(page.spoken, lang, tables)
  return spoken && spoken.length === shown.length ? spoken.map((s, i) => ({ ...s, pause: shown[i].pause })) : shown
}

const FILES = {
  page: (i: number) => `page-${i + 1}.mp3`,
  check: (i: number) => `check-${i + 1}.mp3`,
  question: (id: string) => `q-${id.replace(/[^A-Za-z0-9_-]/g, '_')}.mp3`,
}

/** The audio that still matches the exam's text; anything made from an older version of the text is left out. */
export function currentAudio(subject: string, id: string, exam: Exam): ExamAudio | undefined {
  const audio = readAudio(subject, id)
  if (!audio) return undefined
  const fits = (clip: AudioClip | null | undefined, segments: Segment[]) =>
    clip && clip.hash === audioHash(segments) && clip.starts.length === segments.length ? clip : null
  // Pages recorded before table cells were read with their column's name still play: the segments are the same.
  // Recording such a page again gives it the new reading.
  const pages =
    exam.lesson?.pages.map((page, i) => fits(audio.pages[i], spokenText(page, exam.lang)) ?? fits(audio.pages[i], spokenText(page, exam.lang, 'plain'))) ?? []
  const checks = exam.lesson?.pages.map((page, i) => (page.check ? fits(audio.checks?.[i], questionSpeech(page.check, exam.lang)) : null)) ?? []
  const questions: Record<string, AudioClip> = {}
  for (const q of exam.questions) {
    const clip = fits(audio.questions?.[q.id], questionSpeech(q, exam.lang))
    if (clip) questions[q.id] = clip
  }
  if (!pages.some(Boolean) && !checks.some(Boolean) && !Object.keys(questions).length) return undefined
  return { pages, checks, questions }
}

// Arabic: the voice's own diacritizer (Piper's) treats our tashkeel as hints and often drops case endings, most of
// all at the end of a sentence. So fully vowelled text is sent to be read exactly as written (the voice server's
// "tashkeel": false), adjusted for how the reader works:
// - a vowel written before its shadda is moved after it (the order it expects; otherwise the vowel is lost);
// - inside a sentence the alef of ال is silent (hamzat al-wasl): before a sun letter ال disappears into the
//   doubled letter (بِالضَّمِّ → biḍḍammi), before a moon letter it becomes ٱل (طَالِبَ الْعِلْمِ → ṭāliba lʿilmi).
//   At the start of a sentence it's left alone, so it keeps its hamza.
const ARABIC = /[\u0621-\u064A]/
const HARAKAT = /[\u064B-\u0652]/
/** Bump when the way Arabic is voiced changes, so older recordings count as out of date. */
const ARABIC_READING = 'a3'
const SUN_LETTER_DOUBLED = /(\s|[بوفك][\u064E\u0650])ال(?=[تثدذرزسشصضطظلن]\u0651)/g
const MOON_ARTICLE = /(\s|[بوفك][\u064E\u0650])الْ/g

// English: Roman numerals after a name are read as ordinals ("Charles II" → "Charles the Second"), and after a word
// that numbers things as cardinals ("World War II" → "World War Two", "Part III" → "Part Three"). A lone I, V or X
// only counts after a ruler's name or such a word, so "When I" stays a pronoun and "Malcolm X" stays as it is.
const NUMBERING = new Set(
  'War Part Chapter Volume Book Act Scene Section Article Episode Phase Type Class Level Stage Round Unit Lesson Lecture Grade Vatican Apollo Title Appendix Table Figure Canto Psalm Dynasty Period Question Exercise Step Case Paper Week Term Group Category Tier Amendment'.split(' '),
)
const RULERS = new Set(
  'Charles Henry Edward Elizabeth James George William Richard Robert David Stephen John Paul Louis Philip Peter Catherine Mary Isabella Ferdinand Francis Frederick Friedrich Wilhelm Maximilian Rudolf Otto Napoleon Alexander Nicholas Ivan Leo Gregory Innocent Pius Urban Boniface Clement Benedict Honorius Constantine Justinian Theodosius Valentinian Basil Michael Romanos Manuel Alfonso Carlos Pedro Sancho Casimir Sigismund Ladislaus Bela Ottokar Wenceslaus Harold Olaf Haakon Magnus Eric Valdemar Gustav Christian Baldwin Ramesses Rameses Thutmose Amenhotep Cleopatra Nebuchadnezzar Shalmaneser Sargon Darius Xerxes Cyrus Cambyses Artaxerxes Shapur Khosrow Ptolemy Antiochus Seleucus Selim Suleiman Mehmed Murad Muhammad Mohammed Fuad Faisal Abdullah Hussein Farouk Hassan'.split(' '),
)
const ROMAN_AFTER_WORD = /\b([A-Z][a-z]+)(\s+)(?=[IVX]+\b)(X{0,3}(?:IX|IV|V?I{0,3}))\b/g
const UNITS = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen']
const UNITS_TH = ['', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh', 'Twelfth', 'Thirteenth', 'Fourteenth', 'Fifteenth', 'Sixteenth', 'Seventeenth', 'Eighteenth', 'Nineteenth']

/** 1–39 in words: `Fourteen`, or as an ordinal `Fourteenth`, `Twenty-third`. */
function numberWords(n: number, ordinal = false) {
  const units = ordinal ? UNITS_TH : UNITS
  if (n < 20) return units[n]
  const tens = ['', '', 'Twenty', 'Thirty'][Math.floor(n / 10)]
  return n % 10 ? `${tens}-${units[n % 10].toLowerCase()}` : ordinal ? tens.replace(/y$/, 'ieth') : tens
}

function readNumerals(text: string) {
  return text.replace(ROMAN_AFTER_WORD, (match, word: string, space: string, numeral: string) => {
    if (!numeral || (numeral.length === 1 && !NUMBERING.has(word) && !RULERS.has(word))) return match
    const values: Record<string, number> = { I: 1, V: 5, X: 10 }
    const n = [...numeral].reduce((sum, c, i) => sum + (values[c] < (values[numeral[i + 1]] ?? 0) ? -values[c] : values[c]), 0)
    return NUMBERING.has(word) ? `${word}${space}${numberWords(n)}` : `${word}${space}the ${numberWords(n, true)}`
  })
}

const englishVoice = (voice: string) => /^(kokoro:[ab]|en_)/.test(voice)

function forVoice(text: string, english: boolean): { text: string; asWritten?: boolean } {
  if (!ARABIC.test(text)) return { text: english ? readNumerals(text) : text }
  const shaddaFirst = text.replace(/([\u064B-\u0650\u0652])\u0651/g, '\u0651$1')
  const words = shaddaFirst.split(/\s+/).filter((w) => ARABIC.test(w))
  const asWritten = words.length > 0 && words.filter((w) => HARAKAT.test(w)).length / words.length >= 0.9
  if (!asWritten) return { text: shaddaFirst }
  return { text: shaddaFirst.replace(SUN_LETTER_DOUBLED, '$1').replace(MOON_ARTICLE, '$1ٱلْ'), asWritten }
}

/** Bump when the way English is voiced changes, so older recordings of the text it affects count as out of date. */
const ENGLISH_READING = 'n1'

/** Identifies what a recording was made from, including how it's voiced (Arabic, and English with Roman numerals). */
const audioHash = (segments: Segment[]) =>
  speechHash(segments) +
  (segments.some((s) => ARABIC.test(s.text)) ? `-${ARABIC_READING}` : '') +
  (segments.some((s) => !ARABIC.test(s.text) && readNumerals(s.text) !== s.text) ? `-${ENGLISH_READING}` : '')

// Short bits that repeat in every question (option labels, "True or false?") are voiced once per voice.
const repeated = new Map<string, { pcm: Buffer; rate: number }>()

async function synth(raw: string, voice: string, speaker: string | null) {
  const { text, asWritten } = forVoice(raw, englishVoice(voice))
  const key = `${voice}|${speaker}|${text}`
  const short = text.length <= 24
  const hit = short && repeated.get(key)
  if (hit) return hit
  const res = await tts('/api/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, voice, speaker, format: 'wav', ...(asWritten && { tashkeel: false }) }),
    signal: AbortSignal.timeout(VOICE_TIMEOUT),
  })
  const wav = readWav(Buffer.from(await res.arrayBuffer()))
  if (short) repeated.set(key, wav)
  return wav
}

const seconds = (samples: number, rate: number) => Math.round((samples / rate) * 1000) / 1000

/** Voices each segment on its own and joins them with their pauses into one MP3. */
async function record(subject: string, id: string, file: string, segments: Segment[], voice: string, speaker: string | null): Promise<AudioClip> {
  const chunks: Buffer[] = []
  const starts: number[] = []
  const ends: number[] = []
  let rate = 0
  let samples = 0
  for (const s of segments) {
    if (!s.text) {
      // Silent (a table's row of column names): it starts and ends where the next segment starts.
      const at = rate ? seconds(samples, rate) : 0
      starts.push(at)
      ends.push(at)
      continue
    }
    const wav = await synth(s.text, voice, speaker)
    rate ||= wav.rate
    if (wav.rate !== rate) throw new HttpError(502, 'The voice changed sample rate mid-recording')
    starts.push(seconds(samples, rate))
    samples += wav.pcm.length / 2
    ends.push(seconds(samples, rate))
    const pause = Buffer.alloc(Math.round(s.pause * rate) * 2)
    chunks.push(wav.pcm, pause)
    samples += pause.length / 2
  }
  const dir = audioDir(subject, id)
  fs.mkdirSync(dir, { recursive: true })
  await encodeMp3(Buffer.concat(chunks), rate, path.join(dir, file))
  return { file, voice, speaker, duration: seconds(samples, rate), starts, ends, hash: audioHash(segments), createdAt: new Date().toISOString() }
}

function save(subject: string, id: string, exam: Exam, change: (audio: ExamAudio) => void) {
  const audio: ExamAudio = readAudio(subject, id) ?? { pages: [] }
  change(audio)
  const n = exam.lesson?.pages.length ?? 0
  writeJson(path.join(audioDir(subject, id), 'audio.json'), {
    pages: Array.from({ length: n }, (_, i) => audio.pages[i] ?? null),
    checks: Array.from({ length: n }, (_, i) => audio.checks?.[i] ?? null),
    questions: audio.questions ?? {},
  })
}

export type AudioTarget = { kind: 'page' | 'check'; page: number } | { kind: 'question'; id: string }

// One piece at a time, whoever asks (a finished request or the app's record buttons): the voice server reads one
// piece at a time anyway, and every piece rewrites its exam's audio.json. On globalThis so a reload keeps the line.
const line = ((globalThis as { __examsAudioLine?: { last: Promise<unknown> } }).__examsAudioLine ??= { last: Promise.resolve() })

/** Records one lesson page, quick check or question, and returns the exam's audio as it is now. */
export function makeAudio(subject: string, id: string, exam: Exam, target: AudioTarget, voice: string, speaker: string | null) {
  const next = line.last.then(() => makePiece(subject, id, exam, target, voice, speaker))
  line.last = next.catch(() => {})
  return next
}

async function makePiece(subject: string, id: string, exam: Exam, target: AudioTarget, voice: string, speaker: string | null) {
  if (target.kind === 'question') {
    const q = exam.questions.find((x) => x.id === target.id)
    if (!q) throw new HttpError(404, 'No such question')
    const clip = await record(subject, id, FILES.question(q.id), questionSpeech(q, exam.lang), voice, speaker)
    save(subject, id, exam, (a) => void (a.questions = { ...a.questions, [q.id]: clip }))
  } else {
    const page = exam.lesson?.pages[target.page]
    if (!page) throw new HttpError(404, 'No such lesson page')
    if (target.kind === 'page') {
      const clip = await record(subject, id, FILES.page(target.page), spokenText(page, exam.lang), voice, speaker)
      save(subject, id, exam, (a) => void (a.pages[target.page] = clip))
    } else {
      if (!page.check) throw new HttpError(404, 'This page has no quick check')
      const clip = await record(subject, id, FILES.check(target.page), questionSpeech(page.check, exam.lang), voice, speaker)
      save(subject, id, exam, (a) => void ((a.checks ??= [])[target.page] = clip))
    }
  }
  return currentAudio(subject, id, exam) ?? null
}

/**
 * After an edit: the pieces that had audio but no longer match the text, plus new pieces where that part of the
 * exam was voiced (a new question in an exam whose questions have audio), each with the voice used before.
 */
export function changedAudio(subject: string, id: string, exam: Exam): { target: AudioTarget; voice: string; speaker: string | null }[] {
  const before = readAudio(subject, id)
  if (!before) return []
  const now = currentAudio(subject, id, exam) ?? { pages: [], checks: [], questions: {} }
  const lessonClip = [...before.pages, ...(before.checks ?? [])].find(Boolean)
  const questionClip = Object.values(before.questions ?? {})[0]
  const jobs: { target: AudioTarget; voice: string; speaker: string | null }[] = []
  const add = (target: AudioTarget, clip: AudioClip) => jobs.push({ target, voice: clip.voice, speaker: clip.speaker ?? null })
  exam.lesson?.pages.forEach((page, i) => {
    if (lessonClip && !now.pages[i]) add({ kind: 'page', page: i }, lessonClip)
    if (lessonClip && page.check && !now.checks?.[i]) add({ kind: 'check', page: i }, lessonClip)
  })
  if (questionClip) for (const q of exam.questions) if (!now.questions?.[q.id]) add({ kind: 'question', id: q.id }, questionClip)
  return jobs
}
