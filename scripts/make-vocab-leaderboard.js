#!/usr/bin/env node
'use strict';

/**
 * Build the vocabulary leaderboard on the current-affairs poster.
 *
 * The design is NOT re-drawn here. It is the CA poster's own renderer
 * (`dsh-ca-poster/lib/html.js`), as the spelling leaderboard uses it, with the
 * labels naming a test instead of a quiz and the hero strip pointed at
 * `assets/vocab-hero.png`.
 *
 * The numbers come from `vocab_entry_rankings`, so the poster, a report and
 * `show-standings.js` cannot disagree: the podium is the top five by CUMULATIVE
 * mark, the movement is the change in cumulative rank since the previous paper,
 * and the improvement band is the top five by `improvement_net` (which is null
 * until a student has sat two papers).
 *
 * Two files are written:
 *   PDF/<stem>.html   the printable copy — the hero is an absolute file:// URL
 *   PDF/<stem>.pdf    A4, one page
 * and, when --publish-dir is given, a web copy whose hero is relative:
 *   <publish-dir>/index.html + <publish-dir>/img/hero.png
 *
 * Usage
 *   node make-vocab-leaderboard.js [--term "Term 2"] [--level M2] [--week 1]
 *                                  [--demo] [--publish-dir <dir>] [--env <file>]
 *
 * --demo renders the design from invented rows and never touches the database,
 * so the layout can be reviewed before any paper is marked.
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..');
const POSTER_LIB = 'C:\\PROJECTS\\DSH-PLUGINS\\dsh-ca-poster\\lib\\html.js';
const DEFAULT_ENV = 'C:\\PROJECTS\\READING-ASSESSMENT\\.env';
const HERO = path.join(ROOT, 'assets', 'vocab-hero.png');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

/* Windows: a file a browser tab still holds cannot be deleted or replaced and
 * the error is EPERM, which reads like a permissions bug. A short retry clears
 * the transient lock without the caller having to close anything. */
function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function retry(attempt, times = 6) {
  let last;
  for (let i = 0; i < times; i += 1) {
    try {
      return attempt();
    } catch (error) {
      last = error;
      sleepSync(250);
    }
  }
  throw last;
}

