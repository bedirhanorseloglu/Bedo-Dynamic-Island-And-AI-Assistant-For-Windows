import test from 'node:test';
import assert from 'node:assert/strict';
import { homeActivity, searchActivity } from '../src/settings/homeActivity.mjs';

const now = new Date(2027, 0, 1, 12);
const done = day => ({ timestamp: new Date(2027, 0, day, 9).getTime(), status: 'done' });

test('combines histories by time without reordering the input and counts actual completions', () => {
  const input = { codexJobs: [done(0), done(1)], claudeJobs: [done(1), done(-2)], jobsToday: 99 };
  const { jobs, completed, streak } = homeActivity(input, now);
  assert.equal(completed, 2);
  assert.equal(streak, 2);
  assert.equal(jobs[1].agent, 'Claude Code');
  assert.deepEqual(input.codexJobs[0], done(0));
});

test('empty, undated, future and pending jobs never inflate the summary', () => {
  assert.deepEqual(homeActivity({}, now), { jobs: [], completed: 0, streak: 0 });
  const result = homeActivity({ geminiJobs: [null, { status: 'done' }, { ...done(1), status: 'working' }, done(2)] }, now);
  assert.equal(result.completed, 0);
  assert.equal(result.streak, 0);
  assert.equal(result.jobs.at(-1).timestamp, null);
});

test('search supports Turkish titles and provider names without changing totals', () => {
  const { jobs } = homeActivity({ codexJobs: [{ title: 'Işık ayarları' }], geminiJobs: [done(1)] }, now);
  assert.equal(searchActivity(jobs, ' ışık ').length, 1);
  assert.equal(searchActivity(jobs, 'GEMİNİ').length, 1);
  assert.equal(searchActivity(jobs, ' ').length, 2);
  assert.equal(searchActivity(jobs, 'missing').length, 0);
});
