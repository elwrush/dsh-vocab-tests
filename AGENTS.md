# AGENTS.md — DSH VOCAB TESTS

The weekly vocabulary entry ticket this Harness rebuilds natively. Ten
questions, sat by M2 and M3 every week, each question one target word in a
context sentence with four single-word meanings A–D. **The deck administers the
paper; the only printed sheet records ten letters.**

An item looks like this:

```
borborygmi

The rich grass diet caused the cow to emit constant borborygmi.

A  gas      B  noise
C  compost  D  heat
```

The sentence has to place the word without defining it: all four meanings must
be thinkable in that sentence, and only knowing the word settles which one is
right. The part of speech is not printed — the sentence shows how the word is
used.

## Layout

| Path | Holds |
| --- | --- |
| `tests/<date>-<level>.json` | One paper: ten items, the key letter, the bands, the focus |
| `data/oxford-levels.json` | Every word's Oxford 5000 band, built from Oxford's own PDFs |
| `tools/build-oxford-levels.py` | Builds that registry; the only place a band is decided |
| `scripts/assign-letters.js` | Draws the ten answer letters and places each key |
| `scripts/make-vocab-deck.js` | Builds the reveal.js deck from the two papers |
| `scripts/make-answer-sheets.js` | Prints one booklet per class, two pages per student (A/B) |
| `scripts/make-vocab-leaderboard.js` | Renders the A4 leaderboard poster from the standings view |
| `references/vocab-deck.css` | The exam components appended to the revealjs deck |
| `assets/` | Cover band (hero image), Cambridge and ACT logos |
| `SLIDES/VOCAB-<ddmmyy>/` | The built deck |
| `PDF/` | The printed answer-sheet booklets |
| `docs/adr/` | Decisions 0001–0002 |
| `docs/proofread/` | What each independent proofread found, and what changed |

## The weekly flow

1. **Write the two papers** — `tests/<date>-M2.json`, `<date>-M3.json`. Ten items,
   the band mix the level declares (M2: 8 B1 + 2 B2; M3: 5 B1 + 3 B2 + 2 C1), no
   word tested on both papers. Each item names its correct gloss in `key`; it
   never names a letter.
2. **Proofread them, independently** — a separate reviewer that did not write
   the items, working from a keyless copy of the paper, sits it blind and then
   judges each item. Its answer must match the key; where it does not, the item
   is ambiguous and the item changes, not the key. See ADR-0001.
3. **Draw the letters** — `node scripts\assign-letters.js --m2 … --m3 …`. Ten
   letters from a seeded bag, spread ≤ 1, no run of three, correct option moved
   to its drawn letter. The paper is rewritten in place.
4. **Build the deck** —
   `node scripts\make-vocab-deck.js --m2 tests\<date>-M2.json --m3 tests\<date>-M3.json --image assets\vocab-hero.png`.
   It validates both papers before writing: 10 items, the band mix, every word
   and every gloss checked against the Oxford registry, the sentence really using
   the word, no gloss printed inside its own sentence, one gloss per key, and
   balanced letters. A failure writes nothing.
5. **Print the answer sheets** — `node scripts\make-answer-sheets.js --test tests\<date>-M2.json`.
   One booklet per class, two A4 pages per student (A, then B), names and ids
   from `classlists`. Each booklet's page count is asserted against twice the
   roster size.
6. **Sit, scan, OCR, mark, publish** — not built yet.

## The paper

- **Ten items, one word each.** Numbers 1–10 run across both levels' papers
  separately; M2 and M3 sit different papers in the same week.
- **The context sentence uses the word and does not define it.** A sentence that
  describes the meaning ("he was very shy and would not speak") tests reading,
  not vocabulary. The four meanings must all survive the sentence grammatically
  and plausibly; that is what makes the item a vocabulary question.
- **The meanings are single words at B1 or below.** The only hard word on the
  slide is the one being tested. The validator fails a gloss above B1.
- **No gloss word may appear in the sentence.** The validator fails it if one
  does; it is the commonest way an item leaks its own answer.
- **The key is drawn, not authored.** `scripts/assign-letters.js` places each
  correct gloss; a writer never writes "B".

## The deck

- **One word per slide.** Word at 64pt under the level kicker, the sentence at
  30pt with the target in bold accent, four glosses in a two-column grid at 26pt,
  and a **10-second** countdown that beeps on the last **two** seconds only, then advances.
- **No part of speech is printed.** The sentence shows how the word is used; the
  `pos` field stays in the paper JSON as metadata for the item writer only.
- **The hero image is the front page.** It fills slide 1 and the title sits on
  it over a dark scrim. The scrim is a second `background-image` layer written by
  the generator — see the `position` entry under Gotchas.
- **One deck holds both levels.** Slide 1 is the cover, slide 2 chooses M2 or M3,
  then each level runs ready → Q1–10 → finished. 26 slides. No answers on
  screen; the key is in the paper JSON.
- The `<title>` is the deck's tab name, set to the paper's `test`
  (`VOCABULARY TEST 1`). No date is printed on any slide.
