"""Shared lifecycle and tool contract for non-Gemini voice sessions."""
import asyncio
from contextlib import asynccontextmanager
import os
from types import SimpleNamespace

from tool_defs import TOOL_DECLARATIONS


def schema(value):
    if isinstance(value, list):
        return [schema(item) for item in value]
    if isinstance(value, dict):
        return {k: v.lower() if k == "type" and isinstance(v, str) else schema(v)
                for k, v in value.items()}
    return value


def tools_for(provider):
    tools = []
    for t in TOOL_DECLARATIONS:
        if t["name"] == "toggle_webcam":
            continue
        tool = {"name": t["name"], "description": t["description"]}
        params = schema(t.get("parameters", {"type": "object", "properties": {}}))
        if provider == "openai":
            tool.update(type="function", parameters=params)
        else:
            tool["input_schema"] = params
        tools.append(tool)
    return tools


class VoiceSession:
    def __init__(self, live, instructions):
        self.live = live
        self.ui = live.ui
        self.instructions = instructions + (
            "\nBu sesli oturumda canlı kamera yok. Web araması için web_search_answer kullan. "
            "Sesli yanıtta Markdown ve kaynak numarası okuma.")
        self.work = None

    def cancel(self):
        if self.work and not self.work.done():
            self.work.cancel()

    async def close(self):
        self.cancel()
        if self.work:
            await asyncio.gather(self.work, return_exceptions=True)

    async def tool(self, call_id, name, args):
        if not any(t["name"] == name and name != "toggle_webcam" for t in TOOL_DECLARATIONS):
            return "Bu araç kullanılamıyor."
        result = await self.live._execute_tool(SimpleNamespace(id=call_id, name=name, args=args))
        return str(result.response["result"])

    def user(self, text):
        self.ui.mark_user_activity(True)
        self.ui.update_user_transcript(text, final=True, new_turn=True)

    def answer(self, text):
        self.ui.update_assistant_transcript(text, final=True)
        self.ui.write_log("JARVIS: " + text)

    def error(self, message):
        self.ui.write_log("ERR: " + message)
        self.ui.set_state("ERROR")


@asynccontextmanager
async def connect_voice(live, config, key, model):
    provider = os.getenv("BEDO_VOICE_PROVIDER", "gemini")
    if provider == "gemini":
        from google import genai
        client = genai.Client(api_key=key, http_options={"api_version": "v1alpha"})
        async with client.aio.live.connect(model=model, config=config) as session:
            yield session
        return
    if provider == "openai":
        from openai_voice import RealtimeVoice
        session = RealtimeVoice(live, config.system_instruction)
    elif provider == "claude":
        from claude_voice import ClaudeVoice
        session = ClaudeVoice(live, config.system_instruction)
    else:
        raise ValueError("Bilinmeyen ses sağlayıcısı")
    try:
        await session.open()
        yield session
    finally:
        await session.close()