function readEnv(file) {
  const values = {};
  for (const line of fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (!/^[A-Z0-9_]+\s*=/u.test(line)) continue;
    const index = line.indexOf('=');
    values[line.slice(0, index).trim()] = line.slice(index + 1).trim().replace(/^["']|["']$/g, '');
  }
  return values;
}

function longDate(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

function parseArgs(argv) {
  const options = {
    term: null, level: null, week: null, demo: false, publishDir: null,
    testNo: 1, date: '2026-11-27', env: DEFAULT_ENV,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      i += 1;
      if (i >= argv.length) throw new Error(`${arg} needs a value`);
      return argv[i];
    };
    switch (arg) {
      case '--term': options.term = next(); break;
      case '--level': options.level = next(); break;
      case '--week': options.week = Number(next()); break;
      case '--test-no': options.testNo = Number(next()); break;
      case '--date': options.date = next(); break;
      case '--publish-dir': options.publishDir = next(); break;
      case '--demo': options.demo = true; break;
      case '--env': options.env = next(); break;
      default: throw new Error(`unknown option ${arg}`);
    }
  }
  return options;
}

async function fetchRows(options) {
  const values = readEnv(options.env);
  const url = values.SUPABASE_URL?.replace(/\/$/u, '');
  const key = values.SUPABASE_ESL_KEY;
  if (!url || !key) throw new Error(`${options.env} has no SUPABASE_URL / SUPABASE_ESL_KEY`);

  const filters = [
    'select=student_id,name,class_name,level,term,week,week_date,score,max_marks,entries_sat,' +
    'cumulative_score,cumulative_pct,improvement_net,rank_cumulative,rank_this_week,rank_improvement',
    'order=student_id.asc,week.asc',
  ];
  if (options.term) filters.push(`term=eq.${encodeURIComponent(options.term)}`);
  if (options.level) filters.push(`level=eq.${encodeURIComponent(options.level)}`);

  const response = await fetch(`${url}/rest/v1/vocab_entry_rankings?${filters.join('&')}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'User-Agent': 'dsh-vocab-tests/1', Accept: 'application/json' },
  });
  const rows = await response.json();
  if (!response.ok) throw new Error(`vocab_entry_rankings answered HTTP ${response.status}: ${JSON.stringify(rows).slice(0, 300)}`);
  return rows;
}

/** Invented rows, so the layout can be reviewed before anything is marked. */
function demoRows() {
  const people = [
    ['Aram', 'M2-4A'], ['Baitong', 'M2-4A'], ['Chai', 'M3-3A'], ['Dao', 'M3-4A'],
    ['Em', 'M3-5A'], ['Fah', 'M3-3A'], ['Gorn', 'M3-4A'], ['Hana', 'M3-5A'],
    ['Im', 'M2-4A'], ['Jin', 'M3-3A'],
  ];
  const rows = [];
  people.forEach(([name, klass], index) => {
    for (const week of [1, 2]) {
      const base = 4 + (index % 5);
      const score = week === 1 ? base : Math.min(10, base + ((index % 3) - 1));
      rows.push({
        student_id: `demo-${index}`, name, class_name: klass, level: klass.startsWith('M2') ? 'M2' : 'M3',
        term: 'Term 2', week, week_date: `2026-11-${week === 1 ? '27' : '04'}`,
        score, max_marks: 10, entries_sat: week,
        cumulative_score: week === 1 ? base : base + score,
        cumulative_pct: 0, improvement_net: week === 1 ? null : score - base,
        rank_cumulative: 0, rank_improvement: null,
      });
    }
  });
  /* Rank both weeks within the demo as the view would, so the movement column
   * has ups and downs to show. */
  for (const week of [1, 2]) {
    const band = rows.filter((row) => row.week === week)
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    band.forEach((row, index) => {
      row.rank_this_week = index + 1;
      row.rank_cumulative = index + 1;
      if (week === 2) row.rank_improvement = index + 1;
    });
  }
  return rows;
}

function buildModel(rows, options) {
  const weeks = [...new Set(rows.map((row) => row.week))].sort((a, b) => a - b);
  const week = options.week ?? weeks[weeks.length - 1] ?? 1;
  const previousWeek = weeks.filter((candidate) => candidate < week).pop() ?? null;

  const at = (target) => rows.filter((row) => row.week === target);

  /* THIS WEEK'S winners, ranked on this week's mark — not on the cumulative
   * total. The board is a weekly competition: a pupil is measured against the
   * paper they have just sat, and the only comparison printed is where they
   * stood last week. No score appears anywhere in the table. */
  const now = at(week).slice().sort((a, b) => {
    const rankA = a.rank_this_week ?? Infinity;
    const rankB = b.rank_this_week ?? Infinity;
    return rankA - rankB || b.score - a.score || a.name.localeCompare(b.name);
  });
  /* Last week's positions, by last week's own ranking. */
  const before = new Map(
    at(previousWeek ?? -1)
      .slice()
      .sort((a, b) => (a.rank_this_week ?? Infinity) - (b.rank_this_week ?? Infinity))
      .map((row, index) => [row.student_id, row.rank_this_week ?? index + 1]),
  );

  const podium = now.slice(0, 5).map((row, index) => {
    const position = index + 1;
    const was = before.get(row.student_id);
    const move = was === undefined ? 'new' : was === position ? 'same' : (was > position ? 'up' : 'down');
    return {
      position,
      name: row.name,
      className: row.class_name,
      move,
      /* Where they were last week: a place, not a mark. */
      lastWeek: was === undefined ? '\u2014' : String(was),
    };
  });

  const improved = now
    .filter((row) => row.improvement_net !== null)
    .sort((a, b) => b.improvement_net - a.improvement_net)
    .slice(0, 5)
    .map((row) => ({ name: row.name, className: row.class_name, value: row.improvement_net }));

  const classes = new Set(now.map((row) => row.class_name));
  const term = options.term ?? now[0]?.term ?? 'Term 2';

  return {
    quiz: { id: `VOCAB-${options.testNo}`, number: String(options.testNo).padStart(2, '0'), week: longDate(options.date) },
    caption: {
      classes: `${classes.size} ${classes.size === 1 ? 'CLASS' : 'CLASSES'}`,
      students: `${now.length} ${now.length === 1 ? 'STUDENT' : 'STUDENTS'}`,
      extra: '10 WORDS',
    },
    labels: {
      section: 'Vocabulary',
      unit: 'Test',
      weekOf: `${term} \u00b7`,
      title: 'Vocabulary Leaderboard',
      thisWeek: 'This week',
      move: 'Move',
      lastWeek: 'Last week',
      improved: `Most improved in ${term.toLowerCase()}`,
      improvedTag: 'Top 5',
      motto: 'Scientia Vincit Omnia',
      mottoSub: 'knowledge conquers all',
    },
    top: podium,
    improved,
    improvedNote: improved.length > 0
      ? null
      : (now.length === 0
        ? 'No papers marked yet \u2014 the board fills as soon as the ten letters are in.'
        : `${term} opens with this test, which sets the baseline \u2014 the first gain appears with Test ${options.testNo + 1}.`),
  };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const { renderPosterHtml } = await import(pathToFileURL(POSTER_LIB).href);

  const rows = options.demo ? demoRows() : await fetchRows(options);
  if (!options.demo && rows.length === 0 && !options.publishDir) {
    console.log('  no marked papers yet; nothing to render (use --demo to see the layout)');
    return;
  }
  const model = buildModel(rows, options);

  const outDir = path.join(ROOT, 'PDF');
  fs.mkdirSync(outDir, { recursive: true });
  const stem = `VOCABULARY-TEST-${options.testNo}${options.demo ? '-DEMO' : ''}-leaderboard`;
  const html = path.join(outDir, `${stem}.html`);
  const printHtml = renderPosterHtml(model, { hero: HERO, footUrl: null, qr: null });
  fs.writeFileSync(html, printHtml, 'utf8');

  /* Print at A4 with the machine's own Chromium. */
  const cache = path.join(process.env.USERPROFILE || '', '.cache', 'puppeteer', 'chrome');
  const chrome = fs.existsSync(cache)
    ? fs.readdirSync(cache)
      .filter((name) => name.startsWith('win64-'))
      .sort()
      .reverse()
      .map((name) => path.join(cache, name, 'chrome-win64', 'chrome.exe'))
      .find((candidate) => fs.existsSync(candidate))
    : null;
  if (!chrome) throw new Error('no Chromium found');

  const pdf = path.join(outDir, `${stem}.pdf`);
  if (fs.existsSync(pdf)) fs.rmSync(pdf, { force: true });
  execFileSync(chrome, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--no-pdf-header-footer',
    `--print-to-pdf=${pdf}`, pathToFileURL(html).href,
  ], { stdio: 'pipe', timeout: 180000 });

  const pages = Number(execFileSync('gs', [
    '-q', '-dNOSAFER', '-dNODISPLAY', '-c',
    `(${pdf.replace(/\\/g, '/')}) (r) file runpdfbegin pdfpagecount = quit`,
  ], { encoding: 'utf8' }).trim());

  /* The web copy: same document, hero made relative so it travels with the page. */
  if (options.publishDir) {
    const dir = path.resolve(options.publishDir);
    fs.mkdirSync(path.join(dir, 'img'), { recursive: true });
    /* Remove first: on Windows a copy over a file a browser still holds (or one
     * left read-only by the previous run) fails with EPERM, not EEXIST. */
    const heroTarget = path.join(dir, 'img', 'hero.png');
    /* If the pixels have not changed, do not touch the file at all. A browser
     * tab holding the previous copy makes an overwrite fail with EPERM, and the
     * hero is the same image every week — so the cheap check removes the whole
     * class of failure. */
    const digest = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    if (!fs.existsSync(heroTarget) || digest(heroTarget) !== digest(HERO)) {
      retry(() => {
        if (fs.existsSync(heroTarget)) fs.rmSync(heroTarget, { force: true });
        fs.copyFileSync(HERO, heroTarget);
      });
    }
    const heroUrl = `file:///${HERO.replace(/\\/g, '/').replace(/ /g, '%20')}`;
    const webHtml = printHtml.split(heroUrl).join('img/hero.png');
    if (webHtml.includes('file:///')) throw new Error('a local file:// URL survived into the web copy');
    fs.writeFileSync(path.join(dir, 'index.html'), webHtml, 'utf8');
  }

  console.log(`  ${path.relative(ROOT, pdf)}  ${pages} page(s)`);
  console.log(`  podium: ${model.top.map((entry) => `${entry.name} (${entry.className})`).join(' \u00b7 ') || 'empty'}`);
  console.log(`  improved: ${model.improved.map((entry) => `${entry.name} ${entry.value > 0 ? '+' : ''}${entry.value}`).join(' \u00b7 ') || 'none yet'}`);
  if (pages !== 1) throw new Error(`the poster must be one page, got ${pages}`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`\nmake-vocab-leaderboard: ${error.message}\n`);
    process.exit(1);
  });
}
