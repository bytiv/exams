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
- `lang`: `ar` or `en` (the request's `language`). The app shows `ar` right to left.
- `kind`: `generated`, or `copied` for exams copied from photos.
- `request`: the request id (its file name without `.json`).
- `icon`: one emoji that fits the topic.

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

Optional: `"answerBy": "claude"`, only in copied exams when the answer wasn't on the paper.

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
{ "id": "q3", "type": "fill", "question": "The ___ is the voice box; it contains the ___.", "answers": ["larynx", ["vocal cords", "vocal folds"]] }
```

Each `___` (three underscores) is one blank. `answers` has one entry per blank, in order. Use an array to list accepted alternatives. The app grades by closeness and forgives typos and diacritics, so list real alternatives (synonyms, with or without ال), not spelling variants.

### Written

```json
{ "id": "q4", "type": "written", "question": "Compare … in 3–4 sentences.", "modelAnswer": "…", "keyPoints": ["…", "…"] }
```

The student writes an answer, compares it with `modelAnswer` and grades themselves. `keyPoints` lists the 3–6 things a full answer must mention. Use `\n` in `modelAnswer` for paragraphs or points.

## Request file (written by the app)

Path: `content/subjects/<subject>/requests/<id>.json`

- `status`: `pending`. Set it to `done` or `failed` when finished.
- `mode`: `generate` or `copy`
- `material`: batch folder names under `material/`
- `section`
- `language`: `ar` or `en`
- `explanationLanguage`: `same`, `ar` or `en`
- `notes`: free text from the user. Follow it.
- Generate mode: `exams`, `questionsPerExam`, `difficulty` (`easy`, `medium`, `hard` or `mixed`), `types` (any of `mcq`, `tf`, `fill`, `written`), `scope` (`split` or `full`)
- `avoidExams`: ids of existing exams whose questions must not be repeated (see step 3 in SKILL.md). Missing means every exam in the subject; an empty list means don't check.
- Copy mode: `copyFormat` (`original` or `mcq`)
- You add: `completedAt` and `result: { "exams": [...], "notes": "..." }`
