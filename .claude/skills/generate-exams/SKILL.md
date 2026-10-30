---
name: generate-exams
description: Generate exams for the exams app from course material (or copy a real exam from photos), and fix questions flagged in the app. Use for /generate-exams, "generate the exams", "process the requests", or when requests are pending in content/subjects/*/requests/.
argument-hint: "[subject/requestId | subject/flags]"
---

# Generate exams

The app (local mode) writes requests. You turn them into exam files, which the app shows right away.
Before writing anything, read `format.md` (file formats) and `rules.md` (how to write questions) in this folder.

## 1. Find the work

- Requests: `content/subjects/*/requests/*.json` with `"status": "pending"`: new exams (`generate`), copies of a real exam (`copy`), or edits of an existing exam (`edit`).
- Flagged questions: questions with a `"flag"` field in `content/subjects/*/exams/*.json` (search for `"flag"`).
- Arguments: $ARGUMENTS. Given `<subject>/<requestId>`, do only that request: no other requests and no flagged questions. Given `<subject>/flags`, fix only the flagged questions in that subject (step 5). Given nothing, do all of the above.
- If there's nothing to do, say so and stop.

The app runs up to three of these at once, each on its own request, so other runs may be writing exams in the same subject while you work:

- Give each new exam a file name that isn't taken yet (`ls content/subjects/<subject>/exams/`). Never overwrite an exam file you didn't write: if a write fails because the file already exists, pick another name (add `-2`).
- Keep your scratch files under `.cache/<requestId>/` (for flagged questions, `.cache/<subject>-flags/`), as in the commands below.

For each request, read `content/subjects/<subject>/subject.json` and the request file.

## 2. Read the material

Only what `material` lists. A folder name (`2026-10-16`) means everything in `content/subjects/<subject>/material/<folder>/` (including subfolders); a path (`2026-10-16/Lecture 1.pdf`) means only that file. A batch may have a hidden `.title` file: that's the user's name for the material (e.g. "Lecture 5"). Use it as context, e.g. in exam titles.

- Images: read each one. Photos of screens, projector slides and handwriting are normal. Skip anything you can't read with confidence. To make out small or unclear text (small print, handwriting), crop and enlarge that part, then read the crop:
  `identify "<file>"` for the size, then `mkdir -p .cache/<requestId>/crops && convert "<file>" -crop <w>x<h>+<x>+<y> -resize 200% .cache/<requestId>/crops/<short-name>.png`
- PDFs: read them. Arabic PDFs exported from Word often have a broken text layer (`عمى` for `على`, `ىو` for `هو`). If the text looks garbled, render the pages and read the images instead:
  `mkdir -p .cache/<requestId>/pages && pdftoppm -r 100 -png "<file>" .cache/<requestId>/pages/<short-name>`
- `.pptx` / `.docx`: `node scripts/extract-text.mjs "<file>"`
- `.zip`: `unzip -o -q "<file>" -d .cache/<requestId>/unzip/<short-name>`, then read what's inside.
- `.md` / `.txt`: read directly.
- Skip duplicates, such as a zip of files that are already extracted next to it, or a PDF print of a `.md` you already read.

Some files are the professor's exercise sheets or past exams. They show what kind of questions to expect, so mirror that style.

## 3. Generate mode (`"mode": "generate"`)

1. List the main topics in the material, weighted by how much material covers each.
2. Plan the exams:
   - `scope: "split"`: each exam gets its own topics, balanced in size. Name each exam after its topics.
   - `scope: "full"`: every exam covers all topics, with different questions.
   - Repeats: run `node scripts/existing-questions.mjs <subject> <requestId>`. It prints the questions of the exams the user chose not to repeat (`avoidExams`). Don't ask any of them again, even reworded. Testing the same idea from a clearly different angle is fine.
3. Difficulty: `easy`, `medium` or `hard` means every question is that level. `mixed` means a random mix of all three, roughly a third each, varied between exams.
4. Types: use only those in `types`. When several are allowed, make most questions multiple choice unless the notes say otherwise.
5. Write one file per exam (see format.md): exactly `questionsPerExam` questions each, in `language`, with explanations in `explanationLanguage` (`same` means the exam's language). Follow rules.md and the request's `notes`. Arabic questions also get their fully vowelled `spoken` copy.
6. Lesson: if the request has `lesson`, add one to each exam after writing its questions (see "Lessons" in rules.md). Check that every question can be answered from the lesson. For Arabic lessons, give every page its fully vowelled `spoken` copy. With several exams, write the lessons in order as one series, so later parts build on earlier ones instead of repeating them.
7. Glossary: once an exam's questions (and lesson) are written, give it a `glossary` of its hard words and terms (see "Glossary" in rules.md).

## 3b. Copy mode (`"mode": "copy"`)

The material is photos or screenshots of a real exam (for example last year's midterm).

- Copy it exactly: same questions, order, wording and options. Don't improve, rebalance or add questions. Write one exam file per source exam, set `"kind": "copied"`, and title it like "Midterm 2025 (copied)".
- Types: multiple choice becomes `mcq`, true/false becomes `tf`, complete/fill-in becomes `fill`, and define/explain/essay becomes `written`. If `copyFormat` is `"mcq"`, turn non-MCQ questions into `mcq` and write the wrong options following rules.md.
- Answers: solve every question yourself, from the material (or from your knowledge of the subject if the material doesn't cover it). Ignore any answers marked or written on the paper (ticks, circles, a student's writing): the photos are often a student's paper, and their answers can be wrong. Don't spend time reading the marks.
- Give every question a short explanation. Written questions get a model answer as long as `answerLength` (or the word range in `answerWords`) says (rules.md), unless the paper gives one.
- Glossary: add one, as in generate mode (step 7).
- Lesson: if the request has `lesson`, add one after copying the questions (see "How to write lessons" in rules.md). It teaches the topics the exam's questions cover, so the student can learn them first and then answer every question. The material is usually only the exam itself, so teach from well-established knowledge of the subject, plus any course material the request lists. Teach each topic as a whole instead of answering the questions one by one. Check that every question can be answered from the lesson.

## 3c. Edit mode (`"mode": "edit"`)

The user asks for a change to an existing exam. `exam` is its id (`exams/<exam>.json` in this subject) and `notes` says what's wrong or what to change. The app has already put a copy of the current version in Trash.

- Read the exam. Read the material in `material` (what the exam was made from) wherever you need facts.
- Change only what the notes ask for, and leave everything else exactly as it is. If a note points out a mistake, fix it, and also fix the same mistake anywhere else in the exam.
- Keep the `id` of every question you keep, because saved progress is keyed by it. A replaced question gets a new id (the next free `q<n>`). Keep the number of questions unless the notes say otherwise.
- Follow rules.md as for new exams: option lengths, explanations, the lesson rules, and for Arabic the `spoken` copies of everything you change.
- If you fix a flagged question, delete its `flag`.
- Finish as in step 6, with `result.exams: [<exam>]` and `result.notes`: one or two plain sentences on what you changed.

## 4. Checks

A hook checks each exam file as you write it. It reports only real problems: broken format, answers you could guess from option length, and "all of the above"-style options. Fix exactly what it reports and don't rewrite other questions. If it says a file isn't improving, stop and mention the remaining issue in the request's result notes.
To check by hand: `node --no-warnings scripts/validate.ts <file>`

## 5. Flagged questions

Rewrite each flagged question to fix what its `flag.reason` says. Keep its `id`, then delete the `flag` field.

## 6. Finish

- Update each request you handled: `"status": "done"`, `"completedAt"`, and `"result": { "exams": [<exam ids>], "notes": "<anything the user should know>" }`. Omit `notes` when there's nothing to say. If a request can't be done, set `"status": "failed"` and give the reason in `result.notes`.
- Get timestamps with `date -Iseconds` and dates with `date +%F`.
- Reply with a short summary: each exam's title and question count (and lesson pages, if any), plus anything you skipped.
