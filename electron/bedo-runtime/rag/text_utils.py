"""
Turkish & Multilingual Unicode Normalization, Tokenization, and Morphological Stemming.

Fixes the legacy ASCII-only regex bug (`[a-z0-9]+`) that stripped Turkish characters
(`ç, ğ, ı, ö, ş, ü`) mid-word, while supporting diacritic-insensitive matching and
agglutinative Turkish suffix stemming for high-recall BM25 sparse retrieval.
"""

from __future__ import annotations

import re
import unicodedata

# Word pattern preserving all Unicode letters (Turkish ç, ğ, ı, ö, ş, ü included) and digits/versions
_WORD_RE = re.compile(r"[^\W_]+(?:\.\d+)*", re.UNICODE)

_TR_ASCII_MAP = str.maketrans({
    "ç": "c",
    "ğ": "g",
    "ı": "i",
    "ö": "o",
    "ş": "s",
    "ü": "u",
    "â": "a",
    "î": "i",
    "û": "u",
})

STOPWORDS_TR_EN: frozenset[str] = frozenset({
    # Turkish function words / question particles
    "acaba", "ama", "ancak", "artık", "artik", "asla", "az", "bana", "bazı", "bazi",
    "belki", "ben", "beni", "benim", "beri", "bile", "bir", "biraz", "birçok", "bircok",
    "biri", "birkaç", "birkac", "birşey", "birsey", "biz", "bize", "bizim", "bu", "buna",
    "bunda", "bundan", "bunlar", "bunu", "bunun", "burada", "çok", "cok", "çünkü", "cunku",
    "da", "daha", "dahi", "de", "defa", "değil", "degil", "diye", "dolayı", "dolayi",
    "eğer", "eger", "en", "fakat", "gibi", "göre", "gore", "hala", "hâlâ", "hangi",
    "hem", "henüz", "henuz", "hep", "hepsi", "her", "herhangi", "herkes", "hiç", "hic",
    "hiçbir", "hicbir", "için", "icin", "ile", "ilgili", "ise", "işte", "iste", "kadar",
    "karşı", "karsi", "kaç", "kac", "kendi", "ki", "kim", "kime", "kimi", "kimse",
    "mı", "mi", "mu", "mü", "nasıl", "nasil", "ne", "neden", "nedir", "nerede", "nereye",
    "niçin", "nicin", "niye", "o", "olan", "olarak", "oldu", "olduğu", "oldugu", "oldukça",
    "olmak", "olur", "ona", "ondan", "onlar", "onu", "onun", "orada", "oysa", "öyle",
    "oyle", "pek", "rağmen", "ragmen", "sadece", "sanki", "sen", "sana", "senin", "siz",
    "size", "sizin", "sonra", "şey", "sey", "şimdi", "simdi", "şu", "su", "şuna", "şunu",
    "tarafından", "tarafindan", "tüm", "tum", "üzere", "uzere", "var", "vardır", "ve",
    "veya", "ya", "yani", "olarak", "lütfen", "lutfen", "hakkında", "hakkinda", "neler",
    "nelerdir", "bana", "söyle", "soyle", "anlat", "açıkla", "acikla",
    # English stopwords
    "a", "about", "above", "after", "again", "all", "also", "am", "an", "and", "any",
    "are", "as", "at", "be", "because", "been", "before", "being", "below", "between",
    "both", "but", "by", "can", "could", "did", "do", "does", "doing", "down", "during",
    "each", "few", "for", "from", "further", "had", "has", "have", "having", "he", "her",
    "here", "hers", "herself", "him", "himself", "his", "how", "i", "if", "in", "into",
    "is", "it", "its", "itself", "just", "me", "more", "most", "my", "myself", "no",
    "nor", "not", "now", "of", "off", "on", "once", "only", "or", "other", "our", "ours",
    "out", "over", "own", "same", "she", "should", "so", "some", "such", "than", "that",
    "the", "their", "theirs", "them", "themselves", "then", "there", "these", "they",
    "this", "those", "through", "to", "too", "under", "until", "up", "very", "was", "we",
    "were", "what", "when", "where", "which", "while", "who", "whom", "why", "will",
    "with", "would", "you", "your", "yours",
})

# Common Turkish inflectional & derivational suffixes (longest first) for lightweight stemming
_TR_SUFFIXES: tuple[str, ...] = (
    "larımızdan", "lerimizden", "larındaki", "lerindeki", "larından", "lerinden",
    "larımızı", "lerimizi", "larımıza", "lerimize", "larında", "lerinde",
    "larının", "lerinin", "larıyla", "leriyle", "lardan", "lerden",
    "larını", "lerini", "larına", "lerine", "larda", "lerde",
    "ların", "lerin", "larla", "lerle", "ları", "leri",
    "sından", "sinden", "sunda", "sünde", "sında", "sinde",
    "mızdan", "mizden", "nızdan", "nizden",
    "daki", "deki", "taki", "teki",
    "ndan", "nden", "dan", "den", "tan", "ten",
    "yla", "yle", "la", "le",
    "nın", "nin", "nun", "nün",
    "ımız", "imiz", "umuz", "ümüz", "ınız", "iniz", "unuz", "ünüz",
    "mız", "miz", "muz", "müz", "nız", "niz", "nuz", "nüz",
    "ın", "in", "un", "ün",
    "lar", "ler",
    "lık", "lik", "luk", "lük",
    "dir", "dır", "dur", "dür", "tir", "tır", "tur", "tür",
    "nda", "nde", "da", "de", "ta", "te",
    "na", "ne", "ya", "ye",
    "yı", "yi", "yu", "yü",
    "sı", "si", "su", "sü",
)

