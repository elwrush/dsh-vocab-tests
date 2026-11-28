/**
 * Measure the answer-letter draw over many seeds.
 *
 * The claim to test is not "it looks random" but three separate things:
 *   1. every paper is balanced (spread <= 1) and never runs three deep;
 *   2. no letter is systematically favoured across papers;
 *   3. no POSITION in the paper favours a letter (a pupil who always guesses B
 *      must score the same as one who always guesses C).
 *
 * Three is the one a fixed bag can quietly fail: a bag of A,A,A,B,B,C,C,D,D,D
 * is perfectly spread inside one paper, yet gives A and D 30% of every key and B
 * and C only 20%, all term.
 *
 * Usage: node tools/check-key-distribution.js [papers]
 */
const path = require('path');
const { drawOrder, mulberry32 } = require(path.resolve(__dirname, '..', 'scripts', 'assign-letters.js'));

const PAPERS = Number(process.argv[2] ?? 20000);
const LETTERS = ['A', 'B', 'C', 'D'];

function spreadOf(letters) {
  const counts = { A: 0, B: 0, C: 0, D: 0 };
  for (const letter of letters) counts[letter] += 1;
  const values = LETTERS.map((letter) => counts[letter]);
  return Math.max(...values) - Math.min(...values);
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

const totals = { A: 0, B: 0, C: 0, D: 0 };
const byPosition = Array.from({ length: 10 }, () => ({ A: 0, B: 0, C: 0, D: 0 }));
let balanceBreaches = 0;
let runBreaches = 0;
let worstSpread = 0;
let worstRun = 0;

for (let seed = 1; seed <= PAPERS; seed += 1) {
  const order = drawOrder(mulberry32(seed));
  const spread = spreadOf(order);
  const run = longestRun(order);
  if (spread > 1) balanceBreaches += 1;
  if (run > 2) runBreaches += 1;
  worstSpread = Math.max(worstSpread, spread);
  worstRun = Math.max(worstRun, run);
  order.forEach((letter, position) => {
    totals[letter] += 1;
    byPosition[position][letter] += 1;
  });
}

const drawTotal = PAPERS * 10;
console.log(`\n${PAPERS} papers, ${drawTotal} letters drawn\n`);
console.log('LETTER SHARE (ideal 25.00% each)');
for (const letter of LETTERS) {
  const pct = (100 * totals[letter]) / drawTotal;
  const bar = '#'.repeat(Math.round(pct));
  console.log(`  ${letter}  ${String(totals[letter]).padStart(7)}  ${pct.toFixed(2).padStart(6)}%  ${bar}`);
}

console.log('\nPER POSITION (each row should be ~25% per letter)');
console.log(`  pos   ${LETTERS.map((l) => l.padStart(7)).join('')}`);
for (let position = 0; position < 10; position += 1) {
  const row = LETTERS.map((letter) => `${((100 * byPosition[position][letter]) / PAPERS).toFixed(1)}%`.padStart(7));
  console.log(`  ${String(position + 1).padStart(3)}   ${row.join('')}`);
}

console.log('\nCONTRACT');
console.log(`  papers with spread > 1 : ${balanceBreaches}  (worst spread ${worstSpread})`);
console.log(`  papers with a run of 3 : ${runBreaches}  (longest run ${worstRun})`);

const shares = LETTERS.map((letter) => (100 * totals[letter]) / drawTotal);
const deviation = Math.max(...shares) - Math.min(...shares);
console.log(`  worst letter-share gap : ${deviation.toFixed(2)} points`);
console.log(deviation <= 1 ? '  PASS: no letter is systematically favoured' : '  FAIL: the draw favours some letters over others');
