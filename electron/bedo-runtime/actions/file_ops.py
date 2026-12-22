"""
Bilgisayar Geneli Dosya & Klasör Arama, Açma ve Oluşturma (Önce Lokal Bilgisayar, Sonra OneDrive Yedeği).
"""

from __future__ import annotations

import os
from pathlib import Path
import sys

from actions.open_app import _clean_target_name, _fold_key, _get_special_folders

_OP_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "operator"))
if _OP_DIR not in sys.path:
    sys.path.insert(0, _OP_DIR)

from operator_core.file_ops import search_files_local_first  # noqa: E402


def find_and_open(
    query: str,
    open_first: bool = True,
    search_root: str = "",
    max_results: int = 8,
    timeout_sec: float = 4.5,
) -> str:
    raw = str(query or "").strip()
    cleaned = _clean_target_name(raw)
    needle = _fold_key(cleaned)
    if not needle:
        return "Aranacak dosya veya klasör adı belirtilmedi."

    matches = search_files_local_first(
        cleaned,
        search_root=search_root,
        max_results=max_results,
        timeout_sec=timeout_sec,
        stop_on_first_exact=bool(open_first),
    )
    if not matches:
        return f"'{cleaned}' ile eşleşen dosya veya klasör bulunamadı."

    if open_first:
        target = matches[0]
        try:
            os.startfile(str(target))
            return f"Bulundu ve açıldı: {target}"
        except Exception as e:
            return f"Bulundu ({target}) ancak açılamadı: {e}"

    listed = "\n".join(f"- {m}" for m in matches)
    return f"Bulunan sonuçlar:\n{listed}"


def create_folder(name: str, location: str = "desktop") -> str:
    folder_name = _clean_target_name(name)
    if not folder_name:
        return "Oluşturulacak klasör adı belirtilmedi."

    folders = _get_special_folders()
    loc_key = _fold_key(location)
    base = folders.get(loc_key)
    if base is None:
        candidate = Path(os.path.expandvars(os.path.expanduser(str(location or ""))))
        base = candidate if candidate.exists() else folders["desktop"]

    target = base / folder_name
    try:
        target.mkdir(parents=True, exist_ok=True)
        return f"Klasör oluşturuldu: {target}"
    except Exception as e:
        return f"Klasör oluşturulamadı: {e}"