# Turkish final-consonant softening reversal (e.g., kitap -> kitabı -> kitab -> kitap)
_SOFT_CONSONANT_ENDINGS: dict[str, str] = {
    "b": "p",
    "c": "ç",
    "d": "t",
    "ğ": "k",
}

TEMPORAL_QUERY_RE = re.compile(
    r"\b("
    r"bugün|bugun|dün|dun|şu\s*an|su\s*an|güncel|guncel|son\s+durum|en\s+yeni|en\s+son|"
    r"canlı|canli|anlık|anlik|fiyat\w*|kur\b|kuru\b|dolar|euro|sterlin|altın|altin|"
    r"bitcoin|btc|eth|kripto|hava\s+durumu|kaç\s+tl|kac\s+tl|maç|mac\s+skoru|puan\s+durumu|"
    r"haber\w*|2025|2026|2027|today|latest|current|live|breaking|price|release|stock|weather"
    r")\b",
    re.IGNORECASE,
)


def lower_tr(text: str) -> str:
    """Turkish-aware lowercase conversion (`İ -> i`, `I -> ı`) without combining-dot artifacts."""
    raw = unicodedata.normalize("NFC", str(text or ""))
    # Explicitly map Turkish uppercase dotted/dotless I before standard lower()
    raw = raw.replace("İ", "i").replace("I", "ı")
    out = raw.lower().replace("i\u0307", "i")
    return out


def fold_ascii(text: str) -> str:
    """Folds Turkish & Latin diacritics to ASCII (`çözüm -> cozum`, `İstanbul -> istanbul`)."""
    low = lower_tr(text).translate(_TR_ASCII_MAP)
    decomposed = unicodedata.normalize("NFKD", low)
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch))


def stem_turkish(token: str) -> str:
    """
    Conservative Turkish suffix stripper that preserves at least 4 root characters.
    Example: 'belgelerimizdeki' -> 'belge', 'sözleşmesinin' -> 'sözleşme'.
    """
    word = token
    if len(word) < 5 or any(ch.isdigit() for ch in word):
        return word

    for _ in range(3):
        stripped = False
        for suf in _TR_SUFFIXES:
            if word.endswith(suf) and len(word) - len(suf) >= 4:
                word = word[: -len(suf)]
                stripped = True
                break
        if not stripped:
            break
    return word


def tokenize_for_bm25(
    text: str,
    *,
    remove_stopwords: bool = True,
    include_ascii_aliases: bool = True,
    include_stems: bool = True,
) -> list[str]:
    """
    Produces high-recall BM25 tokens for Turkish + English text & code identifiers:
    - Keeps native Turkish tokens (`çözüm`, `güvenlik`)
    - Splits camelCase / snake_case identifiers (`getUserToken` -> `get`, `user`, `token`)
    - Optionally adds stem variants and ASCII-folded variants (`cozum`, `guvenlik`)
      so queries typed with or without Turkish diacritics match accurately.
    """
    if not text:
        return []

    # Split camelCase before lowercasing (`BedoRagEngine` -> `Bedo Rag Engine`)
    spaced = re.sub(r"([a-zçğıöşü])([A-ZÇĞİÖŞÜ])", r"\1 \2", str(text))
    spaced = spaced.replace("_", " ").replace("-", " ")
    low = lower_tr(spaced)

    raw_words = _WORD_RE.findall(low)
    tokens: list[str] = []

    for w in raw_words:
        w = w.strip(".")
        if len(w) < 2:
            continue
        if remove_stopwords and (w in STOPWORDS_TR_EN or fold_ascii(w) in STOPWORDS_TR_EN):
            continue

        tokens.append(w)

        if include_stems and len(w) >= 5:
            stem = stem_turkish(w)
            if stem != w and len(stem) >= 4 and stem not in STOPWORDS_TR_EN:
                tokens.append(stem)
                # Also add consonant-unsoftened root variant (`kitab` -> `kitap`, `ağac` -> `ağaç`)
                last_ch = stem[-1]
                if last_ch in _SOFT_CONSONANT_ENDINGS:
                    hard_root = stem[:-1] + _SOFT_CONSONANT_ENDINGS[last_ch]
                    tokens.append(hard_root)

        if include_ascii_aliases:
            folded = fold_ascii(w)
            if folded != w and len(folded) >= 2:
                tokens.append(folded)
            if include_stems and len(w) >= 5:
                stem_folded = fold_ascii(stem_turkish(w))
                if stem_folded not in {w, folded} and len(stem_folded) >= 4:
                    tokens.append(stem_folded)

    return tokens


def extract_key_phrases(query: str) -> list[str]:
    """Extracts quoted phrases, multi-word capitalized entities, and technical identifiers."""
    phrases: list[str] = []
    for quoted in re.findall(r'"([^"]{3,80})"|\'([^\']{3,80})\'', query or ""):
        val = (quoted[0] or quoted[1]).strip()
        if val:
            phrases.append(lower_tr(val))

    # Technical codes / IDs / versions (e.g. PRJ-204, v2.4.1, ISO-27001)
    for code in re.findall(r"\b[A-Za-zÇĞİÖŞÜçğıöşü]{2,10}[-_]\d{1,6}\b|\bv?\d+\.\d+(?:\.\d+)?\b", query or ""):
        phrases.append(lower_tr(code))

    return list(dict.fromkeys(phrases))


def has_temporal_or_live_intent(query: str) -> bool:
    """Detects whether the query asks for current/live/time-sensitive facts."""
    return bool(TEMPORAL_QUERY_RE.search(query or ""))
