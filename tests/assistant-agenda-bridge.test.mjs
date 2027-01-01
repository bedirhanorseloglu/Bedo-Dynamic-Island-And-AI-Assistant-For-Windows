import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {once} from 'node:events';
import agenda from '../electron/assistant-agenda.cjs';
import bridge from '../electron/bedo-service.cjs';

test('Python agenda request reaches Electron, receives acknowledgement and fires once', {timeout:15000}, async t => {
  const paths = bridge.resolveBedoPaths();
  const script = `
import asyncio, json, sys
from bridge_ui import BridgeUI
async def run():
    ui = BridgeUI()
    task = asyncio.create_task(ui.agenda_requests.query(ui.emit, 'manage_schedule',
        dict(kind='timer', action='add', title='Deneme', delay_seconds=1)))
    reply = await asyncio.to_thread(sys.stdin.readline)
    ui.handle_command(json.loads(reply))
    assert 'kaydedildi' in await task
asyncio.run(run())
`;
  const child = spawn(paths.pythonExe, ['-X','utf8','-B','-c',script], {cwd:paths.projectDir, windowsHide:true});
  t.after(() => { if (child.exitCode == null) child.kill(); });
  const exited = once(child,'exit');
  let items = [];
  let deliveries = 0;
  const service = agenda.createAssistantAgenda({
    read: () => items,
    save: changes => { items = structuredClone(changes); },
    notify: () => { deliveries++; return true; },
  });
  const lines = createInterface({input:child.stdout});
  for await (const line of lines) {
    const request = JSON.parse(line);
    assert.equal(request.type,'agenda_request');
    service.handle(request, reply => child.stdin.end(JSON.stringify(reply) + '\n'));
  }
  assert.equal((await exited)[0], 0);
  assert.equal(items[0].title,'Deneme');
  await new Promise(resolve => setTimeout(resolve, 2250));
  assert.equal(deliveries,1);
  service.arm();
  assert.equal(deliveries,1);
});
