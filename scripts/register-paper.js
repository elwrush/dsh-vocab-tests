#!/usr/bin/env node
'use strict';

/**
 * Register the week's papers in `vocab_entry_tests`.
 *
 * The row carries what marking and reporting need: the level, the week, the band
 * mix, and the key as jsonb (the ten letters plus the item metadata). The hash
 * makes a re-run identifiable, so the week can be registered twice and the second
 * run corrects the row instead of failing.
 *
 * The papers are upserted on `entry_id`, so this is safe to run after any edit.
 *
 * Usage
 *   node register-paper.js --m2 <file> --m3 <file> [--env <file>]
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_ENV = 'C:\\PROJECTS\\READING-ASSESSMENT\\.env';
const USER_AGENT = 'dsh-vocab-tests/1';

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

function keyFor(paper) {
  const answers = {};
  for (const item of paper.items) answers[String(item.number)] = item.answer;
  return {
    answers,
    items: paper.items.map((item) => ({
      number: item.number,
      word: item.word,
      band: item.band,
      gloss: item.key,
      answer: item.answer,
    })),
  };
}

function rowFor(paper) {
  const key = keyFor(paper);
  return {
    entry_id: paper.entry_id,
    level: paper.level,
    academic_year: paper.academic_year,
    term: paper.term,
    week: paper.week,
    week_date: paper.date,
    focus: paper.focus || '',
    bands: paper.bands || {},
    max_marks: paper.max_marks,
    key,
    key_hash: crypto.createHash('sha256').update(JSON.stringify(key)).digest('hex'),
  };
}

async function main() {
  const args = process.argv.slice(2);
  const options = { m2: null, m3: null, env: DEFAULT_ENV };
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--m2') options.m2 = args[++i];
    else if (args[i] === '--m3') options.m3 = args[++i];
    else if (args[i] === '--env') options.env = args[++i];
  }
  if (!options.m2 || !options.m3) throw new Error('--m2 and --m3 are required');

  const values = readEnv(options.env);
  const url = values.SUPABASE_URL;
  const key = values.SUPABASE_ESL_KEY;
  if (!url || !key) throw new Error(`${options.env} has no SUPABASE_URL / SUPABASE_ESL_KEY`);

  const rows = [readJson(path.resolve(options.m2)), readJson(path.resolve(options.m3))].map(rowFor);

  const response = await fetch(`${url.replace(/\/$/u, '')}/rest/v1/vocab_entry_tests?on_conflict=entry_id`, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'User-Agent': USER_AGENT,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=representation',
    },
    body: JSON.stringify(rows),
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`vocab_entry_tests answered HTTP ${response.status}: ${body.slice(0, 400)}`);
  for (const row of JSON.parse(body)) {
    const bands = Object.entries(row.bands || {}).filter(([, n]) => n).map(([band, n]) => `${band} ${n}`).join(' ');
    console.log(`  ${row.entry_id}  week ${row.week}  ${bands}  max ${row.max_marks}  key ${String(row.key_hash).slice(0, 12)}`);
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`\nregister-paper: ${error.message}\n`);
    process.exit(1);
  });
}
