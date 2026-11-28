#!/usr/bin/env node
'use strict';

/**
 * Build the vocabulary entry-ticket deck: one reveal.js deck holding the week's
 * M2 and M3 papers, ten questions each, administered from the screen while the
 * students write only letters on the printed 10-row sheet.
 *
 * THE ITEM: one target word, one context sentence that uses it, and four
 * single-word meanings A-D. The sentence has to locate the word without
 * defining it - the glosses are all thinkable in that sentence, and only knowing
 * the word settles which one is right.
 *
 * A RECIPE on top of the revealjs skill, like make-grammar-deck.js: it copies
 * the skill's vendor/, appends quiz-deck.css and vocab-deck.css to
 * base-styles.css, and writes the result as the deck's styles.css.
 *
 * Usage
 *   node make-vocab-deck.js --m2 <file> --m3 <file> [options]
 *
 * Options
 *   --m2 <file>       the M2 paper JSON (required)
 *   --m3 <file>       the M3 paper JSON (required)
 *   --out <dir>       deck folder. Default: SLIDES/VOCAB-<ddmmyy> under the cwd.
 *   --image <file>    the cover band image.
 *   --levels <file>   Oxford band registry. Default: data/oxford-levels.json.
 *   --beep-from <n>   beep for the last n seconds. Default 2.
 *   --advance <ms>    wait after zero. Default 1200.
 *
 * Nothing is written unless both papers pass validation.
 */

const fs = require('fs');
const path = require('path');

const REVEAL_ROOT = process.env.REVEALJS_ROOT
  || 'C:\\PROJECTS\\DSH-PLUGINS\\revealjs-dsh\\plugin\\assets\\revealjs';

const BANDS = ['A1', 'A2', 'B1', 'B2', 'C1'];
const OPTION_CEILING = 'B1';
const LETTERS = ['A', 'B', 'C', 'D'];
const POS = ['noun', 'verb', 'adjective', 'adverb', 'preposition', 'conjunction', 'pronoun', 'determiner', 'number'];

function fail(message) {
  throw new Error(message);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function fileStamp(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) fail(`date is not YYYY-MM-DD: ${isoDate}`);
  return `${match[3]}${match[2]}${match[1].slice(2)}`;
}

/* ---------------------------------------------------------------------------
 * Oxford band lookup
 *
 * The registry is keyed by the spelling Oxford's own PDFs use, which is British.
 * The folds below are the regular spelling correspondences only; they are not a
 * dictionary, and a word that survives them unchanged is looked up as written.
 * ------------------------------------------------------------------------- */
function fold(word) {
  return String(word).toLowerCase().trim()
    .replace(/ization\b/g, 'isation')
    .replace(/ize\b/g, 'ise')
    .replace(/yze\b/g, 'yse')
    .replace(/lled\b/g, 'led')
    .replace(/lling\b/g, 'ling')
    .replace(/ller\b/g, 'ler');
}

function loadRegistry(file) {
  const data = readJson(file);
  const index = new Map();
  for (const [word, entry] of Object.entries(data.words)) {
    index.set(fold(word), { word, level: entry.level, pos: entry.pos });
  }
  return index;
}

/**
 * Look a word up, tolerating one plural ending.
 *
 * Oxford's lists carry headwords, not inflections: `signs` is not there, `sign`
 * is. A gloss whose sentence has a plural subject has to be written in the
 * plural ("the workers at the hotel were"), so the lookup strips one plural
 * ending before giving up. Only one, and both directions are checked, because
 * this is a convenience for the gloss layer rather than a lemmatiser.
 */
function lookup(registry, word) {
  const folded = fold(word);
  if (registry.has(folded)) return registry.get(folded);
  for (const ending of ['es', 's']) {
    if (folded.endsWith(ending) && folded.length > ending.length + 1) {
      const base = registry.get(folded.slice(0, -ending.length));
      if (base) return base;
    }
  }
  return null;
}

/** The word plus the inflections a sentence may legitimately carry it in. */
function formsOf(word) {
  const base = String(word).toLowerCase();
  return [base, `${base}s`, `${base}es`, `${base}d`, `${base}ed`, `${base}ing`];
}

function sentenceUsesWord(sentence, word) {
  return formsOf(word).some((form) => new RegExp(`\\b${escapeRegExp(form)}\\b`, 'i').test(sentence));
}

function sentenceMentions(sentence, text) {
  return new RegExp(`\\b${escapeRegExp(String(text).toLowerCase())}\\b`, 'i').test(String(sentence).toLowerCase());
}

