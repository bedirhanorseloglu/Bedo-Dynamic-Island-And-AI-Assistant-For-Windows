import test from 'node:test';
import assert from 'node:assert/strict';
import { finishSetup, tourSteps } from '../src/onboarding/firstRun.mjs';

test('first setup requests the tour once, without also sending a replay', () => {
  assert.deepEqual(finishSetup(true, true), {
    onboardingCompleted: true, islandTourCompleted: false, replayIslandTour: 0,
  });
  assert.deepEqual(finishSetup(true, false), {
    onboardingCompleted: true, islandTourCompleted: true, replayIslandTour: 0,
  });
});

test('closing a replay preserves settings and starting it uses a fresh trigger', () => {
  assert.deepEqual(finishSetup(false, false), {});
  assert.deepEqual(finishSetup(false, true, 1234), {
    onboardingCompleted: true, islandTourCompleted: false, replayIslandTour: 1234,
  });
});

test('tour instructions follow activation preferences in both languages', () => {
  const click = { islandOpenMode: 'On click', globalShortcutsEnabled: false };
  for (const lang of ['tr', 'en']) {
    const normal = tourSteps({}, lang);
    const custom = tourSteps(click, lang);
    assert.equal(normal.length, 14);
    assert.match(normal[0].text, lang === 'tr' ? /İmleci/ : /Hover/);
    assert.match(custom[0].text, lang === 'tr' ? /tıkla/ : /Click/);
    assert.equal(normal.find(p => p.id === 'keys').keys, true);
    assert.equal(custom.find(p => p.id === 'keys').keys, false);
  }
});


test('both tours share stable destinations and cover the nine Island tabs', () => {
  const pages = tourSteps({ userName: 'Deniz Test' }, 'tr');
  assert.match(pages[0].title, /Deniz$/);
  assert.equal(new Set(pages.map(p => p.id)).size, pages.length);
  assert.deepEqual(pages.map(p => p.id), tourSteps({}, 'en').map(p => p.id));
  assert.deepEqual(pages.filter(p => p.tab).map(p => p.tab),
    ['home', 'music', 'drop', 'robo', 'timer', 'sleep', 'notes', 'cal', 'perf']);
  assert.equal(pages.at(-1).id, 'finish');
});
