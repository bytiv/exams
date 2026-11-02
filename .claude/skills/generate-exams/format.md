# File formats

The source of truth is `src/lib/schema.ts`. Files that don't match are hidden in the app and make publishing fail.

## Exam file

Path: `content/subjects/<subject>/exams/<YYYY-MM-DD>-<slug>.json`. The file name (without `.json`) is the exam id and appears in the URL, so use lowercase English letters, digits and dashes, e.g. `2026-09-26-munada-1.json`. Never rename existing exam files: saved progress is keyed by the id.

```json
{
  "title": "النحو: أسلوب النداء",
  "icon": "📣",
  "section": "Final",
  "lang": "ar",
  "createdAt": "2026-09-26T14:40:00+03:00",
  "kind": "generated",
  "request": "20260926-143210",
  "questions": []
}
```

- `section`: from the request.
- `lang`: `ar`, `en` or `fr` (the request's `language`). The app shows `ar` right to left.
- `kind`: `generated`, or `copied` for exams copied from photos.
- `request`: the request id (its file name without `.json`).
- `icon`: one emoji that fits the topic.
- `lesson`: only when the request has `lesson` (see below).
- `glossary`: the hard words and terms, with definitions (see "Glossary" below).

## Questions

Every question has:

- `id`: a string, unique within the exam (`"q1"`, `"q2"`, …)
- `type`
- `question`
- `category`: a broad group, used for the score breakdown
- `topic`: the specific concept to review
- `difficulty`: `easy`, `medium` or `hard`
- `explanation`
- `source`: where in the material, e.g. `"المساء لإيليا.pdf p.1"` or `"notes photo 3"`

**Arabic exams: every question also has `spoken`**, the text the app's voice reads aloud, with full tashkeel on every word: `{ "question": "…", "options": ["…", "…", "…", "…"], "explanation": "…" }`. `options` is for multiple choice only, in the same order. Written questions also get `"modelAnswer"`, and `"keyPoints"` (one per key point, in order) when they have key points. It's never shown (the question keeps its normal tashkeel). Keep it identical apart from the tashkeel, including every `___` blank and the same sentences and punctuation (the app highlights what's read after answering sentence by sentence). The checker compares them. Write numbers and years as fully vowelled words (the voice garbles digits). Quick checks in Arabic lessons get the same `spoken` field.

### Multiple choice

```json
{ "id": "q1", "type": "mcq", "question": "…", "options": ["…", "…", "…", "…"], "correctAnswer": 2 }
```

`correctAnswer` is the 0-based index. Use 4 options. The app shuffles them, so never refer to option letters or positions.

### True / False

```json
{ "id": "q2", "type": "tf", "question": "A statement…", "answer": false }
```

### Fill in the blank

```json
{ "id": "q3", "type": "fill", "question": "The ___ is the voice box; it contains the ___.", "answers": ["larynx", ["vocal cords", "vocal folds"]], "hints": ["The organ in your throat that makes sound", "The two bands of tissue that vibrate when you speak"] }
```

Each `___` (three underscores) is one blank. `answers` has one entry per blank, in order. Use an array to list accepted alternatives. The app grades by closeness and forgives typos and diacritics, so list real alternatives (synonyms, with or without ال), not spelling variants. `hints` has one clue per blank, in order (see rules.md).

### Written

```json
{ "id": "q4", "type": "written", "question": "Compare … in 3–4 sentences.", "modelAnswer": "…", "keyPoints": ["…", "…"] }
```

The student writes an answer, compares it with `modelAnswer` and grades themselves. `keyPoints` lists the 3–6 things a full answer must mention. Use `\n` in `modelAnswer` for paragraphs or points.

## Lesson

When the request has `"lesson"`, every exam file also gets a `lesson`, which the app shows before the exam. How to write it is in rules.md.

```json
"lesson": {
  "part": 1,
  "parts": 2,
  "pages": [
    {
      "title": "The Puritan age",
      "body": "From 1600 to 1660 English life was dominated by **Puritanism**…\n\n- **Personal righteousness**: …\n- **Civil liberty**: …",
      "check": { "type": "tf", "question": "…", "answer": true, "explanation": "…" }
    }
  ]
}
```

- `part` / `parts`: only when the request makes more than one exam. The lessons are a series: `part` is this lesson's number (1, 2, …) and `parts` is how many there are. Leave both out for a single exam.
- `pages`: in reading order. Each page has a `title`, a `body` and, optionally, one `check`.
- `body` is Markdown, with `\n` for line breaks in the JSON string:
  - paragraphs separated by a blank line (single line breaks are kept, for lines of poetry)
  - `### subheading`
  - `- bullet`, with two spaces before the dash for a sub-bullet
  - `1. numbered item`
  - tables: a `| A | B |` header row, then `|---|---|`, then one `| … | … |` row per line
  - `> quote`
  - `**bold**` and `*italic*`
  - nothing else: no HTML, images or links
- `check`: one quick question, `mcq` or `tf`, with the same fields as an exam question except `id`, `category`, `topic`, `difficulty` and `source`. Give it an `explanation`. Its text is plain, not Markdown.
- `spoken`: **Arabic lessons only, required on every page.** `{ "title": "…", "body": "…" }` is the same title and body with full tashkeel on every word. The app never shows it; the lesson's voice reads it, because the Arabic voice only pronounces correctly with full tashkeel. Keep it identical apart from the tashkeel: the same words, punctuation, line breaks and Markdown, so it splits into the same sentences (the checker compares them). The one exception: write numbers and years as fully vowelled words, because the voice garbles digits.

## Glossary

Every exam has a `glossary` (what goes in: "Glossary" in rules.md). The app underlines each term where it appears in the lesson and in the questions (after they're answered); tapping one shows its definition. It's never read aloud.

```json
"glossary": [
  { "term": "pastoral", "definition": "Poetry that idealizes the simple country life of shepherds, away from the city." },
  { "term": "volta", "definition": "The turn in a sonnet, where the argument or mood shifts." },
  { "term": "المنادى المضاف", "forms": ["منادى مضاف"], "definition": "المنادى الذي أُضيف إلى ما بعده، مثل: يا طالبَ العلم." }
]
```

- `term`: as it appears in the text. The app finds it as a whole word anywhere, ignoring case and tashkeel, and takes English plurals in -s/-es on its own.
- `forms`: other forms that appear in the text (another inflection, with or without ال, an irregular plural), if any.
- `definition`: one or two short sentences in the exam's language. Plain text, no Markdown.

## Request file (written by the app)

Path: `content/subjects/<subject>/requests/<id>.json`

- `status`: `pending`. Set it to `done` or `failed` when finished.
- `mode`: `generate`, `copy` or `edit`. An edit request has only `exam` (the exam's id), `material` (what the exam was made from) and `notes` (what to change); see SKILL.md 3c.
- `material`: what to read under `material/`: folder names (everything in the folder) or `<folder>/<file>` paths (just that file)
- `section`
- `language`: `ar`, `en` or `fr`
- `explanationLanguage`: `same`, `ar`, `en` or `fr`
- `notes`: free text from the user. Follow it.
- Generate mode: `exams`, `questionsPerExam`, `difficulty` (`easy`, `medium`, `hard` or `mixed`), `types` (any of `mcq`, `tf`, `fill`, `written`), `scope` (`split` or `full`)
- `avoidExams`: ids of existing exams whose questions must not be repeated (see step 3 in SKILL.md). Missing means every exam in the subject; an empty list means don't check.
- `lesson`: `brief`, `medium` or `detailed` to write a lesson with each exam (see rules.md), in generate and copy mode. Missing means no lesson.
- `answerLength`: `short`, `medium` or `long`: how long written questions' model answers are (see rules.md). Missing means `medium`.
- `answerWords`: `{ "min": …, "max": … }`, a word range for every model answer, chosen instead of `answerLength` (see rules.md). Usually missing.
- `audio`, `audioDone`, `model`, `effort`: for the app (the audio it records after you finish, and how it runs Claude Code). Ignore them.
- Copy mode: `copyFormat` (`original` or `mcq`)
- You add: `completedAt` and `result: { "exams": [...], "notes": "..." }`
