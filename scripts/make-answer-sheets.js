#!/usr/bin/env node
'use strict';

/**
 * Print one answer-sheet booklet per class, modelled on the current-affairs
 * sheets in `DSH CURRENT AFFAIRS 2`: the same masthead, the same shaded-number
 * table, and one page per student with CLASS / ID / NAME printed from the roster.
 *
 * A vocabulary entry ticket is ten letters, so the sheet carries ten rows and
 * one instruction: write one letter, A-D, and do not write out words. The words
 * and their sentences are on the screen.
 *
 * Usage
 *   node make-answer-sheets.js --test tests\<date>-M2.json [options]
 *
 * Options
 *   --classes <a,b,c>  classes to print. Default: the six M2 and M3 classes.
 *   --test-no <n>      the test number in the filename. Default 1.
 *   --out <dir>        output folder. Default PDF/.
 *   --env <file>       .env holding SUPABASE_URL and SUPABASE_ESL_KEY.
 *   --chrome <exe>     Chromium executable. Default: newest Puppeteer Chrome.
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const DEFAULT_ENV = 'C:\\PROJECTS\\READING-ASSESSMENT\\.env';
const DEFAULT_CLASSES = ['M2-4A', 'M3-3A', 'M3-4A', 'M3-5A'];
const USER_AGENT = 'dsh-vocab/1';

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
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

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function rosterFor({ url, key, classes }) {
  const filter = `in.(${classes.map((name) => `"${name}"`).join(',')})`;
  const target = `${url.replace(/\/$/u, '')}/rest/v1/classlists` +
    `?select=student_id,name,class&class=${encodeURIComponent(filter)}&order=class.asc,name.asc`;
  const response = await fetch(target, {
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'User-Agent': USER_AGENT, Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`classlists answered HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`);
  const rows = await response.json();
  const byClass = new Map(classes.map((name) => [name, []]));
  for (const row of rows) {
    if (!byClass.has(row.class)) continue;
    byClass.get(row.class).push({ id: String(row.student_id), name: String(row.name) });
  }
  return byClass;
}

function findChrome() {
  const base = path.join(process.env.USERPROFILE || '', '.cache', 'puppeteer', 'chrome');
  if (fs.existsSync(base)) {
    const builds = fs.readdirSync(base)
      .filter((name) => /^win64-\d+\.\d+\.\d+\.\d+$/u.test(name))
      .sort((a, b) => {
        const toNumbers = (value) => value.replace(/^win64-/u, '').split('.').map(Number);
        const left = toNumbers(a);
        const right = toNumbers(b);
        for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
          const diff = (right[i] || 0) - (left[i] || 0);
          if (diff !== 0) return diff;
        }
        return 0;
      });
    for (const build of builds) {
      const candidate = path.join(base, build, 'chrome-win64', 'chrome.exe');
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  for (const candidate of [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ]) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error('no Chromium executable found; pass --chrome');
}

function sheet({ className, student, logos, variant }) {
  const rows = Array.from({ length: 10 }, (_, index) => `        <tr>
          <td class="num">${index + 1}</td>
          <td class="ans"></td>
        </tr>`).join('\n');
  return `  <section class="sheet">
    <div class="masthead">
      <div class="left"><img src="${logos.left}" alt="Cambridge English"></div>
      <div class="school">C\u00b7E\u00b7L Mathayom</div>
      <div class="right"><img src="${logos.right}" alt="ACT"></div>
    </div>
    <hr class="rule">

    <div class="title-row">
      <div class="title">Vocabulary Answer Sheet</div>
      <div class="variant">${escapeHtml(variant)}</div>
    </div>

    <div class="identity-box">
      <span>CLASS: <strong>${escapeHtml(className)}</strong></span>
      <span>ID: <strong>${escapeHtml(student.id)}</strong></span>
      <span>NAME: <strong>${escapeHtml(student.name)}</strong></span>
    </div>

    <p class="instruction">Write only one letter \u2014 A, B, C or D \u2014 in each row. Do <strong>not</strong> write out words.</p>

    <div class="table-wrap">
      <table>
        <tbody>
${rows}
        </tbody>
      </table>
    </div>
  </section>`;
}

function classHtml({ className, pages, logos }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(className)} Vocabulary Answer Sheet</title>
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { font-family: Arial, Helvetica, sans-serif; color: #111; }

  .sheet {
    width: 210mm; height: 297mm; padding: 15mm 16mm 12mm 16mm;
    display: flex; flex-direction: column;
    page-break-after: always; break-after: page;
  }
  .sheet:last-child { page-break-after: auto; break-after: auto; }

  .masthead { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; }
  .masthead .left { justify-self: start; }
  .masthead .right { justify-self: end; }
  .masthead img { height: 16mm; width: auto; display: block; }
  .masthead .school { font-size: 13pt; font-weight: bold; letter-spacing: 0.06em; text-align: center; }
  hr.rule { border: 0; border-top: 1.5pt solid #111; margin: 2.5mm 0 5mm 0; width: 100%; }

  .title-row { position: relative; text-align: center; margin-top: 3mm; min-height: 11mm; }
  .title { font-size: 15pt; font-weight: bold; line-height: 11mm; }
  .variant {
    position: absolute; right: 0; top: 0;
    width: 10mm; height: 10mm; border: 1.2pt solid #111;
    display: flex; align-items: center; justify-content: center;
    font-size: 13pt; font-weight: bold;
  }

  .identity-box {
    display: flex; justify-content: space-between;
    border: 1.5pt solid #111; padding: 2.5mm 4mm;
    font-size: 12pt; margin: 4mm 0 3mm 0;
  }

  .instruction { text-align: center; font-size: 10.5pt; margin: 0 0 3mm 0; }

  .table-wrap { flex: 1; min-height: 0; display: flex; justify-content: flex-start; }
  table { width: 52mm; height: 100%; border-collapse: collapse; table-layout: fixed; }
  td { border: 1pt solid #111; }
  td.num {
    width: 22mm; background: #e3e3e3; text-align: center;
    vertical-align: middle; font-size: 16pt; font-weight: bold;
  }
  /* The answer box is deliberately narrow: a letter fits, a sentence does not. */
  td.ans { width: 30mm; background: #fff; }
</style>
</head>
<body>

${pages.map(({ student, variant }) => sheet({ className, student, logos, variant })).join('\n\n')}

</body>
</html>
`;
}

function parseArgs(argv) {
  const options = { test: null, classes: DEFAULT_CLASSES, testNo: 1, out: null, env: DEFAULT_ENV, chrome: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      i += 1;
      if (i >= argv.length) throw new Error(`${arg} needs a value`);
      return argv[i];
    };
    switch (arg) {
      case '--test': options.test = next(); break;
      case '--classes': options.classes = next().split(',').map((name) => name.trim()).filter(Boolean); break;
      case '--test-no': options.testNo = Number(next()); break;
      case '--out': options.out = next(); break;
      case '--env': options.env = next(); break;
      case '--chrome': options.chrome = next(); break;
      default: throw new Error(`unknown option ${arg}`);
    }
  }
  if (!options.test) throw new Error('--test is required');
  return options;
}

function pageCount(gs, pdf) {
  const output = execFileSync(gs, [
    '-q', '-dNODISPLAY', '-dNOSAFER', '-c',
    // Ghostscript's -c string needs forward slashes; backslashes are read as
    // PostScript escapes and the call fails with "Unrecoverable error".
    `(${pdf.replace(/\\/g, '/')}) (r) file runpdfbegin pdfpagecount = quit`,
  ], { encoding: 'utf8', timeout: 60000 });
  return Number(String(output).trim());
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const paper = readJson(path.resolve(options.test));
  const values = readEnv(options.env);
  if (!values.SUPABASE_URL || !values.SUPABASE_ESL_KEY) {
    throw new Error(`${options.env} has no SUPABASE_URL / SUPABASE_ESL_KEY`);
  }

  const outDir = options.out ? path.resolve(options.out) : path.resolve(process.cwd(), 'PDF');
  fs.mkdirSync(outDir, { recursive: true });
  const assets = path.resolve(__dirname, '..', 'assets');
  fs.mkdirSync(path.join(outDir, 'img'), { recursive: true });
  for (const name of ['cambridge.png', 'ACT.png']) {
    fs.copyFileSync(path.join(assets, name), path.join(outDir, 'img', name));
  }
  const logos = { left: 'img/cambridge.png', right: 'img/ACT.png' };

  const roster = await rosterFor({
    url: values.SUPABASE_URL,
    key: values.SUPABASE_ESL_KEY,
    classes: options.classes,
  });

  const chrome = options.chrome ? path.resolve(options.chrome) : findChrome();
  const gs = 'gs';
  const label = `VOCABULARY-TEST-${options.testNo}`;

  for (const className of options.classes) {
    const students = roster.get(className) || [];
    if (students.length === 0) throw new Error(`no students in classlists for ${className}`);

    /* Page order is paired: for each pair of students, both A pages then both
     * B pages — S1-A, S2-A, S1-B, S2-B, S3-A, S4-A, … An odd last student gets
     * its own A then B. */
    const pages = [];
    for (let index = 0; index < students.length; index += 2) {
      const pair = students.slice(index, index + 2);
      for (const student of pair) pages.push({ student, variant: 'A' });
      for (const student of pair) pages.push({ student, variant: 'B' });
    }

    const pdfPath = path.join(outDir, `${className}-${label}-ANSWER-SHEET.pdf`);
    if (fs.existsSync(pdfPath)) fs.rmSync(pdfPath, { force: true });
    const htmlPath = path.join(outDir, `${className}-${Date.now()}.html`);
    fs.writeFileSync(htmlPath, classHtml({ className, pages, logos }));

    execFileSync(chrome, [
      '--headless=new',
      '--disable-gpu',
      '--no-pdf-header-footer',
      `--print-to-pdf=${pdfPath}`,
      `file:///${htmlPath.replace(/\\/g, '/')}`,
    ], { stdio: 'ignore', timeout: 120000 });

    fs.rmSync(htmlPath, { force: true });
    if (!fs.existsSync(pdfPath)) throw new Error(`the PDF was not written: ${pdfPath}`);
    const pageTotal = pageCount(gs, pdfPath);
    const expectedPages = students.length * 2;
    if (pageTotal !== expectedPages) {
      throw new Error(`${path.basename(pdfPath)} has ${pageTotal} page(s), expected ${expectedPages}`);
    }
    console.log(`  ${path.basename(pdfPath)}  ${pageTotal} page(s)  ${students.length} students \u00d7 A/B`);
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`\nmake-answer-sheets: ${error.message}\n`);
    process.exit(1);
  });
}
