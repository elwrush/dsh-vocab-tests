# ADR-0001: One item shape, and a proofreader that did not write it

**Status:** Accepted
**Date:** 2026-11-27
**Spec:** the teacher's own example —
`borborygmi: The rich grass diet caused the cow to emit constant borborygmi.
A: gas B: noise C: compost D: heat.` (answer: B)

## Context

Two shapes were tried against this test before the teacher settled it.

1. **Multiple-choice with four definitions** — the word, then four short
   definitions to choose between. Rejected: it turns every item into a reading
   comprehension of four definitions, and the definitions became the hard part.
2. **Paul Nation's receptive VLT in matching blocks** — six numbered words, three
   definitions, write the word's number. Rejected twice over: the teacher asked
   for one word per slide, and a block cannot honour a band quota of 8 + 2
   without either dropping items or printing a block with a single definition.

The teacher then gave the shape directly: one word, one **context sentence**, and
four **single-word meanings**, with the explicit warning that *the context
sentence should provide context but not give the meaning away*.

That warning is the whole difficulty of the item. A sentence can place a word in
a situation, and still leave four meanings thinkable; or it can describe the
meaning and leave one. The difference is not visible to the person who wrote the
sentence, which is why a second reader is needed.

## Decision

**1. There is one question type.** A target word, its part of speech, one
sentence that uses the word, and four single-word meanings A–D. Ten items per
paper.

**2. The meanings sit at B1 or below.** The only hard word on a slide is the one
being tested. The deck builder fails a gloss above B1, and fails a gloss whose
Oxford band disagrees with the paper.

**3. No gloss word may appear in its own sentence.** This is the commonest way an
item leaks: the moment the sentence says *gas*, the meaning *gas* is no longer a
test. The builder fails it on a word boundary.

**4. The sentence must leave the other three meanings thinkable.** This is the
rule that cannot be checked by counting, so it is checked by a reader: if a wrong
option could not plausibly follow from the sentence, the item tests elimination
rather than the word.

**5. Writing and proofreading are two stages, and the proofreader works blind.**
The proofreader:
  - is given a keyless copy of the paper (`_ref/blind-<level>.json`) — the words,
    sentences and options, with no `key` and no `answer`;
  - sits the paper, committing to one letter per item;
  - then judges each item: guessable from the sentence alone, only one defensible
    meaning, the sense and part of speech of the word as used, naturalness,
    whether the wrong options fit the sentence, and whether the key falls in a
    visible pattern.

**6. Where the two disagree, the item changes, not the key.** The writer's key is
an intention; a reader who lands on another letter has found an ambiguity, and an
ambiguity is a defect in the sentence or in a distractor. A key is never adjusted
to match a reader.

**7. The letter is drawn, never authored.** `scripts/assign-letters.js` draws ten
letters from a seeded bag, spread by at most one, no run of three, and moves each
correct gloss to its drawn letter. A writer who writes "B" has authored a pattern.

## Consequences

- Each paper costs one writing pass and one independent proofread; the defects a
  proofread raises are fixed in the paper and the deck is rebuilt.
- The proofreader's blind answers are the quality signal that a later marking
  pipeline can compare against.
- The item is a reading item as well as a vocabulary item. That is inherent: a
  context sentence is what distinguishes knowing a word from recognising it. The
  proofreader's `guessable` rating records how far each item leans toward
  inference, and an item rated 3 is rewritten rather than kept.
- No definition-writing is needed, so the option layer cannot become the
  difficulty, which is what defeated the first shape.
