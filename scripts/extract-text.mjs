// Prints the text of .pptx / .docx files (slide by slide) so Claude can read them without extra tools.
//   node scripts/extract-text.mjs <file.pptx|file.docx>...
import { execFileSync } from 'node:child_process'

const decode = (s) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')

/** Joins the text runs of each paragraph (<a:p>/<w:p>) into one line. */
const paragraphs = (xml, p, t) =>
  xml
    .split(`</${p}>`)
    .map((chunk) => [...chunk.matchAll(new RegExp(`<${t}(?: [^>]*)?>([^<]*)</${t}>`, 'g'))].map((m) => decode(m[1])).join(''))
    .filter((line) => line.trim())
    .join('\n')

const slideNumber = (name) => Number(/(\d+)\.xml$/.exec(name)[1])

for (const file of process.argv.slice(2)) {
  const entries = execFileSync('unzip', ['-Z1', file], { encoding: 'utf8' }).split('\n')
  const unzip = (entry) => execFileSync('unzip', ['-p', file, entry], { encoding: 'utf8', maxBuffer: 64 << 20 })
  console.log(`# ${file}`)
  if (/\.pptx$/i.test(file)) {
    const slides = entries.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => slideNumber(a) - slideNumber(b))
    for (const slide of slides) {
      console.log(`\n## Slide ${slideNumber(slide)}\n${paragraphs(unzip(slide), 'a:p', 'a:t')}`)
      const notes = `ppt/notesSlides/notesSlide${slideNumber(slide)}.xml`
      if (entries.includes(notes)) {
        const text = paragraphs(unzip(notes), 'a:p', 'a:t')
        if (text) console.log(`(notes) ${text}`)
      }
    }
  } else if (/\.docx$/i.test(file)) {
    console.log(paragraphs(unzip('word/document.xml'), 'w:p', 'w:t'))
  } else {
    console.log('(unsupported: only .pptx and .docx)')
  }
  const media = entries.filter((n) => /\/media\//.test(n))
  if (media.length)
    console.log(`\n(${media.length} embedded image(s). To look at them: unzip -o -q "${file}" '*/media/*' -d .cache/media)`)
}
