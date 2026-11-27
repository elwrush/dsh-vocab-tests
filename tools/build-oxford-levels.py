#!/usr/bin/env python
"""Build data/oxford-levels.json from Oxford University Press's own word-list PDFs.

The paper records one CEFR band per target word and one per meaning option, and
both have to come from Oxford's tagging rather than from memory. This script is
the one place that mapping is built.

Sources (downloaded once into _ref/, which is scratch and not committed):

  * The_Oxford_3000_by_CEFR_level.pdf - the Oxford 3000 split into A1, A2, B1
    and B2 sections. This is where A1-B2 come from.
  * The_Oxford_5000_by_CEFR_level.pdf - the additional 2000 words that take the
    list to the Oxford 5000, split into B2 and C1. This is where C1 comes from.

A word Oxford lists twice keeps the LOWEST band, because the paper asks whether a
word is known at a level, and a word met at A2 is not a B1 target.

An earlier attempt built this from a CSV mirror of the same lists and was wrong:
the mirror had no "enough", no "less" and no "proof", so a legitimate A1 gloss
failed the band gate and a B2 word would have been tagged lower than it is. The
PDFs are the authority; the mirror is not used at all.

Output: data/oxford-levels.json, { "<word>": { "level": "B1", "pos": [...] } }.
"""

import json
import pathlib
import re

import fitz

ROOT = pathlib.Path(__file__).resolve().parent.parent
REF = ROOT / "_ref"
OUT = ROOT / "data" / "oxford-levels.json"

BANDS = ["A1", "A2", "B1", "B2", "C1"]
SOURCES = [
    ("oxford3000-by-cefr.pdf", ["A1", "A2", "B1", "B2"]),
    ("oxford5000-by-cefr.pdf", ["B2", "C1"]),
]

POS_WORDS = {"n", "v", "adj", "adv", "prep", "conj", "pron", "det", "number",
             "exclam", "modal", "auxiliary"}
# A trailing run of part-of-speech tokens, with Oxford's slashes ("det./pron.")
# and commas ("n., v."). The run is validated token by token after the match, so
# a word is never truncated on a coincidence.
POS_TAIL = re.compile(r"((?:\s*[,/]?\s*[A-Za-z]+\.)+)\s*$")
# Oxford marks a sense in brackets: "kind (type) n.", "light (not heavy) adj."
SENSE_GLOSS = re.compile(r"\s*\([^)]*\)")
WORD_OK = re.compile(r"^[a-z][a-z'\u2019\- ]*$")
PAGE_NUMBER = re.compile(r"^\d+\s*/\s*\d+$")
SKIP = re.compile(r"^(the oxford|oxford university|photocopiable|©|\u00a9)", re.I)


def strip_pos(line):
    """Split 'kind (type) n.' into ('kind', {'n'}) ... or ('kind', set())."""
    cleaned = SENSE_GLOSS.sub("", line).strip()
    match = POS_TAIL.search(cleaned)
    if not match:
        return cleaned, set()
    tokens = {token.lower() for token in re.findall(r"[A-Za-z]+", match.group(1))}
    if not tokens or not tokens <= POS_WORDS:
        return cleaned, set()
    return cleaned[:match.start()].strip(), tokens


def parse_pdf(path, bands):
    """Return {band: {word: set(pos)}} for the sections this PDF carries."""
    found = {band: {} for band in bands}
    current = None
    for page in fitz.open(path):
        for raw in page.get_text("text").splitlines():
            line = raw.strip()
            if not line:
                continue
            if line in bands:
                current = line
                continue
            if not current or PAGE_NUMBER.match(line) or SKIP.search(line):
                continue
            word, pos = strip_pos(line)
            word = word.strip().lower().replace("\u2019", "'")
            if not word or not WORD_OK.match(word) or len(word) > 28:
                continue
            found[current].setdefault(word, set()).update(pos)
    return found


def main():
    registry = {}
    per_source = []

    for name, bands in SOURCES:
        path = REF / name
        if not path.exists():
            raise SystemExit(f"missing source PDF: {path}")
        found = parse_pdf(path, bands)
        counts = "  ".join(f"{band} {len(found[band])}" for band in bands)
        per_source.append(f"{name}: {counts}")
        for band, words in found.items():
            for word, pos in words.items():
                entry = registry.setdefault(word, {"level": band, "pos": set()})
                if BANDS.index(band) < BANDS.index(entry["level"]):
                    entry["level"] = band
                entry["pos"] |= pos

    if not registry:
        raise SystemExit("no words parsed; check the PDFs in _ref/")

    out = {
        "source": "Oxford University Press, The Oxford 3000 by CEFR level and "
                  "The Oxford 5000 by CEFR level (additional 2000). Lowest band "
                  "wins where a word is listed twice.",
        "words": {word: {"level": entry["level"], "pos": sorted(entry["pos"])}
                  for word, entry in sorted(registry.items())},
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, indent=0, ensure_ascii=False) + "\n", encoding="utf-8")

    counts = {}
    for entry in registry.values():
        counts[entry["level"]] = counts.get(entry["level"], 0) + 1
    print(f"  wrote {OUT}  {len(registry)} words  " +
          "  ".join(f"{band} {counts.get(band, 0)}" for band in BANDS))
    for line in per_source:
        print("  " + line)


if __name__ == "__main__":
    main()
