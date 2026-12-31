import test from 'node:test';
import assert from 'node:assert/strict';
import { hardwareControls } from '../src/hud/homeControls.mjs';

test('omit the hardware group when GHelper is absent', () => {
  assert.deepEqual(hardwareControls({ ghelperInstalled: false }), []);
});

test('keep icons and translations paired for valid and unknown modes', () => {
  const modes = [{ icon: 'default' }, { icon: 'fast' }];
  for (const gpuMode of [undefined, 99, 'constructor']) {
    const controls = hardwareControls({ performanceMode: '1', gpuMode }, modes, modes);
    assert.deepEqual(controls.map(c => [c.icon, c.nameKey]), [
      ['fast', 'ghelper.perf.1'], ['default', 'ghelper.gpu.0'],
    ]);
  }
});