/* ---------------------------------------------------------------------------
 * Validation
 * ------------------------------------------------------------------------- */

function wordCount(text) {
  return String(text).trim().split(/\s+/).filter(Boolean).length;
}

function letterStats(letters) {
  const counts = { A: 0, B: 0, C: 0, D: 0 };
  for (const letter of letters) counts[letter] = (counts[letter] || 0) + 1;
  const values = LETTERS.map((letter) => counts[letter] || 0);
  let longest = 1;
  let run = 1;
  for (let i = 1; i < letters.length; i += 1) {
    run = letters[i] === letters[i - 1] ? run + 1 : 1;
    if (run > longest) longest = run;
  }
  return { counts, spread: Math.max(...values) - Math.min(...values), longest };
}

/**
 * Every rule this deck depends on. Hard failures throw and nothing is written.
 * The gloss ceiling is what keeps the MEANING layer easy: every option must sit
 * at B1 or below, so the only hard word on the slide is the one being tested.
 */
function validatePaper(paper, { registry, label }) {
  const problems = [];
  if (!['M2', 'M3'].includes(paper.level)) problems.push(`level is ${paper.level}`);
  if (paper.max_marks !== 10) problems.push('max_marks must be 10');
  if (paper.seconds !== 10) problems.push('seconds must be 10');
  if (!paper.bands || typeof paper.bands !== 'object') problems.push('bands must state the quota');

  const items = Array.isArray(paper.items) ? paper.items : [];
  if (items.length !== 10) problems.push(`needs 10 items, found ${items.length}`);
  const numbers = items.map((item) => item.number).sort((a, b) => a - b);
  if (numbers.join(',') !== '1,2,3,4,5,6,7,8,9,10') problems.push('item numbers must be 1-10');

  const bandTally = {};
  const seenWords = new Map();
  const glossUse = new Map();
  let longestSentence = 0;

  for (const item of items) {
    const where = `item ${item.number}`;
    if (!item.word || /\s/.test(item.word)) problems.push(`${where} needs a single-word headword`);
    if (!POS.includes(item.pos)) problems.push(`${where} has pos ${item.pos}`);
    if (!BANDS.includes(item.band)) problems.push(`${where} has band ${item.band}`);
    bandTally[item.band] = (bandTally[item.band] || 0) + 1;

    const key = String(item.word).toLowerCase();
    if (seenWords.has(key)) problems.push(`"${item.word}" is used twice (${seenWords.get(key)} and ${where})`);
    seenWords.set(key, where);

    const registered = lookup(registry, item.word);
    if (!registered) problems.push(`${where}: "${item.word}" is not in Oxford's list`);
    else if (registered.level !== item.band) {
      problems.push(`${where}: Oxford tags "${item.word}" ${registered.level}, paper says ${item.band}`);
    }

    const sentence = String(item.sentence || '');
    const length = wordCount(sentence);
    if (length < 5 || length > 24) problems.push(`${where}: sentence is ${length} words (5-24)`);
    if (length > longestSentence) longestSentence = length;
    if (!sentenceUsesWord(sentence, item.word)) {
      problems.push(`${where}: the sentence does not use "${item.word}"`);
    }

    const options = Array.isArray(item.options) ? item.options : [];
    if (options.length !== 4) problems.push(`${where} needs 4 options`);
    const texts = new Set();
    for (const option of options) {
      const text = String(option.text || '').trim();
      if (!text) problems.push(`${where} has an empty option`);
      if (/\s/.test(text)) problems.push(`${where}: option "${text}" is more than one word`);
      if (texts.has(text.toLowerCase())) problems.push(`${where}: option "${text}" is repeated`);
      texts.add(text.toLowerCase());

      if (sentenceMentions(sentence, text)) {
        problems.push(`${where}: the sentence itself contains the option "${text}"`);
      }

      const band = option.band;
      if (!BANDS.includes(band)) problems.push(`${where}: option "${text}" has band ${band}`);
      else if (BANDS.indexOf(band) > BANDS.indexOf(OPTION_CEILING)) {
        problems.push(`${where}: option "${text}" is ${band}, above the ${OPTION_CEILING} ceiling`);
      }
      const known = lookup(registry, text);
      if (!known) problems.push(`${where}: option "${text}" is not in Oxford's list`);
      else if (known.level !== band) {
        problems.push(`${where}: Oxford tags option "${text}" ${known.level}, paper says ${band}`);
      }
      glossUse.set(text.toLowerCase(), (glossUse.get(text.toLowerCase()) || 0) + 1);
    }

    if (!item.key) problems.push(`${where} has no key`);
    else if (!texts.has(String(item.key).toLowerCase())) {
      problems.push(`${where}: key "${item.key}" is not one of the options`);
    }
    if (!LETTERS.includes(item.answer)) {
      problems.push(`${where} has answer ${item.answer}; run scripts/assign-letters.js`);
    } else {
      const at = options[LETTERS.indexOf(item.answer)];
      if (at && String(at.text).toLowerCase() !== String(item.key).toLowerCase()) {
        problems.push(`${where}: letter ${item.answer} is "${at.text}", not the key "${item.key}"`);
      }
    }
  }

  if (paper.bands) {
    for (const band of BANDS) {
      const wanted = paper.bands[band] || 0;
      const found = bandTally[band] || 0;
      if (wanted !== found) problems.push(`${band}: paper declares ${wanted} headwords, found ${found}`);
    }
    const declared = BANDS.reduce((sum, band) => sum + (paper.bands[band] || 0), 0);
    if (declared !== 10) problems.push(`the band quota adds up to ${declared}, not 10`);
  }

  const { counts, spread, longest } = letterStats(items.map((item) => item.answer));
  if (spread > 1) problems.push(`letters are not balanced (spread ${spread}); run scripts/assign-letters.js`);
  if (longest > 2) problems.push(`${longest} identical letters in a row`);

  if (problems.length > 0) fail(`${label}: ${problems.join('; ')}`);

  const repeated = [...glossUse.entries()].filter(([, count]) => count > 1).map(([text]) => text);
  return { bandTally, counts, spread, longest, longestSentence, repeatedGlosses: repeated.sort() };
}

