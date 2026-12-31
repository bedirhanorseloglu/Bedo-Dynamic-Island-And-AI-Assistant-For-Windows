export const release110 = {
  "version": "1.1.0",
  "date": "2026-12-31",
  "headline": {
    "tr": "Mesajların ve zamanın senin elinde.",
    "en": "Your messages, on your terms."
  },
  "highlights": [
    {
      id: 'light-clips', preset: 'light-clips',
      title: {tr:'Daha hafif pano',en:'A lighter clipboard'},
      subtitle: {tr:'Uzun metinlerin ve büyük görsellerin önizlemeleri daha az bellek kullanır.',en:'Previews of long text and large images use less memory.'},
      howTo: {tr:['Bir metin kopyala.','Adadaki Pano sekmesini aç.'],en:['Copy some text.','Open Clipboard in the Island.']}
    },
    {
      id: 'recent-jobs', preset: 'recent-jobs',
      title: {tr:'Son işler önünde',en:'Recent work in view'},
      subtitle: {tr:'Bedo, Codex geçmişinin tamamını belleğe almadan son işleri gösterir.',en:'See recent Codex jobs without loading the entire history into memory.'},
      howTo: {tr:['Codex’te bir görev başlat.','Adada Kod sekmesini aç.'],en:['Start a Codex task.','Open Code in the Island.']}
    },
    {
      "id": "wa-summary",
      "preset": "wa-summary",
      "title": {
        "tr": "Mesajların kısa özeti",
        "en": "WhatsApp at a glance"
      },
      "subtitle": {
        "tr": "Gemini son sekiz bildirime kadar özet çıkarabilir.",
        "en": "Gemini can summarize up to eight recent notifications."
      },
      "howTo": {
        "tr": [
          "Bildirimler’de Gemini ile özet ve taslağı aç.",
          "“WhatsApp mesajlarını özetle” yaz."
        ],
        "en": [
          "Enable Gemini summaries and drafts in Notifications.",
          "Type “Summarize WhatsApp messages”."
        ]
      },
      "action": {
        "type": "navigate",
        "tab": "notifications",
        "label": {
          "tr": "Ayarları aç",
          "en": "Open settings"
        }
      }
    },
    {
      "id": "wa-draft",
      "preset": "wa-draft",
      "title": {
        "tr": "Yanıtın hazır",
        "en": "Draft a reply"
      },
      "subtitle": {
        "tr": "Gemini bir yanıt önerir, gönderme kararı sende kalır.",
        "en": "Gemini suggests a reply and leaves sending to you."
      },
      "howTo": {
        "tr": [
          "Bildirimler’de Gemini ile özet ve taslağı aç.",
          "“Son WhatsApp mesajına cevap hazırla” yaz."
        ],
        "en": [
          "Enable Gemini summaries and drafts in Notifications.",
          "Type “Draft a reply to the last WhatsApp message”."
        ]
      },
      "action": {
        "type": "navigate",
        "tab": "notifications",
        "label": {
          "tr": "Ayarları aç",
          "en": "Open settings"
        }
      }
    },
    {
      "id": "wa-self",
      "preset": "wa-self",
      "title": {
        "tr": "Kendine bir not",
        "en": "Note to yourself"
      },
      "subtitle": {
        "tr": "Kendi numaran belirsizse WhatsApp alıcıyı seçmeni bekler.",
        "en": "WhatsApp lets you pick the recipient if your own number is unclear."
      },
      "howTo": {
        "tr": [
          "Bedo’ya “WhatsApp’tan kendime süt al yaz” de.",
          "WhatsApp’ta alıcıyı kontrol et."
        ],
        "en": [
          "Tell Bedo to write “Buy milk” to yourself on WhatsApp.",
          "Check the recipient in WhatsApp."
        ]
      }
    },
    {
      "id": "wa-groups",
      "preset": "wa-groups",
      "title": {
        "tr": "Gruplara biraz sessizlik",
        "en": "Quiet group chats"
      },
      "subtitle": {
        "tr": "Tanınan WhatsApp gruplarını tek ayarla sessize al.",
        "en": "Silence recognized WhatsApp groups with one switch."
      },
      "howTo": {
        "tr": [
          "Bildirimler’i aç.",
          "Tanınan grupları sessize al seçeneğini aç."
        ],
        "en": [
          "Open Notifications.",
          "Turn on Mute detected groups."
        ]
      },
      "action": {
        "type": "navigate",
        "tab": "notifications",
        "label": {
          "tr": "Ayarları aç",
          "en": "Open settings"
        }
      }
    },
    {
      "id": "wa-private",
      "preset": "wa-private",
      "title": {
        "tr": "Toplantıda sana özel",
        "en": "Private in meetings"
      },
      "subtitle": {
        "tr": "Toplantı modunda WhatsApp adları ve mesajları gizli kalsın.",
        "en": "Keep WhatsApp names and messages private during meetings."
      },
      "howTo": {
        "tr": [
          "Bildirimler’de toplantı gizliliğini aç.",
          "Toplantı moduna geç."
        ],
        "en": [
          "Enable meeting privacy in Notifications.",
          "Switch to Meeting mode."
        ]
      },
      "action": {
        "type": "navigate",
        "tab": "notifications",
        "label": {
          "tr": "Ayarları aç",
          "en": "Open settings"
        }
      }
    },
    {
      "id": "wa-compact",
      "preset": "wa-compact",
      "title": {
        "tr": "Oyunda yalnızca isim",
        "en": "Just the name"
      },
      "subtitle": {
        "tr": "Oyun sırasında WhatsApp mesajının yalnızca gönderenini gör.",
        "en": "See only the sender while you play."
      },
      "howTo": {
        "tr": [
          "Bildirimler’i aç.",
          "Oyun modunda yalnızca adı göster seçeneğini aç."
        ],
        "en": [
          "Open Notifications.",
          "Enable names only in Game mode."
        ]
      },
      "action": {
        "type": "navigate",
        "tab": "notifications",
        "label": {
          "tr": "Ayarları aç",
          "en": "Open settings"
        }
      }
    },
    {
      "id": "wa-priority",
      "preset": "wa-priority",
      "title": {
        "tr": "Öncelik sende",
        "en": "Priority contacts"
      },
      "subtitle": {
        "tr": "Seçtiğin kişiler WhatsApp sessize alma kurallarının dışında kalır.",
        "en": "Let selected contacts through WhatsApp mute rules."
      },
      "howTo": {
        "tr": [
          "Bildirimler’de Öncelikli kişiler alanını bul.",
          "Bildirimdeki tam adı yaz."
        ],
        "en": [
          "Find Priority contacts in Notifications.",
          "Enter the exact name shown in the notification."
        ]
      },
      "action": {
        "type": "navigate",
        "tab": "notifications",
        "label": {
          "tr": "Ayarları aç",
          "en": "Open settings"
        }
      }
    },
    {
      "id": "wa-muted",
      "preset": "wa-muted",
      "title": {
        "tr": "Biraz daha sessiz",
        "en": "Mute selected chats"
      },
      "subtitle": {
        "tr": "İstediğin kişi veya grubun WhatsApp bildirimlerini sustur.",
        "en": "Silence WhatsApp alerts from a contact or group."
      },
      "howTo": {
        "tr": [
          "Bildirimler’de Sessiz kişiler ve gruplar alanını bul.",
          "Bildirimdeki tam adı yaz."
        ],
        "en": [
          "Find Muted contacts and groups in Notifications.",
          "Enter the exact notification name."
        ]
      },
      "action": {
        "type": "navigate",
        "tab": "notifications",
        "label": {
          "tr": "Ayarları aç",
          "en": "Open settings"
        }
      }
    },
    {
      "id": "rest-slots",
      "preset": "rest-slots",
      "title": {
        "tr": "Ada sana göre",
        "en": "Your resting Island"
      },
      "subtitle": {
        "tr": "Ada kapalıyken bile pil düzeyini görebilirsin.",
        "en": "Keep battery level in sight while the Island rests."
      },
      "howTo": {
        "tr": [
          "Ada ayarlarını aç.",
          "Bedo’nun sağına pili ekle."
        ],
        "en": [
          "Open Island settings.",
          "Choose Battery for the right slot."
        ]
      },
      "action": {
        "type": "navigate",
        "tab": "island",
        "label": {
          "tr": "Ayarları aç",
          "en": "Open settings"
        }
      }
    },
    {
      "id": "clock-style",
      "preset": "clock-style",
      "title": {
        "tr": "Saatine renk kat",
        "en": "Style your clock"
      },
      "subtitle": {
        "tr": "Yazı tipini ve rengi aynı yerde dene.",
        "en": "Try a new typeface and color together."
      },
      "howTo": {
        "tr": [
          "Adadaki saat düzenleyicisini aç.",
          "Yeni bir görünüm seç."
        ],
        "en": [
          "Open the Island clock editor.",
          "Pick a new style."
        ]
      }
    },
    {
      "id": "focus-pause",
      "preset": "focus-pause",
      "title": {
        "tr": "Bir nefeslik mola",
        "en": "Pause before switching"
      },
      "subtitle": {
        "tr": "Dikkatini dağıtan uygulamaya geçmeden önce bir an dur.",
        "en": "Take a moment before switching to a distracting app."
      },
      "howTo": {
        "tr": [
          "Odak Koruması’na bir uygulama ekle.",
          "Odak sırasında o uygulamayı aç."
        ],
        "en": [
          "Add an app to Focus Guard.",
          "Open it during a focus session."
        ]
      },
      "action": {
        "type": "navigate",
        "tab": "focusguard",
        "label": {
          "tr": "Ayarları aç",
          "en": "Open settings"
        }
      }
    },
    {
      "id": "game-hide",
      "preset": "game-hide",
      "title": {
        "tr": "Oyun için alan",
        "en": "Room to play"
      },
      "subtitle": {
        "tr": "Tam ekrana geçince ada gözden çekilir.",
        "en": "The Island slips away when you enter full screen."
      },
      "howTo": {
        "tr": [
          "Oyun ayarlarında adayı gizlemeyi aç.",
          "Tam ekran bir oyun aç."
        ],
        "en": [
          "Choose to hide the Island in game settings.",
          "Open a game in full screen."
        ]
      },
      "action": {
        "type": "navigate",
        "tab": "gameopt",
        "label": {
          "tr": "Ayarları aç",
          "en": "Open settings"
        }
      }
    },
    {
      "id": "alert-stack",
      "preset": "alert-stack",
      "title": {
        "tr": "Mesajlar sırayla",
        "en": "Catch every message"
      },
      "subtitle": {
        "tr": "Yeni bildirimler geldiğinde okuduğun mesaj yerinde kalır.",
        "en": "Keep your place as new notifications arrive."
      },
      "howTo": {
        "tr": [
          "Birden fazla bildirim geldiğinde adaya git.",
          "Bildirim yığınını aç."
        ],
        "en": [
          "Go to the Island when alerts arrive.",
          "Open the notification stack."
        ]
      },
      "action": {
        "type": "navigate",
        "tab": "notifications",
        "label": {
          "tr": "Ayarları aç",
          "en": "Open settings"
        }
      }
    },
    {
      "id": "quick-volume",
      "preset": "quick-volume",
      "title": {
        "tr": "Tek hareketle ses",
        "en": "Quick volume control"
      },
      "subtitle": {
        "tr": "Ses düzeyini adadan ayrılmadan değiştir.",
        "en": "Adjust volume without leaving the Island."
      },
      "howTo": {
        "tr": [
          "Denetim Merkezi’ni aç.",
          "Ses sürgüsünü sağa çek."
        ],
        "en": [
          "Open Control Center.",
          "Drag the volume slider right."
        ]
      }
    },
    {
      "id": "apps-view",
      "preset": "apps-view",
      "title": {
        "tr": "Uygulamaların bir arada",
        "en": "Your apps together"
      },
      "subtitle": {
        "tr": "Yüklü uygulamalarına adadan ulaş.",
        "en": "Reach installed apps from the Island."
      },
      "howTo": {
        "tr": [
          "Adayı aç.",
          "Tüm uygulamaları seç."
        ],
        "en": [
          "Expand the Island.",
          "Choose All Apps."
        ]
      }
    },
    {
      "id": "chat-return",
      "preset": "chat-return",
      "title": {
        "tr": "Kaldığın yerden devam",
        "en": "Pick up again"
      },
      "subtitle": {
        "tr": "Bedo ile konuşmalarını geçmişte yeniden aç.",
        "en": "Reopen a conversation with Bedo in chat history."
      },
      "howTo": {
        "tr": [
          "Bedo’ya bir soru sor.",
          "Sohbet geçmişinde konuşmayı aç."
        ],
        "en": [
          "Ask Bedo a question.",
          "Open the conversation in chat history."
        ]
      },
      "action": {
        "type": "navigate",
        "tab": "bedochat",
        "label": {
          "tr": "Ayarları aç",
          "en": "Open settings"
        }
      }
    }
  ]
};
