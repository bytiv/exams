# Exams app

A personal exam-prep app. Locally (`npm run dev`) it creates subjects, stores course material, saves generation requests, runs Claude Code (Opus or Sonnet, with the effort picked in the app; up to three requests at once, the rest wait in a queue), and lets you read an exam's lesson, take the exam, and delete and restore exams. Publishing builds one self-contained `index.html` with every exam and pushes it to GitHub Pages (`gh-pages` branch) for phone use.

## Layout

- `content/subjects/<slug>/subject.json`: name, icon, color, lang, sections
- `content/subjects/<slug>/material/<batch>/`: source files (never published)
- `content/subjects/<slug>/requests/<id>.json`: generation requests saved from the app
- `content/subjects/<slug>/exams/<id>.json`: the exams (published), each with an optional `lesson` that the app shows before the exam, and a `glossary` of hard words the app underlines (tap one for its definition)
- `content/subjects/<slug>/audio/<exam-id>/`: lesson and question audio made in the local app with the voice server at 127.0.0.1:8765 (one MP3 per lesson page, quick check and question, plus `audio.json` with where each piece starts and ends; gitignored, not published yet: it will be hosted on Azure Blob storage). `server/audio.ts` makes it one piece at a time (every request's audio waits its turn in one line) and starts the voice server only while needed (`~/tts/start.sh`, stopped after 5 idle minutes). Arabic lesson pages and questions carry a hidden fully vowelled `spoken` copy for the voice
- `trash/`: deleted items (local only, gitignored). The app manages it; don't edit it by hand.
- `src/lib/schema.ts`: the data format, the single source of truth. `src/lib/checks.ts`: the exam checks.
- `server/`: a Vite plugin that serves `/data/*` and the local `/api/*` in dev, and embeds all exams into the single-file build
- `scripts/validate.ts`: the exam checker, also used as the PostToolUse hook in `.claude/settings.json`

## Generating exams

Use the `generate-exams` skill (`/generate-exams`). Its formats and rules are in `.claude/skills/generate-exams/`.

## Commands

- `npm run dev`: the local app at http://localhost:5173
- `npm run validate [files]`: check exams
- `npm run build`: type-check and build `dist/index.html`, one file with every exam (fails on invalid content)
- `npm run publish`: build that file, upload it to Azure (https://examsaudio15246.blob.core.windows.net/audio/index.html, the page the phone opens) and push it to the `gh-pages` branch (`-- --dry` to skip the push)

## Conventions

- Exam ids (file names) are lowercase Latin slugs. Saved progress is keyed by them, so don't rename existing exam files.
