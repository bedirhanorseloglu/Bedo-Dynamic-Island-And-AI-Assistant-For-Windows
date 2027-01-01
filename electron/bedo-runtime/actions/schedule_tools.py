"""Shared function declarations for Gemini, GPT and Claude."""


def field(description, kind="STRING"):
    return {"type": kind, "description": description}


def tool(name, description, properties, *required):
    parameters = {"type": "OBJECT", "properties": properties}
    if required:
        parameters["required"] = list(required)
    return {"name": name, "description": description, "parameters": parameters}


title = field("Kısa başlık. Değişiklik için mevcut başlığı aynen kullan.")
repeat = field("none | daily | weekly")
series = field("Yalnızca kullanıcı tüm tekrarları iptal etmeyi açıkça onayladığında true.", "BOOLEAN")
start = field("Yerel başlangıç, YYYY-MM-DDTHH:mm")
timing = {
    "delay_seconds": field("Şu andan itibaren tam saniye. 20 dakika için 1200. Göreli zamanda bunu kullan.", "INTEGER"),
    "due_iso": field("Yerel YYYY-MM-DDTHH:mm veya bir sonraki HH:mm. Süre verildiyse boş bırak."),
}
search = {"query": field("today | tomorrow | next | week | upcoming | YYYY-MM-DD"),
          "limit": field("En fazla 20 kayıt", "INTEGER")}

SCHEDULE_TOOLS = [
    tool("get_calendar_events", "Bedo takvimindeki etkinlik ve hatırlatmaları oku.", search),
    tool("add_calendar_event", "Bedo takvimine toplantı veya randevu ekle.",
         {"title": title, "start_iso": start, "end_iso": field("Yerel bitiş, YYYY-MM-DDTHH:mm"),
          "location": field("Yer"), "notes": field("Notlar"), "repeat": repeat}, "title", "start_iso"),
    tool("delete_calendar_event", "Tek bir takvim kaydını açık iptal talebi üzerine kaldır.",
         {"title": title, "start_iso": start, "entire_series": series}, "title"),
    tool("get_reminders", "Bedo hatırlatıcılarını listele.", search),
    tool("add_reminder", "Bedo'ya hatırlatıcı ekle. Süre veya saat gereklidir.",
         {**timing, "title": title, "repeat": repeat, "notes": field("Notlar")}),
    tool("manage_schedule", "Alarm veya geri sayım kur. Kalan süreyi öğren, ertele veya iptal et.",
         {"kind": field("alarm | timer | reminder"), "action": field("add | list | snooze | cancel"),
          "title": title, **timing, **search, "repeat": repeat, "entire_series": series,
          "start_iso": field("Eşleşen kaydı belirlemek için önceki tarihi ve saati")}, "kind", "action"),
]