/* ---------------------------------------------------------------------------
 * Deck
 * ------------------------------------------------------------------------- */

function copyFileOverwrite(source, destination) {
  if (fs.existsSync(destination)) {
    try { fs.chmodSync(destination, 0o666); } catch { /* best effort */ }
  }
  fs.copyFileSync(source, destination);
}

function copyDirectory(source, destination) {
  fs.mkdirSync(destination, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name);
    const to = path.join(destination, entry.name);
    if (entry.isDirectory()) copyDirectory(from, to);
    else copyFileOverwrite(from, to);
  }
}

/** A soft 0.11 s 1 kHz beep, written as a WAV so nothing needs encoding. */
function writeBeepWav(file) {
  const sampleRate = 22050;
  const seconds = 0.11;
  const frequency = 1000;
  const samples = Math.round(sampleRate * seconds);
  const fade = Math.round(sampleRate * 0.006);
  const data = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i += 1) {
    const envelope = Math.min(1, i / fade, (samples - i) / fade);
    const value = Math.sin((2 * Math.PI * frequency * i) / sampleRate) * 0.35 * envelope;
    data.writeInt16LE(Math.round(value * 32767), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.concat([header, data]));
}

/** The sentence with the target word set in bold, so the eye lands on it. */
function sentenceHtml(item) {
  const escaped = escapeHtml(item.sentence);
  const pattern = new RegExp(`\\b(${formsOf(item.word).map(escapeRegExp).join('|')})\\b`, 'gi');
  return escaped.replace(pattern, '<strong>$1</strong>');
}

function optionList(item) {
  return item.options.map((option, index) => (
    `          <li><span class="opt-letter">${LETTERS[index]}</span>${escapeHtml(option.text)}</li>`
  )).join('\n');
}

function questionSection({ paper, item, options }) {
  const kicker = `${paper.level} \u00b7 Question ${item.number} of 10`;
  return `      <section id="${paper.level.toLowerCase()}-q${item.number}">
        <p class="quiz-kicker">${escapeHtml(kicker)}</p>
        <div class="quiz-question-body vocab-question-body">
          <p class="vocab-headword">${escapeHtml(item.word)}</p>
          <p class="vocab-sentence">${sentenceHtml(item)}</p>
          <ul class="vocab-glosses">
${optionList(item)}
          </ul>
        </div>
        <div class="quiz-countdown timer"
             data-quiz-seconds="${paper.seconds}"
             data-quiz-beep-from="${options.beepFrom}"
             data-quiz-advance="${options.advance}"
             data-quiz-beep-src="audio/beep.wav"
             data-quiz-label="${paper.level} question ${item.number}"></div>
      </section>`;
}

