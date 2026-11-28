#!/usr/bin/env node
'use strict';

/**
 * Read the class standings: the cumulative table and the most-improved table,
 * straight from `vocab_entry_rankings`.
 *
 * Nothing is computed here. The view does the arithmetic, so a printed poster, a
 * report and this listing cannot disagree. A student with one paper has no
 * improvement figure (null, not zero) and is therefore absent from the improved
 * table rather than ranked last on a number that does not exist yet.
 *
 * Usage
 *   node show-standings.js [--term "Term 2"] [--level M2] [--class M2-4A] [--week 1] [--env <file>]
 *
 * With --week, the table is the standing after that week. Without it, the last
 * week for each student is shown.
 */

const fs = require('fs');

const DEFAULT_ENV = 'C:\\PROJECTS\\READING-ASSESSMENT\\.env';
const USER_AGENT = 'dsh-vocab-tests/1';

function readEnv(file) {
  const values = {};
  for (const line of fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (!/^[A-Z0-9_]+\s*=/u.test(line)) continue;
    const index = line.indexOf('=');
    values[line.slice(0, index).trim()] = line.slice(index + 1).trim().replace(/^["']|["']$/g, '');
  }
  return values;
}

function parseArgs(argv) {
  const options = { term: null, level: null, class: null, week: null, env: DEFAULT_ENV };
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
      case '--class': options.class = next(); break;
      case '--week': options.week = Number(next()); break;
      case '--env': options.env = next(); break;
      default: throw new Error(`unknown option ${arg}`);
    }
  }
  return options;
}

function pad(value, width) {
  return String(value ?? '').padEnd(width);
}

function right(value, width) {
  return String(value ?? '').padStart(width);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const values = readEnv(options.env);
  const url = values.SUPABASE_URL?.replace(/\/$/u, '');
  const key = values.SUPABASE_ESL_KEY;
  if (!url || !key) throw new Error(`${options.env} has no SUPABASE_URL / SUPABASE_ESL_KEY`);

  const filters = ['select=student_id,name,class_name,level,term,week,score,entries_sat,cumulative_score,cumulative_possible,cumulative_pct,improvement_net,rank_cumulative,rank_improvement', 'order=class_name.asc,cumulative_score.desc'];
  if (options.term) filters.push(`term=eq.${encodeURIComponent(options.term)}`);
  if (options.level) filters.push(`level=eq.${encodeURIComponent(options.level)}`);
  if (options.class) filters.push(`class_name=eq.${encodeURIComponent(options.class)}`);
  if (options.week !== null) filters.push(`week=eq.${options.week}`);

  const response = await fetch(`${url}/rest/v1/vocab_entry_rankings?${filters.join('&')}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'User-Agent': USER_AGENT, Accept: 'application/json' },
  });
  const rows = await response.json();
  if (!response.ok) throw new Error(`vocab_entry_rankings answered HTTP ${response.status}: ${JSON.stringify(rows).slice(0, 300)}`);
  if (rows.length === 0) {
    console.log('  no marked papers match that filter');
    return;
  }

  /* Without --week, keep each student's latest paper. */
  const latest = new Map();
  for (const row of rows) {
    const seen = latest.get(row.student_id);
    if (!seen || row.week > seen.week) latest.set(row.student_id, row);
  }
  const standing = [...latest.values()].sort((a, b) => a.class_name.localeCompare(b.class_name) || a.rank_cumulative - b.rank_cumulative);

  console.log('\nCUMULATIVE');
  console.log(`  ${pad('rank', 5)}${pad('class', 9)}${pad('name', 16)}${right('papers', 7)}${right('cum', 6)}${right('of', 5)}${right('%', 8)}`);
  for (const row of standing) {
    console.log(`  ${pad(row.rank_cumulative, 5)}${pad(row.class_name, 9)}${pad(row.name, 16)}` +
      `${right(row.entries_sat, 7)}${right(row.cumulative_score, 6)}${right(row.cumulative_possible, 5)}${right(row.cumulative_pct, 8)}`);
  }

  const improved = standing
    .filter((row) => row.improvement_net !== null)
    .sort((a, b) => b.improvement_net - a.improvement_net);
  console.log('\nMOST IMPROVED (against the term\'s first paper; a student needs two papers to appear)');
  if (improved.length === 0) {
    console.log('  nobody has sat two papers yet, so there is no improvement to rank');
  } else {
    console.log(`  ${pad('rank', 5)}${pad('class', 9)}${pad('name', 16)}${right('change', 8)}`);
    for (const row of improved) {
      console.log(`  ${pad(row.rank_improvement, 5)}${pad(row.class_name, 9)}${pad(row.name, 16)}${right(`${row.improvement_net > 0 ? '+' : ''}${row.improvement_net}`, 8)}`);
    }
  }
  console.log('');
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`\nshow-standings: ${error.message}\n`);
    process.exit(1);
  });
}
