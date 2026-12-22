function normalizeForMatch(text) {
  return String(text || '')
    .trim()
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .toLowerCase()
    .replace(/\u0307/g, '')
    .replace(/ı/g, 'i')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c');
}

const EXPLICIT_BROWSER_SEARCH_RE = /\b(tarayicida|chrome'?da|edge'?de|firefox'?ta|google'?da|youtube'?da|spotify'?da)\b.*\b(ara|ac|git|tikla|yaz|doldur|indir|kapat|cal|oynat)\b/i;

const NEGATIVE_GUARD_PATTERNS = [
  /^(cevir|translate)\s*:/i,
  /\b(nedir|kimdir|neden|nicin|nasil calisir|ne demek|anlami ne|farki ne|kac tane|kac yasinda|acikla)\b/i,
  /\b(saat kac|pil durumu|sarj durumu|batarya durumu)\b/i,
  /\b(ozetle|ozetini cikar|summarize|explain|what is|who is|why is|how many|what time is it|weather forecast|battery status)\b/i,
  /\b(what does\b.*\bmean|how does\b.*\bwork)\b/i,
  /\b(siir yaz|hikaye yaz|saka yap|fikra anlat|write a poem|tell me a joke|write a story)\b/i,
  /\b(kod\w*|script\w*|betik\w*|fonksiyon\w*|komponent\w*|bilesen\w*|taslak\w*|sablon\w*|regex\w*|algoritma\w*|komut\w*)\s+(yaz\w*|olustur\w*|uret\w*|hazirla\w*|ver\w*|oner\w*)\b/i,
  /\b(bana|bir|kurumsal|profesyonel|kisa|resmi)\b.*\b(mail|e-?posta|mesaj|metin|yazi)\s+(yaz\w*|hazirla\w*|olustur\w*)\b/i,
  /\b(write|generate|draft|suggest|recommend)\s+(?:me\s+)?(?:a |an |some |the )?(?:code|script|function|component|email|mail|message|draft|template|regex|command)\b/i,
  /\b(python|javascript|typescript|react|html|css|sql|java|c#|c\+\+|rust|go)'?(?:da|de|ta|te|ile)?\b.*\b(yaz\w*|kod\w*|olustur\w*)\b/i,
];

const WEATHER_QUERY_RE = /\b(hava durumu|hava nasil)\b/i;
const PURE_QUESTION_ENDING_RE = /\?\s*$/;

const STRONG_UI_ACTION_PATTERNS = [
  // Turkish UI / desktop automation verbs & phrases
  /\b(tikla\w*|cift tikla\w*|sag tikla\w*|buton\w*\s+bas|dugme\w*\s+bas|sekme\w*\s+gec)\b/i,
  /\b(ac ve|acip)\b/i,
  /\b(formu doldur\w*|form doldur\w*|kutu\w*\s+yaz|arama kutu\w*|adres cubug\w*|metin kutu\w*)\b/i,
  EXPLICIT_BROWSER_SEARCH_RE,
  /\b(dosya\w*\s+olustur\w*|klasor\w*\s+olustur\w*|dosya\w*\s+sil\w*|klasor\w*\s+sil\w*|dosya\w*\s+tasi\w*|klasor\w*\b.*\bkoy\w*|dosya\w*\s+kopyala\w*|yeniden adlandir\w*|dosya\w*\s+bul\w*|klasor\w*\s+bul\w*|bilgisayar\w*\b.*\b(ara\w*|bul\w*|ac\w*)|belge\w*\b.*\b(bul\w*|ac\w*|olustur\w*|sil\w*|duzenle\w*)|indirilen\w*\b.*\b(bul\w*|ac\w*|sil\w*|tasi\w*))\b/i,
  /\b(terminal\w*|powershell\w*|komut istem\w*|cmd\w*)\b.*\b(calistir\w*|yaz\w*|yurut\w*|uygula\w*)\b/i,
  /\b(ekrani kontrol et ve|ekrana bak ve|ekranimdaki\b.*\b(tikla\w*|ac\w*|kapat\w*|sil\w*|yaz\w*)|masaust\w*\b.*\b(olustur\w*|sil\w*|tasi\w*|kopyala\w*|ac\w*|kaydet\w*)|masaustundeki\b.*\b(dosya\w*|klasor\w*))\b/i,
  /\b(ayarlari ac\w*|sistem ayarlarini ac\w*|denetim masasini ac\w*|gorev yoneticisini ac\w*)\b/i,
  /\b(e-?posta gonder\w*|mail gonder\w*|mesaj gonder\w*|whatsapp'?tan\b.*\bgonder\w*)\b/i,
  /\b(asagi kaydir\w*|yukari kaydir\w*|sec ve|indir ve|yukle ve)\b/i,
  /\b(buna tikla\w*|su butona bas\w*|bu butona bas\w*|buraya\b.*\byaz\w*|bu pencereyi kapat\w*|sekmeyi kapat\w*)\b/i,

  // English UI / desktop automation verbs & phrases
  /\b(click(?:\s+on)?|double[- ]click|right[- ]click)\b/i,
  /\b(navigate to|go to\s+\S+\s+and|open\s+.+\s+and)\b/i,
  /\b(fill out|fill in|fill the form|type\s+.+\s+into)\b/i,
  /\b(check my screen and|(?:click|tap|press|type|open|close|select|scroll|read|check|find|locate|save|delete|move|copy)\b.*\bon (?:my |the )?(?:screen|desktop)|on (?:my |the )?(?:screen|desktop)\b.*\b(?:click|tap|press|type|open|close|select|scroll|delete|move|copy))\b/i,
  /\b(send (?:an? )?(?:email|mail|message)|reply to\s+.+\s+message)\b/i,
  /\b(create (?:a )?(?:file|folder)|delete (?:the )?(?:file|folder)|move (?:the )?(?:file|folder)|copy (?:the )?(?:file|folder)|rename (?:the )?(?:file|folder)|find (?:the |my )?(?:file|folder)|locate (?:the |my )?(?:file|folder))\b/i,
  /\b(run\b.*\b(?:in|on) (?:terminal|powershell|cmd)|in (?:terminal|powershell|cmd)\b.*\brun|execute\b.*\bcommand)\b/i,
  /\b(search in (?:browser|chrome|edge)|download\s+.+\s+from)\b/i,
];

const ACTION_VERB_RE = /\b(ac|kapat\w*|tikla\w*|doldur\w*|gonder\w*|indir\w*|sil\w*|tasi\w*|kopyala\w*|sec\w*|kaydet\w*|calistir\w*|oynat\w*|cal|bul\w*|olustur\w*|duzenle\w*|open|close|click|type|fill|send|download|delete|move|copy|select|save|run|navigate|scroll|play|find|locate|create|rename)\b/i;
const TARGET_CONTEXT_RE = /\b(chrome\w*|edge\w*|firefox\w*|brave\w*|spotify\w*|youtube\w*|discord\w*|vscode\w*|cursor\w*|word\w*|excel\w*|powerpoint\w*|paint\w*|hesap makine\w*|calculator\w*|notepad|not defter\w*|explorer|dosya gezgin\w*|terminal\w*|powershell\w*|cmd\w*|dosya\w*|klasor\w*|masaust\w*|belge\w*|indirilen\w*|bilgisayar\w*|ekran\w*|tarayici\w*|uygulama\w*|program\w*|pencere\w*|sekme\w*|buton\w*|form\w*|mail\w*|e-?posta\w*|whatsapp\w*|ayarlar\w*|browser|desktop|documents|downloads|screen|window|tab|button|file|folder|app|application|url|http)\b|\.(?:txt|md|pdf|docx?|xlsx?|pptx?|csv|json|zip)\b/i;
const MULTI_STEP_CONNECTOR_RE = /\b(ve|sonra|ardindan|sonrasinda|and then|then|and)\b/i;

const PURE_IMAGE_EXPLAIN_RE = /\b(bu ne|ne var|ne yaziyor|ne goruyorsun|ne anlama geliyor|acikla\w*|ozetle\w*|cevir\w*|oku\b|analiz et|neden olur|nedir|what is this|what does this|explain|summarize|translate|read this|describe)\b/i;

const IMAGE_UI_ACTION_RE = /\b(tikla\w*|cift tikla\w*|sag tikla\w*|bas\b|buton\w*|dugme\w*|doldur\w*|buraya\b.*\byaz\w*|kutu\w*\s+yaz\w*|not defter\w*\b.*\b(yaz\w*|gecir\w*|aktar\w*|kaydet\w*)|masaust\w*\b.*\b(kaydet\w*|olustur\w*|tasi\w*|sil\w*)|pencere\w*\s+kapat\w*|sekme\w*\s+kapat\w*|uygulama\w*\s+ac\w*|click|double[- ]click|right[- ]click|press|tap|fill|type\b.*\bhere|close this|open this|save\b.*\bdesktop|write\b.*\bnotepad)\b/i;

export function shouldRouteImageToOperator({
  text,
  agentModeEnabled = false,
  operatorBusy = false,
} = {}) {
  const raw = String(text || '').trim();
  if (operatorBusy) {
    return {
      trigger: true,
      mode: 'steer',
      reason: 'operator_busy_steer',
      confidence: 1.0,
    };
  }
  if (!raw) {
    return {
      trigger: false,
      mode: 'vision_chat',
      reason: 'vision_explain',
      confidence: 0.95,
    };
  }

  const normalized = normalizeForMatch(raw);
  const isPureQuestion =
    PURE_QUESTION_ENDING_RE.test(normalized) ||
    PURE_IMAGE_EXPLAIN_RE.test(normalized) ||
    NEGATIVE_GUARD_PATTERNS.some((re) => re.test(normalized));

  if (IMAGE_UI_ACTION_RE.test(normalized) && !/^(cevir|translate)\s*:/i.test(normalized) && !PURE_QUESTION_ENDING_RE.test(normalized)) {
    return {
      trigger: true,
      mode: 'start',
      reason: 'image_action_intent',
      confidence: 0.94,
    };
  }

  if (agentModeEnabled && !isPureQuestion) {
    return {
      trigger: true,
      mode: 'start',
      reason: 'agent_mode_with_image',
      confidence: 0.92,
    };
  }

  return {
    trigger: false,
    mode: 'vision_chat',
    reason: 'vision_question',
    confidence: 0.9,
  };
}

export function shouldTriggerOperator({
  text,
  agentModeEnabled = false,
  hasPendingBuddyImage = false,
} = {}) {
  const raw = String(text || '').trim();
  if (!raw) {
    return { trigger: false, reason: 'chat_only', confidence: 0 };
  }

  if (hasPendingBuddyImage) {
    return { trigger: false, reason: 'vision_buddy', confidence: 0 };
  }

  if (agentModeEnabled) {
    return { trigger: true, reason: 'agent_mode', confidence: 1.0 };
  }

  const normalized = normalizeForMatch(raw);

  // Evaluate negative / pure-question guards BEFORE any UI phrase matching
  if (NEGATIVE_GUARD_PATTERNS.some((re) => re.test(normalized))) {
    return { trigger: false, reason: 'chat_only', confidence: 0.9 };
  }

  if (WEATHER_QUERY_RE.test(normalized) && !EXPLICIT_BROWSER_SEARCH_RE.test(normalized)) {
    return { trigger: false, reason: 'chat_only', confidence: 0.9 };
  }

  // Pure interrogative sentences stay in normal Bedo chat
  if (PURE_QUESTION_ENDING_RE.test(normalized)) {
    return { trigger: false, reason: 'chat_only', confidence: 0.85 };
  }

  // Strong explicit UI/desktop automation phrases
  if (STRONG_UI_ACTION_PATTERNS.some((re) => re.test(normalized))) {
    return { trigger: true, reason: 'intent_match', confidence: 0.92 };
  }

  // Multi-step or verb + desktop target combinations
  const hasVerb = ACTION_VERB_RE.test(normalized);
  const hasTarget = TARGET_CONTEXT_RE.test(normalized);
  const hasConnector = MULTI_STEP_CONNECTOR_RE.test(normalized);

  if (hasVerb && hasTarget && (hasConnector || normalized.split(/\s+/).length >= 3)) {
    return { trigger: true, reason: 'intent_match', confidence: 0.84 };
  }

  return { trigger: false, reason: 'chat_only', confidence: 0.7 };
}