function dividerSection({ id, title, notes }) {
  const lines = (Array.isArray(notes) ? notes : [notes])
    .map((note) => `        <p class="vocab-note">${escapeHtml(note)}</p>`)
    .join('\n');
  return `      <section id="${id}" class="section-divider">
        <h1>${escapeHtml(title)}</h1>
${lines}
      </section>`;
}

function coverSection({ paper, image }) {
  /* The hero image IS the front page: it fills the slide and the title sits on
   * it. The scrim is a second background layer, not a positioned element — a
   * child element with `position` here would take the section out of reveal's
   * absolutely-positioned slide row and drop every later slide down the page. */
  const scrim = 'linear-gradient(to top, rgba(0,0,0,0.78) 0%, rgba(0,0,0,0.42) 45%, rgba(0,0,0,0) 100%)';
  const style = image ? ` style="background-image: ${scrim}, url('${image}');"` : '';
  return `      <section id="cover" class="quiz-cover vocab-cover"${style}>
        <div class="quiz-title-block">
          <h1>${escapeHtml(paper.test)}</h1>
        </div>
      </section>`;
}

function tocSection({ paper, m2Index, m3Index }) {
  return `      <section id="toc" class="section-divider">
        <h1>${escapeHtml(paper.test)}</h1>
        <p class="vocab-note">Choose your paper.</p>
        <div class="vocab-toc">
          <a href="#/${m2Index}">M2</a>
          <a href="#/${m3Index}">M3</a>
        </div>
      </section>`;
}

function paperSections(paper, options) {
  const sections = [
    dividerSection({
      id: `${paper.level.toLowerCase()}-ready`,
      title: `${paper.level} Vocabulary Test`,
      notes: [
        `10 questions \u00b7 ${paper.seconds} seconds each`,
        'Choose the meaning of the word and write one letter, A, B, C or D.',
      ],
    }),
  ];
  for (const item of paper.items) {
    sections.push(questionSection({ paper, item, options }));
  }
  sections.push(dividerSection({
    id: `${paper.level.toLowerCase()}-done`,
    title: `${paper.level} finished`,
    notes: ['Stop writing. Hand your paper to the teacher.'],
  }));
  return sections;
}

