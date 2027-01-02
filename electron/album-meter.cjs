'use strict';
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');

function createAlbumMeter({ executable, launch = spawn, send }) {
  let child;
  let timer;
  let wanted = false;
  let retries = 0;
  function start() {
    if (!wanted || child) return;
    const proc = launch(executable, [String(process.pid)], {
      windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
    });
    child = proc;
    const lines = createInterface({ input: proc.stdout });
    lines.on('line', line => {
      if (child !== proc || !wanted) return;
      const values = line.split(',').map(Number);
      if (values.length !== 3 || !values.every(n => Number.isInteger(n) && n >= 0 && n <= 255)) return;
      retries = 0;
      send(values);
    });
    function ended() {
      lines.close();
      if (child !== proc) return;
      child = null;
      if (wanted && retries++ < 2) timer = setTimeout(start, 1500);
    }
    proc.once('error', ended);
    proc.once('close', ended);
  }
  return active => {
    if (wanted === active) return;
    wanted = active;
    clearTimeout(timer);
    retries = 0;
    if (wanted) timer = setTimeout(start, 180);
    else {
      const previous = child;
      child = null;
      previous?.kill();
    }
  };
}
module.exports = { createAlbumMeter };
