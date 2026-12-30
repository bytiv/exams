# Exams

A personal exam-prep app. You drop course material in, Claude Code turns it into exams, and you practise them here.

- **Local** (`npm run dev` → http://localhost:5173): create subjects, add material, generate exams, take them, and delete or restore things.
- **The phone page**: the published version, one `index.html` with every exam in it (read-only), on Azure at https://examsaudio15246.blob.core.windows.net/audio/index.html and on GitHub Pages. Material and the app never leave your PC.

## Setup

```sh
npm install
claude        # once, in this folder: accept the trust prompt so .claude/settings.json applies
npm run dev
```

## Making exams

1. Open a subject → **New exam** → drop the files → pick the effort → **Generate**.
2. Claude Code (Opus) runs on your PC, and the new exams appear in the list when it's done.
   You can also run `claude` in this folder yourself and type `/generate-exams`.

Everything is plain files in `content/subjects/<subject>/`: `material/`, `requests/` and `exams/`. Deleted items go to `trash/` until you empty it.

## Publish

Click **Publish** in the app (or run `npm run publish`). It commits a snapshot, builds one `index.html` with all exams, uploads it to Azure (always the same link), force-pushes it as the only file on the `gh-pages` branch (what GitHub Pages serves), and pushes `main`. Material is gitignored: it never leaves your PC.

One-time setup on GitHub: repo **Settings → Pages → Deploy from a branch → `gh-pages` / (root)**. The page is then at `https://<user>.github.io/<repo>/`.
