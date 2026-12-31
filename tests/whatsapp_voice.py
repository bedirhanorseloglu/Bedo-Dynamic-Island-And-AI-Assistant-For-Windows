from pathlib import Path
import sys
import asyncio
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'electron' / 'bedo-runtime'))
from actions.whatsapp_notifications import NotificationRequests
from bridge_ui import BridgeUI


class Voice(unittest.IsolatedAsyncioTestCase):
    async def test_routing(self):
        requests = NotificationRequests()
        events = []
        def emit(kind, **data):
            self.assertEqual(kind, 'whatsapp_query')
            events.append(data)
        tasks = [asyncio.create_task(requests.query(emit,'read',name)) for name in ['Ali','Ayşe']]
        await asyncio.sleep(0)
        for data in reversed(events):
            requests.resolve(dict(token=data['token'],result=data['contact']))
        self.assertEqual(await asyncio.gather(*tasks), ['Ali','Ayşe'])
        self.assertFalse(requests.pending)

    async def test_bridge(self):
        def emit(event):
            ui.handle_command(dict(cmd='whatsapp_result',token=event['token'],result={'text':'ok'}))
        ui = BridgeUI(emit)
        self.assertEqual(await ui.whatsapp_requests.query(ui.emit,'draft',''),{'text':'ok'})

if __name__ == '__main__':
    unittest.main()
