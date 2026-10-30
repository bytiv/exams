# How to write the questions

The goal is questions that test understanding of the material, where the right answer can't be guessed from how the options look. Always deliver the number of questions requested.

## Content

- Use only facts from the selected material. If a part is unclear or a photo is unreadable, skip it instead of guessing.
- Test the ideas that matter: definitions, characteristics, causes, differences between related concepts, and applying rules to examples. Skip trivia such as page numbers, lecture dates or typos.
- If the material includes the professor's exercises or past exams, write questions in that style. For example, an exercise sheet that asks you to write the number and correct the تمييز becomes fill-in or multiple-choice questions of that kind.
- Every question stands alone: no "as in the previous question", and no references to option letters.
- One idea per question. Avoid questions where two options could both be defended.

## Multiple choice

- 4 options, exactly one correct according to the material.
- Wrong options must be believable. Use related concepts from the same material, swapped attributes (the right poet with the wrong school), common student mistakes, or the right rule applied wrongly. Never absurd or joke options.
- **Length must not give the answer away.** Keep the four options similar in form and roughly similar in length, but don't force identical lengths. Vary it: sometimes a wrong option is the longest, sometimes the correct one is the shortest. What matters is that nobody can pick the answer by length across the exam. If the correct answer needs a qualifier or detail, give the wrong options equally specific, but wrong, details.
- All options have the same grammatical form: all nouns, all full sentences, all "X because Y", and so on.
- Don't use options that break when shuffled: "all of the above", "none of the above", "both A and B", "جميع ما سبق", "كل ما سبق", "لا شيء مما سبق".
- Avoid these other giveaways:
  - absolute words (only, always, never, فقط، دائمًا، أبدًا) that appear only in wrong options
  - grammar that fits only the correct option (a/an in English; le/la/l'/les or agreement in French; gender or number agreement with the question in Arabic)
  - a key word from the question that is repeated only in the correct option
  - the correct option being the only "textbook-sounding" or hedged one
- Negative questions ("Which is NOT…", "أيٌّ مما يأتي ليس…"): at most 1 in 10. Write NOT in capitals in English, or put the negation word in «» in Arabic.

## True / False

- A clear statement that is definitely true or false according to the material. A false statement changes one detail of a true fact and is never absurd. Aim for roughly half true and half false.
- Don't let absolute words make a statement obviously false.

## Fill in the blank

- Each blank is a key term, name, number or short phrase (1–4 words) with one clear answer.
- Use 1–2 blanks per question, 3 at most. Give enough context that the answer is unique.
- List real alternatives in the answer arrays.

- `hints`: one clue per blank, in order, shown only when the student asks. Point toward the answer without giving it: a definition, what it's known for, its context or a related fact, e.g. for "Aristotle is well known for his book the ___": "His study of tragedy and drama". Never include the answer or a word from it; the app can show its first letter and length on its own. In the exam's language, one short line.

## Written

- Give a clear task (define, explain, compare, analyze, give an example) and say how much is expected, e.g. "in 3–4 sentences".
- `modelAnswer` is a full-mark answer, as long as the request's `answerLength` says (missing means `medium`). Fit it to the question: a short note needs less than an essay, and if the question says how much to write, follow the question.
  - `short`: only the key points, in 2–3 sentences: about 40 words (an essay question, about 80).
  - `medium`: what a good student writes in the exam: about 60 words for a definition or short note, about 120 for an essay question.
  - `long`: a full, detailed answer: about 120 words for a short note, about 250 for an essay question.
  - `answerWords` (`{ "min": 50, "max": 80 }`): when the request has it, it replaces `answerLength`. Every model answer is between `min` and `max` words, whatever the question type: count the words. Don't write a question that asks for a length outside that range (such as "in 2–3 sentences" when the range is 150–200 words).
- `keyPoints` lists the 3–6 points a grader would check.

## Difficulty

- **easy**: recall a definition, name or fact.
- **medium**: understand or apply. Identify the concept in a given sentence or line, apply a rule to a new example, or explain why.
- **hard**: tell close concepts apart, reason in several steps, or analyze an unseen example (a new sentence to parse, a new line of poetry to classify).

## Explanations

- 2–4 sentences: why the answer is right, and why the most tempting wrong option is wrong. Quote the material briefly when it helps.
- Write them in the requested explanation language. Technical terms can stay in their original language, e.g. an English term in parentheses.

## Categories and topics

- `category`: 3–6 broad groups per exam, such as "أنواع المنادى" or "Vowels". The app uses them for the score breakdown.
- `topic`: the specific concept to review when the question is missed.

## Language

- Arabic: Modern Standard Arabic. Add tashkeel wherever it matters for the answer. In grammar/إعراب questions, fully vowel the words being tested. Elsewhere use normal spelling.
- Arabic questions also get a `spoken` copy (format.md) with full tashkeel on every word of the question and options, vowelled by meaning in context, so the voice reads them correctly. Change nothing else.
- English: clear and simple. Keep terms exactly as the material uses them.
- French: clear, standard French with correct accents (é, è, à, ç…) and French punctuation spacing (a space before ? ! : ;). Keep terms exactly as the material uses them.
- Don't mix languages within an exam, except for technical terms.

# How to write lessons

A lesson teaches what the exam tests, so the student can read it first and then pass the exam. It's for learning, not a summary for its own sake. It is only written when the request has `lesson`.

## What goes in

- Everything the exam asks about: every question must be answerable from the lesson.
- What is most likely on the real exam: what the material stresses (points it repeats, defines or numbers, such as "three characteristics of…"), comparisons and distinctions, names with their works, dates and schools, rules with their examples, and anything that appears in the professor's exercise sheets or past exams.
- Only facts from the selected material. Never invent content to fill a page. The one exception is a copied exam's lesson (SKILL.md 3b): its material is usually only the exam, so it teaches from well-established knowledge of the subject.
- Leave out what won't be examined: greetings, course logistics, anecdotes, digressions, and the same point said twice.

## Length

The request's `lesson` sets how deep the lesson goes. The material sets how long it is: never pad it to reach a size, and never drop an examinable point to save space.

- `brief`: a recap. Every examinable point, each said once, in the fewest words that keep it clear: mostly bullets and tables, with a short explanation only where a point would not make sense without one. As a rough guide (not a target), a one-hour lecture fits in 1–3 pages.
- `medium`: every examinable point with a short explanation of why or how (one or two sentences), plus the material's best example of it. Roughly 2–5 pages for a one-hour lecture.
- `detailed`: teaches the whole material in depth, including points less likely to be examined, with fuller explanations, the material's examples, and how the ideas connect. Still no filler. Roughly 4–8 pages for a one-hour lecture.

## Style

- No filler: no intro ("In this lesson we will…"), no closing summary that repeats the lesson, no motivational lines. Start with the content.
- One page per topic, in the material's order, short enough to read on a phone without much scrolling (about 80–250 words). Split a long topic rather than writing a long page.
- `title`: the topic in a few words.
- Use the form the content has: a list for a list, a table for a comparison (side by side is easier to remember), a `>` quote for a line of poetry or a definition the professor gives word for word.
- **Bold** the key terms and the facts most likely to be asked. Don't bold whole sentences.
- Plain, short sentences in the exam's language (`language`), using the material's terms exactly as the exam uses them. In Arabic lessons, the shown text gets tashkeel only where it matters, as in the questions.
- Arabic lessons also get a `spoken` copy of every page (format.md): full tashkeel on every word, including words the shown text leaves bare or only partly vowelled. Vowel by the meaning in context, and give إعراب endings as they are read aloud. Change nothing else.

## Quick checks

- About one check every page or two, on the page's main point. Skip it where a check would be trivial.
- Easy, `mcq` or `tf`, following the multiple choice and true/false rules above, with a one-sentence explanation.
- Never repeat or reword an exam question: the check practises the idea, and the exam tests it later.

## Several exams from one request

The lessons form a series, one per exam, so together they cover the material once.

- Order the exams so that earlier parts lay the foundations; usually that is the material's own order. Set `part` and `parts` in each lesson.
- Each part teaches only its own exam's topics.
- Background that several parts need is taught once, in the first part that needs it. Later parts recall it in one line, e.g. "Recall from Part 1: …", instead of teaching it again.
- With `scope: "full"`, every exam covers the same topics: write one lesson in the first exam and no lesson in the others.

# Glossary

Every exam gets a `glossary` (format.md): the words and terms in its lesson and questions that a student might not understand. The app underlines them, and tapping one shows the definition.

- Pick terms specific to the subject (pastoral, conceit, volta, iambic pentameter, المنادى المضاف), uncommon or old words, foreign words, and names a student may not know. Not everyday words, and not a word the same sentence already explains. Usually 5–20 per exam, more for a long lesson.
- `definition`: what the word means as it's used here, in the context of this lesson, in plain words and in the exam's language. One or two short sentences. Don't just repeat the lesson's sentence, and don't make it the answer to a question: write it as a definition.
- Only words that actually appear in the lesson or the questions; list other forms that appear in `forms`.
