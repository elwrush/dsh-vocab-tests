#!/usr/bin/env node
'use strict';

/**
 * Place each item's correct gloss at a drawn letter, seeded and balanced.
 *
 * The writer names the correct gloss in `key`; it never names a letter. This
 * script draws the ten letters from a bag that is spread by one at most
 * (3/2/2/3) and never runs three deep, then moves each correct option object to
 * its drawn letter and shuffles the three distractors into the rest. The seed
 * defaults to the paper's date, so the same paper reproduces the same key and a
 * different date gives a different one.
 *
 * Usage
 *   node assign-letters.js --m2 <file> --m3 <file> [--seed <n>]
 *
 * Both files are rewritten in place.
 */

const fs = require('fs');
const path = require('path');

const LETTERS = ['A', 'B', 'C', 'D'];

/* Which two letters get three slots is DRAWN, not fixed.
 *
 * A constant bag of A,A,A,B,B,C,C,D,D,D is perfectly spread inside one paper and
 * still hands A and D 30% of every key all term, against 20% for B and C — a
 * ten-point bias a pupil can exploit by always answering A or D. Measured over
 * 20,000 papers: A 30.00, B 20.00, C 20.00, D 30.00.
 *
 * Drawing one of the six pairs per paper keeps the paper at 3/2/2/3 (spread 1)
 * and makes every letter's long-run share 25%: whichever pair is drawn gives its
 * two letters three slots, the other two get two, and each letter is in half the
 * pairs. */
const PAIRS = [['A', 'B'], ['A', 'C'], ['A', 'D'], ['B', 'C'], ['B', 'D'], ['C', 'D']];

function bagFor(random) {
  const [first, second] = PAIRS[Math.floor(random() * PAIRS.length)];
  const counts = { A: 2, B: 2, C: 2, D: 2 };
  counts[first] += 1;
  counts[second] += 1;
  const bag = [];
  for (const letter of LETTERS) {
    for (let i = 0; i < counts[letter]; i += 1) bag.push(letter);
  }
  return bag;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list, random) {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}

function longestRun(letters) {
  let best = 1;
  let run = 1;
  for (let i = 1; i < letters.length; i += 1) {
    run = letters[i] === letters[i - 1] ? run + 1 : 1;
    if (run > best) best = run;
  }
  return best;
}

function drawOrder(random) {
  for (let attempt = 0; attempt < 500; attempt += 1) {
    const order = shuffle(bagFor(random), random);
    if (longestRun(order) <= 2) return order;
  }
  throw new Error('could not draw an order with no run of three');
}

function assignPaper(paper, seed) {
  const random = mulberry32(seed);
  const items = paper.items;
  if (!Array.isArray(items) || items.length !== 10) {
    throw new Error(`${paper.level}: expected 10 items, found ${items ? items.length : 0}`);
  }
  const order = drawOrder(random);

  items.forEach((item, index) => {
    if (!item.key) throw new Error(`item ${item.number} has no key`);
    const current = item.options;
    if (!Array.isArray(current) || current.length !== 4) {
      throw new Error(`item ${item.number} needs 4 options`);
    }
    const correctAt = current.findIndex((option) => (
      String(option.text).toLowerCase() === String(item.key).toLowerCase()
    ));
    if (correctAt === -1) throw new Error(`item ${item.number}: key "${item.key}" is not among the options`);
    const correct = current[correctAt];
    const distractors = shuffle(current.filter((_, i) => i !== correctAt), random);

    const target = order[index];
    const placed = [];
    let next = 0;
    for (const letter of LETTERS) {
      placed.push(letter === target ? correct : distractors[next++]);
    }
    item.options = placed;
    item.answer = target;
  });

  const letters = items.map((item) => item.answer);
  const counts = {};
  for (const letter of letters) counts[letter] = (counts[letter] || 0) + 1;
  return { letters: letters.join(''), counts, run: longestRun(letters), seed };
}

function main() {
  const args = process.argv.slice(2);
  const options = { m2: null, m3: null, seed: null };
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--m2') options.m2 = args[++i];
    else if (args[i] === '--m3') options.m3 = args[++i];
    else if (args[i] === '--seed') options.seed = Number(args[++i]);
  }
  if (!options.m2 || !options.m3) throw new Error('--m2 and --m3 are required');

  for (const file of [options.m2, options.m3]) {
    const resolved = path.resolve(file);
    const paper = readJson(resolved);
    const seed = options.seed ?? Number(paper.date.replace(/-/g, '')) + (paper.level === 'M3' ? 1 : 0);
    const result = assignPaper(paper, seed);
    fs.writeFileSync(resolved, `${JSON.stringify(paper, null, 2)}\n`);
    console.log(`  ${paper.level} seed ${seed}: ${result.letters}  ` +
      `counts ${LETTERS.map((letter) => `${letter}${result.counts[letter]}`).join(' ')}  ` +
      `longest run ${result.run}`);
  }
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`\nassign-letters: ${error.message}\n`);
    process.exit(1);
  }
}

module.exports = { assignPaper, mulberry32, shuffle, drawOrder };
