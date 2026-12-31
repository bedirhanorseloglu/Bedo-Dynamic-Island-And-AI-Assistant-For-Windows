import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Vite replaces dist while the previous renderer may still be running.
// Opening a dock panel must not request a chunk from that previous build.
for (const [file, panels] of [
  ['App.jsx', ['AllAppsOverlay', 'FocusTabView', 'MirrorOverlay', 'PerfMonitorTab', 'AgendaCalendar']],
  ['components/island/HomeTabView.jsx', ['ClockCustomizerPanel']],
]) {
  test(`${file} loads dock panels with the renderer`, () => {
    const source = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8');
    for (const panel of panels) {
      assert.match(source, new RegExp(`^import +${panel} +from `, 'm'));
    }
  });
}