function deckHtml({ cover, toc, m2Sections, m3Sections, title }) {
  const sections = [cover, toc, ...m2Sections, ...m3Sections];
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>

  <!-- Vendored assets: this deck needs no network to render -->
  <link rel="stylesheet" href="vendor/reveal/reset.css">
  <link rel="stylesheet" href="vendor/reveal/reveal.css">
  <link rel="stylesheet" href="vendor/fontawesome/css/all.min.css">
  <link rel="stylesheet" href="styles.css">
</head>
<body>
  <div class="reveal">
    <div class="slides">

${sections.join('\n\n')}

    </div>
  </div>

  <script src="vendor/reveal/reveal.js"></script>
  <script src="vendor/quiz-countdown/quiz-countdown.js"></script>
  <script>
    /* width/height/margin are not optional: reveal.js's own default is
       960x700, which silently overflows a 16:9 layout. */
    Reveal.initialize({
      width: 1280,
      height: 720,
      margin: 0,
      controls: true,
      progress: false,
      slideNumber: false,
      hash: true,
      transition: 'fade',
      center: false,
      autoSlide: 0
    });
  </script>
</body>
</html>
`;
}

function parseArgs(argv) {
  const options = { m2: null, m3: null, out: null, image: null, levels: null, beepFrom: 2, advance: 1200 };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      i += 1;
      if (i >= argv.length) fail(`${arg} needs a value`);
      return argv[i];
    };
    switch (arg) {
      case '--m2': options.m2 = next(); break;
      case '--m3': options.m3 = next(); break;
      case '--out': options.out = next(); break;
      case '--image': options.image = next(); break;
      case '--levels': options.levels = next(); break;
      case '--beep-from': options.beepFrom = Number(next()); break;
      case '--advance': options.advance = Number(next()); break;
      case '--help': case '-h':
        console.log('node make-vocab-deck.js --m2 <file> --m3 <file> [--out <dir>] [--image <file>]');
        process.exit(0);
        break;
      default: fail(`unknown option ${arg}`);
    }
  }
  if (!options.m2 || !options.m3) fail('--m2 and --m3 are required');
  return options;
}

function buildDeck(options) {
  const m2 = readJson(path.resolve(options.m2));
  const m3 = readJson(path.resolve(options.m3));
  if (m2.level !== 'M2' || m3.level !== 'M3') fail('the first paper must be M2 and the second M3');
  if (m2.test !== m3.test) fail('the two papers must carry the same test title');
  if (m2.date !== m3.date) fail('the two papers must carry the same date');

  const levelsFile = options.levels
    ? path.resolve(options.levels)
    : path.resolve(__dirname, '..', 'data', 'oxford-levels.json');
  if (!fs.existsSync(levelsFile)) fail(`no Oxford band registry at ${levelsFile}`);
  const registry = loadRegistry(levelsFile);

  const m2Report = validatePaper(m2, { registry, label: 'M2' });
  const m3Report = validatePaper(m3, { registry, label: 'M3' });

  /* A word tested on one paper must not be tested on the other: the two papers
   * are sat in the same week and the classes talk. */
  const tested = new Map();
  for (const paper of [m2, m3]) {
    for (const item of paper.items) {
      const key = item.word.toLowerCase();
      if (tested.has(key) && tested.get(key) !== paper.level) {
        fail(`"${item.word}" is tested on both papers (${tested.get(key)} and ${paper.level})`);
      }
      tested.set(key, paper.level);
    }
  }

  const stamp = fileStamp(m2.date);
  const outDir = options.out
    ? path.resolve(options.out)
    : path.resolve(process.cwd(), 'SLIDES', `VOCAB-${stamp}`);

  fs.mkdirSync(outDir, { recursive: true });

  copyDirectory(path.join(REVEAL_ROOT, 'vendor'), path.join(outDir, 'vendor'));

  const styles = [
    fs.readFileSync(path.join(REVEAL_ROOT, 'references', 'base-styles.css'), 'utf8').trimEnd(),
    fs.readFileSync(path.join(REVEAL_ROOT, 'references', 'quiz-deck.css'), 'utf8').trimEnd(),
    fs.readFileSync(path.resolve(__dirname, '..', 'references', 'vocab-deck.css'), 'utf8').trimEnd(),
  ].join('\n\n');
  fs.writeFileSync(path.join(outDir, 'styles.css'), `${styles}\n`);

  let image = null;
  if (options.image) {
    const source = path.resolve(options.image);
    if (!fs.existsSync(source)) fail(`no cover image at ${source}`);
    const extension = path.extname(source).toLowerCase() || '.png';
    image = `img/hero${extension}`;
    fs.mkdirSync(path.join(outDir, 'img'), { recursive: true });
    copyFileOverwrite(source, path.join(outDir, image));
  }

  writeBeepWav(path.join(outDir, 'audio', 'beep.wav'));

  const m2Sections = paperSections(m2, options);
  const m3Sections = paperSections(m3, options);
  const m2Index = 2;
  const m3Index = 2 + m2Sections.length;

  const title = m2.test;
  const html = deckHtml({
    cover: coverSection({ paper: m2, image }),
    toc: tocSection({ paper: m2, m2Index, m3Index }),
    m2Sections,
    m3Sections,
    title,
  });

  const deckPath = path.join(outDir, 'index.html');
  fs.writeFileSync(deckPath, html);

  return {
    outDir,
    deckPath,
    slides: 2 + m2Sections.length + m3Sections.length,
    report: { m2: m2Report, m3: m3Report, title },
  };
}

if (require.main === module) {
  try {
    const options = parseArgs(process.argv.slice(2));
    const result = buildDeck(options);
    console.log(`\n  deck   ${result.deckPath}`);
    console.log(`  title  ${result.report.title}`);
    console.log(`  slides ${result.slides}`);
    for (const level of ['m2', 'm3']) {
      const report = result.report[level];
      const bands = BANDS.filter((band) => report.bandTally[band])
        .map((band) => `${band} ${report.bandTally[band]}`).join(' ');
      console.log(`  ${level.toUpperCase()}: headwords ${bands}  letters ` +
        `${LETTERS.map((letter) => `${letter}${report.counts[letter]}`).join(' ')}  ` +
        `longest sentence ${report.longestSentence} words` +
        (report.repeatedGlosses.length ? `  glosses used twice ${report.repeatedGlosses.join(', ')}` : ''));
    }
    console.log('');
  } catch (error) {
    console.error(`\nmake-vocab-deck: ${error.message}\n`);
    process.exit(1);
  }
}

module.exports = { buildDeck, parseArgs, validatePaper, loadRegistry, fold, lookup, formsOf };
