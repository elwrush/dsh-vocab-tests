# ADR-0002: The bands come from Oxford's PDFs, and the gloss ceiling is B1

**Status:** Accepted
**Date:** 2026-11-27

## Context

The teacher's level quota — *M2 uses 8 B1 words, 2 B2 words; M3 uses 5 B1, 3 B2,
2 C1* — is a claim about **the Oxford 5000**, not about a general impression of
difficulty. A paper can only be checked against that claim if every word's band
is recorded, and the record has to come from Oxford.

Two sources were tried.

- A **CSV mirror** of the Oxford 3000/5000, widely used on GitHub. It had no
  `enough`, no `less` and no `proof`. A legitimate A1 gloss was rejected by the
  band gate because the mirror did not list it; the item was fine and the data
  was wrong. Silently missing rows are the worst property a gate can have.
- Oxford University Press's own **`The Oxford 3000 by CEFR level`** and
  **`The Oxford 5000 by CEFR level`** PDFs. These are the published lists, split
  into A1/A2/B1/B2 and B2/C1 respectively, and they contain the words the mirror
  lost.

Two parsing traps sit in those PDFs and each one costs a round:

- A sense is marked in brackets — `kind (type) n.`, `light (not heavy) adj.` — so
  a parser that strips only a trailing part of speech drops every such word.
- The part of speech is written with slashes and commas — `less det./pron., adv.`
  — so a pattern that allows only `n.`, `v.` and `adj.` drops those too.

## Decision

**1. `data/oxford-levels.json` is built only from Oxford's two PDFs**, by
`tools/build-oxford-levels.py`. No mirror is read.

**2. The lowest band wins.** Where Oxford lists a word at more than one level,
the word takes the lowest. A word met at A2 is not a B1 target, and a paper that
counted it as one would overstate its difficulty.

**3. Both sides of an item are checked.** The target word must carry the band the
paper declares; every meaning option must be at **B1 or below**, so that the
meaning layer is never the difficulty.

**4. A disagreement fails the build.** The deck builder reads the registry and
refuses a paper whose declared band differs from Oxford's. A paper cannot be
printed with a band claim that the data does not support.

**5. The builder reports per-section counts.** A parse loss shows up as a section
whose word count has dropped, which is how the bracket and slash traps were found
after they had silently discarded words.

## Consequences

- The registry is a build artefact: regenerate it when Oxford publishes a new
  edition, and re-run the deck build; a word whose band has moved fails loudly.
- `_ref/` is scratch and not committed. The two PDFs are downloaded once from the
  Oxford Learner's Dictionaries word lists.
- The British spellings in the papers (`summarise`, `neighbour`, `apologise`) are
  what the PDFs carry; the validator folds the regular American correspondences
  when it looks a word up, so both spellings resolve to one band.
- Because the gloss ceiling is B1, an item whose natural one-word gloss is B2
  cannot be written. When that happens the word is replaced rather than the rule
  relaxed: a B2 gloss would make the test partly a test of the gloss.
