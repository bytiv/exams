// Records a short sample of every voice on the local voice server into public/voice-samples/, for the ▶ buttons in
// the app's voice picker, plus index.json (voice id → file), which tells the picker which voices have one.
// Only voices without a sample are recorded; --all records every one again. Starts the voice server if needed.
//   node scripts/voice-samples.mjs [--all]
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const dir = path.join(root, 'public', 'voice-samples')
const TTS = process.env.TTS_URL ?? 'http://127.0.0.1:8765'
const START = process.env.TTS_START ?? path.join(os.homedir(), 'tts', 'start.sh')

// One sentence per language. The Arabic one is fully vowelled and read exactly as written (tashkeel: false).
const SAMPLES = {
  English: { text: "Hello! This is how I'll read your lessons and questions to you." },
  Arabic: { text: 'مَرْحَبًا! هَكَذَا سَأَقْرَأُ لَكَ دُرُوسَكَ وَأَسْئِلَتَكَ.', tashkeel: false },
  French: { text: 'Bonjour ! Voici comment je vais lire vos leçons et vos questions.' },
}

const isUp = () => fetch(`${TTS}/api/voices`, { signal: AbortSignal.timeout(1500) }).then((r) => r.ok, () => false)

let started = null
if (!(await isUp())) {
  console.log('Starting the voice server…')
  started = spawn(START, ['--no-browser'], { stdio: 'ignore' })
  for (let i = 0; i < 120 && !(await isUp()); i++) await new Promise((r) => setTimeout(r, 500))
  if (!(await isUp())) throw new Error(`The voice server didn't start (${START}).`)
}

try {
  const voices = await (await fetch(`${TTS}/api/voices`)).json()
  const indexFile = path.join(dir, 'index.json')
  const index = fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile, 'utf8')) : {}
  fs.mkdirSync(dir, { recursive: true })
  const all = process.argv.includes('--all')
  for (const v of voices) {
    const file = `${v.id.replace(/[^A-Za-z0-9_-]/g, '-')}.mp3`
    if (!all && index[v.id] === file && fs.existsSync(path.join(dir, file))) continue
    const sample = SAMPLES[v.language] ?? SAMPLES.English
    const res = await fetch(`${TTS}/api/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...sample, voice: v.id, speaker: v.speakers?.[0] ?? null, format: 'mp3' }),
    })
    if (!res.ok) {
      console.warn(`✗ ${v.label}: ${(await res.json().catch(() => null))?.error ?? res.statusText}`)
      continue
    }
    fs.writeFileSync(path.join(dir, file), Buffer.from(await res.arrayBuffer()))
    index[v.id] = file
    console.log(`✓ ${v.label}`)
  }
  // Voices that are gone from the server lose their sample.
  for (const id of Object.keys(index))
    if (!voices.some((v) => v.id === id)) {
      fs.rmSync(path.join(dir, index[id]), { force: true })
      delete index[id]
    }
  fs.writeFileSync(indexFile, JSON.stringify(index, null, 2) + '\n')
  console.log(`${Object.keys(index).length} voice sample(s) in public/voice-samples/.`)
} finally {
  started?.kill('SIGTERM')
}
