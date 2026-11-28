/**
 * Prove the standings view computes cumulative and improvement before any real
 * marking exists.
 *
 * Inserts a self-contained term (ZZ-TEST), three students over two papers, reads
 * the view back, checks the arithmetic, and deletes everything it inserted —
 * including on failure. Nothing it writes outlives the run.
 */
const fs = require('fs');

const ENV = 'C:\\PROJECTS\\READING-ASSESSMENT\\.env';
const values = {};
for (const line of fs.readFileSync(ENV, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
  if (!/^[A-Z0-9_]+\s*=/u.test(line)) continue;
  const i = line.indexOf('=');
  values[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
}
const URL = values.SUPABASE_URL.replace(/\/$/u, '');
const KEY = values.SUPABASE_ESL_KEY;
const headers = {
  apikey: KEY,
  Authorization: `Bearer ${KEY}`,
  'User-Agent': 'dsh-vocab-tests/1',
  'Content-Type': 'application/json',
};

const TERM = 'ZZ-TEST';
const YEAR = 2099;
const tests = [
  { entry_id: `${YEAR}-01-01-M2`, level: 'M2', academic_year: YEAR, term: TERM, week: 1, week_date: `${YEAR}-01-01`, focus: 'test', bands: { B1: 8, B2: 2 }, max_marks: 10, key: { answers: {} }, key_hash: 'test' },
  { entry_id: `${YEAR}-01-08-M2`, level: 'M2', academic_year: YEAR, term: TERM, week: 2, week_date: `${YEAR}-01-08`, focus: 'test', bands: { B1: 8, B2: 2 }, max_marks: 10, key: { answers: {} }, key_hash: 'test' },
];
/* student, paper, score */
const scores = [
  { student_id: 't1', name: 'A', class_name: 'ZZ-1', entry_id: tests[0].entry_id, score: 4, status: 'marked' },
  { student_id: 't1', name: 'A', class_name: 'ZZ-1', entry_id: tests[1].entry_id, score: 9, status: 'marked' },
  { student_id: 't2', name: 'B', class_name: 'ZZ-1', entry_id: tests[0].entry_id, score: 8, status: 'marked' },
  { student_id: 't2', name: 'B', class_name: 'ZZ-1', entry_id: tests[1].entry_id, score: 8, status: 'marked' },
  { student_id: 't3', name: 'C', class_name: 'ZZ-1', entry_id: tests[0].entry_id, score: 10, status: 'marked' },
  { student_id: 't3', name: 'C', class_name: 'ZZ-1', entry_id: tests[1].entry_id, score: 6, status: 'marked' },
  /* absent, so it must not reach the view */
  { student_id: 't4', name: 'D', class_name: 'ZZ-1', entry_id: tests[0].entry_id, score: 2, status: 'absent' },
];

async function post(table, rows) {
  const r = await fetch(`${URL}/rest/v1/${table}`, {
    method: 'POST', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify(rows),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`insert ${table}: HTTP ${r.status} ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

async function remove(table, filter) {
  const r = await fetch(`${URL}/rest/v1/${table}?${filter}`, { method: 'DELETE', headers });
  if (!r.ok && r.status !== 404) throw new Error(`delete ${table}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
}

async function main() {
  let inserted = false;
  try {
    await post('vocab_entry_tests', tests);
    inserted = true;
    await post('vocab_entry_scores', scores);

    const r = await fetch(
      `${URL}/rest/v1/vocab_entry_rankings?term=eq.${TERM}&select=student_id,week,score,entries_sat,cumulative_score,improvement_net,rank_cumulative,rank_improvement&order=student_id.asc,week.asc`,
      { headers },
    );
    const rows = await r.json();
    if (!r.ok) throw new Error(`view: HTTP ${r.status} ${JSON.stringify(rows).slice(0, 300)}`);

    console.log('student week score sat cumulative improvement rank_cum rank_impr');
    for (const row of rows) {
      console.log(`  ${row.student_id}   ${row.week}   ${row.score}    ${row.entries_sat}    ${row.cumulative_score}      ` +
        `${row.improvement_net ?? '—'}      ${row.rank_cumulative}       ${row.rank_improvement ?? '—'}`);
    }

    const week2 = rows.filter((row) => row.week === 2);
    const by = Object.fromEntries(week2.map((row) => [row.student_id, row]));
    const checks = [
      ['t1 cumulative 13', by.t1.cumulative_score === 13],
      ['t1 improvement +5', by.t1.improvement_net === 5],
      ['t2 improvement 0', by.t2.improvement_net === 0],
      ['t3 improvement -4', by.t3.improvement_net === -4],
      ['t1 most improved (rank 1)', by.t1.rank_improvement === 1],
      ['t2/t3 tie on cumulative', by.t2.rank_cumulative === by.t3.rank_cumulative],
      ['absent t4 excluded', !rows.some((row) => row.student_id === 't4')],
      ['improvement null at week 1', rows.filter((row) => row.week === 1).every((row) => row.improvement_net === null)],
    ];
    for (const [name, ok] of checks) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
    if (checks.some(([, ok]) => !ok)) process.exitCode = 1;
  } finally {
    if (inserted) {
      await remove('vocab_entry_scores', `entry_id=like.${YEAR}-*`);
      await remove('vocab_entry_tests', `academic_year=eq.${YEAR}`);
      console.log('cleaned up the synthetic term');
    }
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