- The generator is a recipe over the `revealjs` skill: it copies the skill's
  `vendor/`, appends `quiz-deck.css` then `vocab-deck.css` to `base-styles.css`,
  and writes one `styles.css`.
- `check-overflow.js` and `check-design.js` from the skill are the two gates:
  no slide may overflow, and the size ladder is 18 / 26 / 30 / 48 / 64 / 100pt.
  A size within 12% of another fails the deck, so raising the glosses also raised
  the sentence, the divider notes and the countdown buttons.

## Publishing

- **Source repository:** `https://github.com/elwrush/dsh-vocab-tests` (`main`) —
  the papers, scripts, migrations and docs. It is source only; **it does not
  serve the slides.**
- **The slides live in the shared index:** `elwrush/dsh-slides`, published as
  `https://elwrush.github.io/dsh-slides/VOCABULARY-TEST-1/`. Every deck on this
  machine is in that index — grammar, spelling, current affairs, reading — and a
  second site for one subject is an index nobody looks at.
- **How it is deployed:** the built deck is copied into the lesson-plan repo as
  `PROJECTS/VOCABULARY/SLIDES/VOCABULARY-TEST-1`, then published from there:

  ```
  cd "C:\PROJECTS\DSH - LESSON PLANS"
  node gh-pages-deployer\bin\git-pages.mjs deploy VOCABULARY-TEST-1 --source "PROJECTS\VOCABULARY\SLIDES\VOCABULARY-TEST-1"
  ```

  The deployer resolves `old-origin` = `elwrush/dsh-slides` when the deck sits
  in that repo, and rebuilds that repo's landing page from its own git tree.
- **The old `dsh-vocab-tests` Pages site is gone** — its `gh-pages` branch was
  deleted, so `elwrush.github.io/dsh-vocab-tests/` 404s. `scripts/publish-pages.js`
  and `SLIDES/decks.json` were removed with it; do not reintroduce a second index.
- Once the deployer has run, the deck is index card #31 on that page, labelled
  from its folder name (`VOCABULARY-TEST-1`).

## The leaderboard

`node scripts\make-vocab-leaderboard.js` renders `vocab_entry_rankings` onto the
current-affairs poster — the same renderer the spelling leaderboard uses, so the
two look like one series. It writes **one A4 PDF and nothing else**.

- **It is never published.** A leaderboard is a sheet on a classroom wall, not a
  page on a website: a mark on a public URL is a different act from a mark on
  paper. There is no `--publish-dir`, no HTML copy and no card in the slides
  index; do not add one.
- **Podium is this week's winners, not a cumulative table.** The five are
  ordered by `rank_this_week`, so a pupil is measured against the paper they
  have just sat. MOVE is the change of place since last week and the LAST WEEK
  column is the place they held then (`—` when they were not ranked). **No score
  is printed anywhere on the board**; a mark belongs in `show-standings.js` or a
  report, not on the wall.
- With one paper marked, every winner is NEW and LAST WEEK is `—`; from the
  second paper the moves are real.
- **Most improved** is the top five by `improvement_net`, and it is empty until a
  student has sat two papers — the poster prints that reason rather than five
  blank rows. It is the one band where a number is the point, and it is a change
  in marks, not a mark.
- **`--demo`** renders the design from invented rows without touching the
  database, which is how the layout is reviewed before the first paper is marked.
  Its output belongs in `docs/design/`, never in `PDF/` with the real sheets.

## The printed sheet

- The **only** printed material: the current-affairs masthead, a **boxed**
  CLASS / ID / NAME row, ten shaded-number rows, and the instruction *Write only
  one letter — A, B, C or D — in each row. Do not write out words.*
- **One booklet per class**, named `<CLASS>-VOCABULARY-TEST-<n>-ANSWER-SHEET.pdf`.
- **Two pages per student, paired:** S1-A, S2-A, S1-B, S2-B, S3-A, S4-A, … The
  booklet's page count is twice the roster, so a missing or duplicated student
  fails the print instead of shipping.
- A boxed **A** or **B** sits in the top-right corner of every page.

## Database

Project `hdpwaqprrgnndkgzmnan`. Three objects, applied from
`db/migrations/2026-11-28-vocab-entry.sql`. The shape follows the spelling
project (`public.spelling` + `spelling_competitions` + `spelling_standings`),
which is this machine's standing implementation of cumulative and most-improved.

| Object | Kind | Holds |
| --- | --- | --- |
| `vocab_entry_tests` | table | One paper: level, year, term, week, band mix, the ten-letter `key` jsonb, `key_hash` |
| `vocab_entry_scores` | table | One **base** mark per student per paper. No per-item columns |
| `vocab_entry_rankings` | view | Cumulative, improvement and five ranks — computed, nothing stored |

- **`entry_id` is `<date>-<level>`** (`2026-11-27-M2`). A unique index on
  (level, academic_year, term, week) stops the same week holding two M2 papers.
- **Base marks only.** An entry ticket is ten letters; `response_id`
  (`CLASS|ENTRY|STUDENT`) names the OCR passage and is filled by a trigger.
- **Improvement is against the term's first paper**, exactly as
  `spelling_standings` does it: `improvement_net = cumulative − baseline × entries_sat`.
  It is **null until two papers are sat**, never zero, so "nothing yet" cannot be
  read as "no improvement".
