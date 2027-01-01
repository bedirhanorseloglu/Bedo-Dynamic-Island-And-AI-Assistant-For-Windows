"""Correlate local agenda operations with Electron's durable write acknowledgement."""
import asyncio
from concurrent.futures import Future
import uuid


AGENDA_TOOLS = frozenset({
    "get_calendar_events", "add_calendar_event", "delete_calendar_event",
    "add_reminder", "get_reminders", "manage_schedule",
})


class AgendaRequests:
    def __init__(self):
        self.pending = {}

    async def query(self, emit, tool, args):
        token = uuid.uuid4().hex
        future = self.pending[token] = Future()
        try:
            emit("agenda_request", token=token, tool=tool, args=args)
            return await asyncio.wait_for(asyncio.wrap_future(future), timeout=5)
        except asyncio.TimeoutError:
            return "Takvimden onay gelmedi. İşlemi otomatik tekrarlama, önce listeyi kontrol et."
        finally:
            self.pending.pop(token, None)

    def resolve(self, message):
        future = self.pending.pop(message.get("token"), None)
        if future and future.set_running_or_notify_cancel():
            future.set_result(message.get("result") or "İşlem doğrulanamadı.")
