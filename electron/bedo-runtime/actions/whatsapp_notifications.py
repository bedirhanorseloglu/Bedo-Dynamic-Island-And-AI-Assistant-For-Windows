import asyncio
import uuid
from concurrent.futures import Future


class NotificationRequests:
    def __init__(self):
        self.pending = {}

    async def query(self, emit, action, contact):
        if action not in ("read", "summary", "draft"):
            return "Geçersiz WhatsApp işlemi."
        token = uuid.uuid4().hex
        future = self.pending[token] = Future()
        try:
            emit("whatsapp_query", token=token, action=action, contact=str(contact or "")[:128])
            return await asyncio.wait_for(asyncio.wrap_future(future), timeout=5)
        except asyncio.TimeoutError:
            return "Bildirim geçmişine erişilemedi. Mesaj içeriği tahmin etme."
        finally:
            self.pending.pop(token, None)

    def resolve(self, cmd):
        future = self.pending.pop(cmd.get("token"), None)
        if future and future.set_running_or_notify_cancel():
            future.set_result(cmd.get("result"))