- **Ranks are partitioned by class and by level, never school-wide.** Spelling
  can rank the whole school because every class sits one paper; here M2 and M3
  sit different papers, so a school-wide rank would compare two tests. Five
  ranks: `rank_cumulative`, `rank_level_cumulative`, `rank_this_week`,
  `rank_improvement`, `rank_level_improvement`.
- **Absentees are excluded**, not scored zero: the view filters `status = 'marked'`.
- **INSERT only** for marks: a second mark for the same student and paper is
  refused by the unique key. Papers are upserted; marks are not.

Two scripts read and write it:

```
node scripts\register-paper.js --m2 tests\<date>-M2.json --m3 tests\<date>-M3.json
node scripts\show-standings.js [--term "Term 2"] [--level M2] [--class M2-4A] [--week 1]
```

`tools/test-standings.js` proves the view before any real marking exists: it
inserts a throwaway term, checks cumulative, improvement, the tie and the
exclusion of absentees, then deletes everything it inserted.

## The band registry

`data/oxford-levels.json` is built by `tools/build-oxford-levels.py` from two
Oxford University Press PDFs in `_ref/`:

| File | Sections used |
| --- | --- |
| `oxford3000-by-cefr.pdf` | A1, A2, B1, B2 |
| `oxford5000-by-cefr.pdf` | B2, C1 (the additional 2000) |

- **Lowest band wins** where a word is listed twice: a word met at A2 is not a
  B1 target.
- **`_ref/` is scratch and is not committed.** To rebuild the registry, download
  the two PDFs from the Oxford Learner's Dictionaries word lists into `_ref/` and
  run the builder.
- The registry is also the gate the decks use: a word whose Oxford band
  disagrees with the paper fails the build.

## Gotchas, each of which cost a round

- **A CSV mirror of the word lists is not the word list.** The first registry was
  built from a widely used GitHub CSV of the Oxford 3000/5000 and it had no
  `enough`, no `less` and no `proof`, so a legitimate A1 gloss failed the band
  gate while the item looked fine. Oxford's PDFs are the authority.
- **Oxford's PDFs mark a sense in brackets** — `kind (type) n.`, `light (not
  heavy) adj.` — and write the part of speech with slashes and commas
  (`less det./pron., adv.`). A parser that strips only a trailing `n.` quietly
  drops every such word. The builder strips the bracket, then validates each
  part-of-speech token, and reports per-section counts so a parsing loss is
  visible.
- **Plural glosses are not in the registry.** `signs` is not a headword; `sign`
  is. Write the gloss in the singular even when the sentence's word is plural.
- **Chrome caches `styles.css` between headless runs.** A CSS rebuild can
  screenshot identically; pass a fresh `--user-data-dir` before believing it.
- **Ghostscript needs forward slashes** in the path inside its `-c` string, and
  `-dNOSAFER` to read a PDF at all.
- **Chrome will not overwrite an existing PDF.** Delete the target first, then
  print, and reject a file whose mtime predates the run.
- **`decktape` writes screenshots into the directory it is given** and names them
  by the requested index, not the reveal slide number.
- **A `position` value on a slide section breaks the whole deck, silently.** A
  full-bleed cover first used a `position: relative` section plus a scrim child.
  Reveal keeps every slide absolutely positioned in one row; the cover left the
  row and dragged every later slide about 835px down, so each screenshot came
  back white — and `check-overflow` and `check-design` both passed, because the
  boxes were the right size, just off-screen. The scrim is now a second
  `background-image` layer on the section and the CSS sets no `position` at all.
  **When screenshots come back blank, read a slide's `getBoundingClientRect()`
  before touching the content.**

- **select=* 404s on this project; name the columns.** vocab_entry_tests?select=*
  answered 404 while ?select=entry_id answered 200 on the same table, which
  reads exactly like a missing table. Probe with a column, not with *, before
  concluding an object was not created.
- **supabase_sql executes but returns no rows.** A select count(*) reports
  "SQL ok … 0 row(s) / No rows returned (normal for DDL)", so it is a way to
  apply DDL and a blind way to read data. Verify through PostgREST instead.

## Status

Built and verified 2026-11-27: two papers (M2, M3) to the band mix, each
independently proofread blind three times with the findings applied, the 26-slide deck
(10-second clock, beeps on the last two seconds, no part of speech, full-bleed hero cover), four class
answer-sheet booklets (M2-4A, M3-3A, M3-4A, M3-5A), and the Oxford band registry
rebuilt from Oxford's PDFs. The deck is published in the shared index as
`https://elwrush.github.io/dsh-slides/VOCABULARY-TEST-1/`; the leaderboard is a
printed A4 sheet only and is not on the web. Both keys are registered in Supabase. The answer-letter draw was measured over
20,000 papers and corrected: it now draws which two letters take three slots
(A 25.01 / B 25.01 / C 24.98 / D 25.00%).

Not built: the ten-row OCR recipe and the model-marking path that writes into
vocab_entry_scores. The tables and the standings view are live and hold both
papers' keys; no marks have been written yet.
