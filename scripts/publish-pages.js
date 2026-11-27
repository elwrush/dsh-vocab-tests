#!/usr/bin/env node
'use strict';

/**
 * Publish the vocabulary decks to the gh-pages branch of this repository.
 *
 * The landing page is generated from `SLIDES/decks.json`, never hand-edited, so
 * a deck cannot fall off the index when the next one is added: the page is a
 * rendering of the index file, and the index file is what a week appends to.
 *
 * Each deck is copied into its own folder on the branch. The card label is the
 * `title` in the index, so the page reads "VOCABULARY TEST 1 - 27 November 2026"
 * regardless of what the folder is called.
 *
 * Usage
 *   node scripts/publish-pages.js [--dry-run] [--remote origin] [--branch gh-pages]
 *
 * Everything happens in a temporary clone of the branch. The working tree is not
 * touched, so a failed run leaves nothing to undo.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const INDEX_FILE = path.join(ROOT, 'SLIDES', 'decks.json');

function run(command, args, options = {}) {
  return execFileSync(command, args, {
    encoding: 'utf8',
    stdio: options.quiet ? 'pipe' : ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    ...options,
  });
}

function fail(message) {
  throw new Error(message);
}

/* Windows can keep a handle on the clone for a moment after git exits. A
 * leftover temp directory is not worth failing a deploy that already worked. */
function cleanup(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    /* the OS clears TEMP */
  }
}

function readIndex() {
  if (!fs.existsSync(INDEX_FILE)) fail(`no deck index at ${INDEX_FILE}`);
  const index = JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8').replace(/^\uFEFF/, ''));
  if (!Array.isArray(index.decks) || index.decks.length === 0) fail('the deck index lists no decks');
  for (const deck of index.decks) {
    if (!deck.folder || !deck.source || !deck.title) {
      fail(`every deck needs folder, source and title; got ${JSON.stringify(deck)}`);
    }
    const source = path.resolve(ROOT, deck.source);
    if (!fs.existsSync(path.join(source, 'index.html'))) {
      fail(`${deck.folder}: no index.html at ${source}`);
    }
    deck.absSource = source;
  }
  return index.decks.slice().sort((a, b) => (b.order || 0) - (a.order || 0));
}

function copyDirectory(source, destination, { skip = [] } = {}) {
  fs.mkdirSync(destination, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    if (skip.includes(entry.name)) continue;
    const from = path.join(source, entry.name);
    const to = path.join(destination, entry.name);
    if (entry.isDirectory()) copyDirectory(from, to, { skip });
    else fs.copyFileSync(from, to);
  }
}

function landingPage(decks) {
  const cards = decks.map((deck) => `      <a class="card" href="./${deck.folder}/">
        <span class="num">${String(deck.order).padStart(2, '0')}</span>
        <span class="label">${deck.title}</span>
      </a>`).join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Vocabulary tests</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 56px 32px 72px;
    font-family: "Segoe UI", Helvetica, Arial, sans-serif;
    color: #1f1a1a; background: #fff8f7;
  }
  main { max-width: 880px; margin: 0 auto; }
  h1 {
    margin: 0 0 6px; font-size: 34px; letter-spacing: 0.02em;
    font-family: Georgia, "Times New Roman", serif;
  }
  p.lede { margin: 0 0 36px; font-size: 15px; color: #6b5f5f; }
  .card {
    display: flex; align-items: baseline; gap: 20px;
    padding: 20px 24px; margin-bottom: 14px;
    border: 1px solid #c9b6b6; border-radius: 2px;
    background: #ffffff; text-decoration: none; color: inherit;
  }
  .card:hover { border-color: #98444a; }
  .card .num { font-size: 13px; color: #9a8a8a; letter-spacing: 0.08em; }
  .card .label { font-size: 19px; font-family: Georgia, "Times New Roman", serif; }
</style>
</head>
<body>
  <main>
    <h1>Vocabulary tests</h1>
    <p class="lede">C&middot;E&middot;L Mathayom &mdash; weekly entry tickets, M2 and M3.</p>
${cards}
  </main>
</body>
</html>
`;
}

function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const remote = args.includes('--remote') ? args[args.indexOf('--remote') + 1] : 'origin';
  const branch = args.includes('--branch') ? args[args.indexOf('--branch') + 1] : 'gh-pages';

  const decks = readIndex();
  const remoteUrl = run('git', ['-C', ROOT, 'remote', 'get-url', remote]).trim();
  if (!/github\.com/.test(remoteUrl)) fail(`${remote} is ${remoteUrl}, which is not a GitHub remote`);

  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'vocab-pages-'));
  const tree = path.join(work, 'tree');
  fs.mkdirSync(tree);

  let branchExists = true;
  try {
    run('git', ['ls-remote', '--exit-code', '--heads', remoteUrl, branch]);
  } catch {
    branchExists = false;
  }

  if (branchExists) {
    run('git', ['clone', '--quiet', '--depth', '1', '--branch', branch, remoteUrl, tree]);
  } else {
    run('git', ['-C', tree, 'init', '--quiet']);
    run('git', ['-C', tree, 'checkout', '--quiet', '--orphan', branch]);
    run('git', ['-C', tree, 'remote', 'add', 'origin', remoteUrl]);
  }

  /* The branch is a build artefact: the index decides what is on it. */
  for (const entry of fs.readdirSync(tree)) {
    if (entry === '.git') continue;
    fs.rmSync(path.join(tree, entry), { recursive: true, force: true });
  }

  for (const deck of decks) {
    copyDirectory(deck.absSource, path.join(tree, deck.folder), { skip: ['screenshots', 'out.pdf'] });
  }
  fs.writeFileSync(path.join(tree, 'index.html'), landingPage(decks));
  fs.writeFileSync(path.join(tree, '.nojekyll'), '');

  run('git', ['-C', tree, 'add', '--all']);

  let changed = true;
  try {
    run('git', ['-C', tree, 'diff', '--cached', '--quiet']);
    changed = false;
  } catch {
    changed = true;
  }

  const files = run('git', ['-C', tree, 'diff', '--cached', '--name-only']).trim().split('\n').filter(Boolean);
  const result = {
    remote: remoteUrl,
    branch,
    decks: decks.map((deck) => ({ folder: deck.folder, title: deck.title })),
    files: files.length,
    action: !branchExists ? 'new-branch' : changed ? 'update' : 'no-op',
    url: `https://elwrush.github.io/dsh-vocab-tests/`,
    pushed: false,
    verified: false,
  };

  if (dryRun) {
    console.log(JSON.stringify({ ...result, stage: 'dry-run' }, null, 2));
    cleanup(work);
    return;
  }

  if (changed) {
    run('git', ['-C', tree, '-c', 'user.name=elwrush', '-c', 'user.email=elwrushmel@gmail.com',
      'commit', '--quiet', '-m', `Publish ${decks.map((deck) => deck.title).join(', ')}`]);
    run('git', ['-C', tree, 'push', '--quiet', 'origin', `HEAD:${branch}`]);
    result.pushed = true;

    /* A push that reports success is not evidence: read the remote back. */
    const head = run('git', ['-C', tree, 'rev-parse', 'HEAD']).trim();
    const listed = run('git', ['ls-remote', remoteUrl, `refs/heads/${branch}`]).trim();
    result.verified = listed.startsWith(head);
    if (!result.verified) fail(`the push reported success but ${branch} holds ${listed.split(/\s/)[0]}, not ${head}`);
  }

  console.log(JSON.stringify(result, null, 2));
  cleanup(work);
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`\npublish-pages: ${error.message}\n`);
    process.exit(1);
  }
}
