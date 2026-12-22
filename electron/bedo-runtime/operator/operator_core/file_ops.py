"""Local-first file & folder discovery, path resolution, and file operations for Bedo Operator.

Prioritizes local computer directories and fixed local drives BEFORE OneDrive folders
unless the user explicitly specifies an OneDrive path.
"""

from __future__ import annotations

from collections import deque
import ctypes
from ctypes import wintypes
import inspect
import os
from pathlib import Path
import shutil
import string
import sys
import time
import uuid

from operator_core.models import ExecutionResult, LocateStrategy, StepAction

_SKIP_DIR_NAMES = frozenset({
    "windows",
    "$recycle.bin",
    "$winreagent",
    "system volume information",
    "program files",
    "program files (x86)",
    "programdata",
    "appdata",
    "perflogs",
    "recovery",
    "msocache",
    "intel",
    "nvidia",
    "amd",
    "node_modules",
    ".git",
    ".hg",
    ".svn",
    "__pycache__",
    "venv",
    ".venv",
    "env",
    "dist",
    "build",
    "target",
    ".next",
    ".nuxt",
    ".cache",
})

_DRIVE_FIXED = 3


def fold_tr_key(text: str) -> str:
    return (
        str(text or "")
        .replace("İ", "i")
        .replace("I", "i")
        .replace("ı", "i")
        .replace("\u0307", "")
        .lower()
        .strip()
    )


def is_onedrive_path(path_value: str | Path) -> bool:
    raw = str(path_value or "").strip()
    if not raw:
        return False
    norm = raw.replace("/", "\\").lower()
    for env_key in ("OneDrive", "OneDriveConsumer", "OneDriveCommercial"):
        env_val = (os.environ.get(env_key) or "").strip().replace("/", "\\").rstrip("\\").lower()
        if env_val and (norm == env_val or norm.startswith(env_val + "\\")):
            return True
    parts = [p.strip() for p in norm.split("\\") if p.strip()]
    return any(p == "onedrive" or p.startswith("onedrive -") or p.startswith("onedrive_") for p in parts)


def _query_win32_known_folder(rfid_guid: str) -> str:
    """Resolve a Windows KnownFolder GUID via SHGetKnownFolderPath."""
    if sys.platform != "win32":
        return ""
    try:
        class _GUID(ctypes.Structure):
            _fields_ = [
                ("Data1", wintypes.DWORD),
                ("Data2", wintypes.WORD),
                ("Data3", wintypes.WORD),
                ("Data4", ctypes.c_ubyte * 8),
            ]

        guid = _GUID()
        ctypes.memmove(ctypes.byref(guid), uuid.UUID(rfid_guid).bytes_le, 16)
        shell32 = ctypes.windll.shell32
        ole32 = ctypes.windll.ole32
        out_ptr = ctypes.c_wchar_p()
        hr = shell32.SHGetKnownFolderPath(ctypes.byref(guid), 0, 0, ctypes.byref(out_ptr))
        if hr == 0 and out_ptr.value:
            try:
                resolved = str(out_ptr.value).strip()
                if resolved and os.path.isdir(resolved):
                    return resolved
            finally:
                ole32.CoTaskMemFree(out_ptr)
    except Exception:
        pass
    return ""


def _pick_first_existing(candidates: list[str], fallback: str) -> str:
    for cand in candidates:
        if cand and os.path.isdir(cand):
            return cand
    return fallback


def get_local_user_folders() -> dict[str, str]:
    """Return strictly local (non-OneDrive) user profile directories."""
    home = os.path.expanduser("~")
    desktop = _pick_first_existing(
        [os.path.join(home, "Desktop"), os.path.join(home, "Masaüstü")],
        os.path.join(home, "Desktop"),
    )
    documents = _pick_first_existing(
        [os.path.join(home, "Documents"), os.path.join(home, "Belgeler")],
        os.path.join(home, "Documents"),
    )
    downloads = _pick_first_existing(
        [os.path.join(home, "Downloads"), os.path.join(home, "İndirilenler")],
        os.path.join(home, "Downloads"),
    )
    pictures = _pick_first_existing(
        [os.path.join(home, "Pictures"), os.path.join(home, "Resimler")],
        os.path.join(home, "Pictures"),
    )
    videos = _pick_first_existing(
        [os.path.join(home, "Videos"), os.path.join(home, "Videolar")],
        os.path.join(home, "Videos"),
    )
    music = _pick_first_existing(
        [os.path.join(home, "Music"), os.path.join(home, "Müzik")],
        os.path.join(home, "Music"),
    )
    return {
        "home": home,
        "desktop": desktop,
        "documents": documents,
        "downloads": downloads,
        "pictures": pictures,
        "videos": videos,
        "music": music,
    }


def get_onedrive_user_folders() -> dict[str, str]:
    """Return OneDrive-backed folders if present on this machine (used only as fallback)."""
    home = os.path.expanduser("~")
    onedrive = (
        os.environ.get("OneDrive")
        or os.environ.get("OneDriveConsumer")
        or os.environ.get("OneDriveCommercial")
        or os.path.join(home, "OneDrive")
    ).strip()
    out: dict[str, str] = {}
    if onedrive and os.path.isdir(onedrive):
        out["root"] = onedrive
    for key, guid, names in (
        ("desktop", "B4BFCC3A-DB2C-424C-B029-7FE99A87C641", ("Masaüstü", "Desktop")),
        ("documents", "FDD39AD0-238F-46AF-ADB4-6C85480369C7", ("Belgeler", "Documents")),
        ("downloads", "374DE290-123F-4565-9164-39C4925E467B", ("İndirilenler", "Downloads")),
        ("pictures", "33E28130-4E1E-4676-835A-98395C3BC3BB", ("Resimler", "Pictures")),
    ):
        win_known = _query_win32_known_folder(guid)
        if win_known and is_onedrive_path(win_known):
            out[key] = win_known
            continue
        for name in names:
            cand = os.path.join(onedrive, name)
            if os.path.isdir(cand):
                out[key] = cand
                break
    return out


_KNOWN_FOLDERS_CACHE: dict[str, str] | None = None


def get_known_user_folders() -> dict[str, str]:
    """Resolve user Desktop, Documents, and Downloads with local-first preference.

    Local directories under %USERPROFILE% take precedence when they exist on disk;
    OneDrive paths are used only when the corresponding local folder does not exist
    (and are exposed separately as `onedrive_*` when present).
    """
    global _KNOWN_FOLDERS_CACHE
    if _KNOWN_FOLDERS_CACHE is not None:
        return dict(_KNOWN_FOLDERS_CACHE)

    local = get_local_user_folders()
    od = get_onedrive_user_folders()

    def _prefer_local(key: str, guid: str) -> str:
        loc_dir = local[key]
        if os.path.isdir(loc_dir) and not is_onedrive_path(loc_dir):
            return loc_dir
        win_dir = _query_win32_known_folder(guid)
        if win_dir and not is_onedrive_path(win_dir):
            return win_dir
        if key in od and os.path.isdir(od[key]):
            return od[key]
        if win_dir:
            return win_dir
        return loc_dir

    result: dict[str, str] = {
        "home": local["home"],
        "desktop": _prefer_local("desktop", "B4BFCC3A-DB2C-424C-B029-7FE99A87C641"),
        "documents": _prefer_local("documents", "FDD39AD0-238F-46AF-ADB4-6C85480369C7"),
        "downloads": _prefer_local("downloads", "374DE290-123F-4565-9164-39C4925E467B"),
    }
    for od_key in ("desktop", "documents"):
        od_val = od.get(od_key)
        if od_val and os.path.normcase(od_val) != os.path.normcase(result[od_key]):
            result[f"onedrive_{od_key}"] = od_val

    _KNOWN_FOLDERS_CACHE = result
    return dict(_KNOWN_FOLDERS_CACHE)


def list_local_fixed_drives() -> list[str]:
    """Return fixed local drive roots on Windows (e.g. ['C:\\', 'D:\\']), C: first then D:..Z:."""
    if sys.platform != "win32":
        return ["/"]
    drives: list[str] = []
    try:
        kernel32 = ctypes.windll.kernel32
        bitmask = int(kernel32.GetLogicalDrives() or 0)
        for idx, letter in enumerate(string.ascii_uppercase):
            if not (bitmask & (1 << idx)):
                continue
            root = f"{letter}:\\"
            dtype = int(kernel32.GetDriveTypeW(ctypes.c_wchar_p(root)) or 0)
            if dtype == _DRIVE_FIXED and os.path.isdir(root):
                drives.append(root)
    except Exception:
        if os.path.isdir("C:\\"):
            drives.append("C:\\")
    return drives


def get_local_first_search_roots(search_root: str = "") -> tuple[list[Path], list[Path]]:
    """Return (local_roots, onedrive_fallback_roots) deduplicated in priority order."""
    if search_root:
        sr = Path(os.path.expandvars(os.path.expanduser(search_root.strip().strip("\"'"))))
        if sr.exists():
            if is_onedrive_path(sr):
                return [], [sr]
            return [sr], []

    local_map = get_local_user_folders()
    home = Path(local_map["home"])

    local_candidates: list[Path] = [
        Path(local_map["desktop"]),
        home / "Masaüstü",
        home / "Desktop",
        Path(local_map["downloads"]),
        home / "İndirilenler",
        home / "Downloads",
        Path(local_map["documents"]),
        home / "Belgeler",
        home / "Documents",
        Path(local_map["pictures"]),
        Path(local_map["videos"]),
        Path(local_map["music"]),
        home,
    ]

    # Include non-system top-level workspaces on fixed local drives (D:\, E:\, C:\Projects, etc.)
    for drv in list_local_fixed_drives():
        drv_path = Path(drv)
        if drv.upper().startswith("C:"):
            try:
                with os.scandir(drv_path) as it:
                    for entry in it:
                        if not entry.is_dir(follow_symlinks=False):
                            continue
                        low = entry.name.lower()
                        if low in _SKIP_DIR_NAMES or low == "users" or entry.name.startswith("."):
                            continue
                        local_candidates.append(Path(entry.path))
            except OSError:
                pass
        else:
            local_candidates.append(drv_path)

    seen: set[str] = set()
    local_roots: list[Path] = []
    for cand in local_candidates:
        try:
            if not cand.exists() or is_onedrive_path(cand):
                continue
            norm_key = os.path.normcase(os.path.abspath(str(cand)))
            if norm_key not in seen:
                seen.add(norm_key)
                local_roots.append(cand)
        except OSError:
            continue

    od_map = get_onedrive_user_folders()
    od_candidates: list[Path] = [
        Path(p)
        for p in (
            od_map.get("desktop", ""),
            od_map.get("documents", ""),
            od_map.get("downloads", ""),
            od_map.get("pictures", ""),
            od_map.get("root", ""),
        )
        if p
    ]
    od_roots: list[Path] = []
    for cand in od_candidates:
        try:
            if not cand.exists():
                continue
            norm_key = os.path.normcase(os.path.abspath(str(cand)))
            if norm_key not in seen:
                seen.add(norm_key)
                od_roots.append(cand)
        except OSError:
            continue

    return local_roots, od_roots


def _bfs_search_roots(
    roots: list[Path],
    needle: str,
    deadline: float,
    skip_onedrive: bool,
    max_results: int,
    stop_on_first_exact: bool = False,
) -> tuple[list[Path], list[Path]]:
    exact_matches: list[Path] = []
    partial_matches: list[Path] = []
    queue: deque[tuple[Path, int]] = deque((r, 0) for r in roots if r.exists())
    visited: set[str] = set()
    max_depth = 5

    while queue and time.monotonic() <= deadline:
        current, depth = queue.popleft()
        cur_key = os.path.normcase(os.path.abspath(str(current)))
        if cur_key in visited:
            continue
        if skip_onedrive and is_onedrive_path(current):
            continue
        visited.add(cur_key)

        try:
            with os.scandir(current) as it:
                entries = list(it)
        except OSError:
            continue

        subdirs: list[tuple[Path, int]] = []
        for entry in entries:
            name = entry.name
            low_name = name.lower()
            if name.startswith(".") or low_name in _SKIP_DIR_NAMES:
                continue
            full_p = Path(entry.path)
            if skip_onedrive and is_onedrive_path(full_p):
                continue

            folded = fold_tr_key(name)
            stem_folded = fold_tr_key(Path(name).stem)
            if folded == needle or stem_folded == needle:
                exact_matches.append(full_p)
                if stop_on_first_exact:
                    return exact_matches, partial_matches
            elif needle in folded:
                partial_matches.append(full_p)

            if depth < max_depth:
                try:
                    if entry.is_dir(follow_symlinks=False):
                        subdirs.append((full_p, depth + 1))
                except OSError:
                    continue

        if len(exact_matches) >= max_results:
            break
        if len(exact_matches) + len(partial_matches) >= max_results * 3:
            break
        queue.extend(subdirs)

    return exact_matches, partial_matches


def search_files_local_first(
    query: str,
    search_root: str = "",
    max_results: int = 8,
    timeout_sec: float = 4.0,
    stop_on_first_exact: bool = False,
) -> list[Path]:
    """Search local computer folders & local drives FIRST, falling back to OneDrive only if needed."""
    cleaned = str(query or "").strip().strip("\"'")
    if not cleaned:
        return []

    # Direct existing path shortcut
    direct = Path(os.path.expandvars(os.path.expanduser(cleaned)))
    if direct.exists():
        return [direct]

    needle = fold_tr_key(Path(cleaned).name if ("\\" in cleaned or "/" in cleaned) else cleaned)
    if not needle:
        return []

    explicit_onedrive = "onedrive" in cleaned.lower() or "onedrive" in search_root.lower()
    local_roots, od_roots = get_local_first_search_roots(search_root=search_root)

    total_budget = max(0.3, float(timeout_sec))
    now = time.monotonic()

    if explicit_onedrive:
        ex_od, pt_od = _bfs_search_roots(
            od_roots + local_roots,
            needle=needle,
            deadline=now + total_budget,
            skip_onedrive=False,
            max_results=max_results,
            stop_on_first_exact=stop_on_first_exact,
        )
        return _dedupe_paths(ex_od + pt_od, max_results)

    # Phase 1: Strictly local computer directories & fixed drives (75% of time budget)
    local_deadline = now + (total_budget * 0.78 if od_roots else total_budget)
    local_exact, local_partial = _bfs_search_roots(
        local_roots,
        needle=needle,
        deadline=local_deadline,
        skip_onedrive=True,
        max_results=max_results,
        stop_on_first_exact=stop_on_first_exact,
    )

    if local_exact and (stop_on_first_exact or len(local_exact) >= max_results):
        return _dedupe_paths(local_exact + local_partial, max_results)

    # Phase 2: OneDrive fallback ONLY if remaining slots/time and local search didn't saturate
    od_exact: list[Path] = []
    od_partial: list[Path] = []
    if od_roots and not local_exact:
        od_deadline = max(time.monotonic() + 0.35, now + total_budget)
        od_exact, od_partial = _bfs_search_roots(
            od_roots,
            needle=needle,
            deadline=od_deadline,
            skip_onedrive=False,
            max_results=max_results,
            stop_on_first_exact=stop_on_first_exact,
        )

    # Ranking: Local Exact -> Local Partial -> OneDrive Exact -> OneDrive Partial
    ordered = local_exact + local_partial + od_exact + od_partial
    return _dedupe_paths(ordered, max_results)


def _dedupe_paths(paths: list[Path], limit: int) -> list[Path]:
    out: list[Path] = []
    seen: set[str] = set()
    for p in paths:
        key = os.path.normcase(os.path.abspath(str(p)))
        if key not in seen:
            seen.add(key)
            out.append(p)
            if len(out) >= limit:
                break
    return out


def resolve_operator_file_path(
    raw_path: str,
    base_dir: str | None = None,
    must_exist: bool = False,
) -> str:
    """Expand ~, %ENV%, and resolve Desktop/Documents/Downloads paths locally first, OneDrive second."""
    cleaned = str(raw_path or "").strip().strip("\"'")
    if not cleaned:
        return ""

    expanded = os.path.expanduser(os.path.expandvars(cleaned))
    norm = expanded.replace("/", os.sep).replace("\\", os.sep)

    # If the user/planner gave an explicit existing path, keep it directly (unless OneDrive was guessed & local twin exists!)
    if os.path.isabs(norm) and os.path.exists(norm):
        if is_onedrive_path(norm) and "onedrive" not in cleaned.lower():
            local_twin = _try_map_onedrive_to_local_existing(norm)
            if local_twin:
                return local_twin
        return os.path.abspath(norm)

    local_folders = get_local_user_folders()
    od_folders = get_onedrive_user_folders()
    known = get_known_user_folders()
    home = os.path.expanduser("~").replace("/", os.sep).replace("\\", os.sep).rstrip(os.sep)

    alias_specs: list[tuple[str, str, str]] = [
        ("Desktop", local_folders["desktop"], od_folders.get("desktop", known["desktop"])),
        ("Masaüstü", local_folders["desktop"], od_folders.get("desktop", known["desktop"])),
        ("Masaustu", local_folders["desktop"], od_folders.get("desktop", known["desktop"])),
        ("Documents", local_folders["documents"], od_folders.get("documents", known["documents"])),
        ("Belgeler", local_folders["documents"], od_folders.get("documents", known["documents"])),
        ("Downloads", local_folders["downloads"], od_folders.get("downloads", known["downloads"])),
        ("İndirilenler", local_folders["downloads"], od_folders.get("downloads", known["downloads"])),
        ("Indirilenler", local_folders["downloads"], od_folders.get("downloads", known["downloads"])),
        ("Pictures", local_folders["pictures"], od_folders.get("pictures", local_folders["pictures"])),
        ("Resimler", local_folders["pictures"], od_folders.get("pictures", local_folders["pictures"])),
    ]

    low_norm = norm.lower()
    for label, local_dir, od_dir in alias_specs:
        home_cand = f"{home}{os.sep}{label}"
        rel_prefix = (label + os.sep).lower()
        home_prefix = (home_cand + os.sep).lower()

        is_exact_folder = low_norm == label.lower() or low_norm == home_cand.lower()
        suffix = ""
        if low_norm.startswith(rel_prefix):
            suffix = norm[len(label) + 1 :]
        elif low_norm.startswith(home_prefix):
            suffix = norm[len(home_cand) + 1 :]
        elif not is_exact_folder:
            continue

        local_target = os.path.join(local_dir, suffix) if suffix else local_dir
        od_target = os.path.join(od_dir, suffix) if (od_dir and suffix) else (od_dir or local_dir)

        # 1. Existing local target ALWAYS wins over OneDrive
        if os.path.exists(local_target):
            return os.path.abspath(local_target)
        # 2. If must_exist or reading/modifying an existing file that only lives in OneDrive, allow fallback
        if od_target and os.path.exists(od_target) and (must_exist or suffix):
            if must_exist or os.path.exists(od_target):
                # For new file creation (neither exists), prefer local directory if local parent exists!
                return os.path.abspath(od_target)
        # 3. For new files/folders: prefer local parent directory if it exists on disk
        if os.path.isdir(local_dir):
            return os.path.abspath(local_target)
        if od_dir and os.path.isdir(od_dir):
            return os.path.abspath(od_target)
        return os.path.abspath(local_target)

    if not os.path.isabs(norm):
        if base_dir:
            cand = os.path.abspath(os.path.join(base_dir, norm))
            if os.path.exists(cand) or not must_exist:
                return cand
        if must_exist:
            found = search_files_local_first(norm, max_results=1, timeout_sec=2.0, stop_on_first_exact=True)
            if found:
                return str(found[0].resolve())
        if base_dir:
            return os.path.abspath(os.path.join(base_dir, norm))

    return os.path.abspath(norm)


def _try_map_onedrive_to_local_existing(onedrive_path: str) -> str:
    """If an OneDrive path was passed without user asking for OneDrive, prefer an existing local twin."""
    od = get_onedrive_user_folders()
    local = get_local_user_folders()
    abs_p = os.path.abspath(onedrive_path)
    norm_p = os.path.normcase(abs_p)
    for key in ("desktop", "documents", "downloads", "pictures"):
        od_base = od.get(key)
        loc_base = local.get(key)
        if not od_base or not loc_base:
            continue
        od_norm = os.path.normcase(os.path.abspath(od_base))
        if norm_p == od_norm and os.path.isdir(loc_base):
            return os.path.abspath(loc_base)
        if norm_p.startswith(od_norm + os.sep):
            rel = abs_p[len(os.path.abspath(od_base)) + 1 :]
            cand = os.path.join(loc_base, rel)
            if os.path.exists(cand):
                return os.path.abspath(cand)
    return ""


def run_file_action(act: str, action: StepAction) -> ExecutionResult:
    """Execute a filesystem StepAction with local-first resolution and search."""
    act_low = str(act or "").strip().lower()

    if act_low in ("find_file", "search_files"):
        query = str(action.path or action.target_query or action.text or "").strip()
        if not query:
            return ExecutionResult(ok=False, message="Missing file or folder search query.")
        search_root = str(action.detail or "").strip() if os.path.isdir(str(action.detail or "").strip()) else ""
        matches = search_files_local_first(query, search_root=search_root, max_results=10, timeout_sec=4.0)
        if not matches:
            return ExecutionResult(ok=False, message=f"No local or fallback files matched '{query}'.")
        formatted = []
        for m in matches:
            tag = "[ONEDRIVE]" if is_onedrive_path(m) else "[LOCAL]"
            kind = "[DIR]" if m.is_dir() else "[FILE]"
            formatted.append(f"{tag}{kind} {m}")
        return ExecutionResult(
            ok=True,
            message=f"Found {len(matches)} match(es) for '{query}': " + " | ".join(formatted),
            strategy=LocateStrategy.DIRECT.value,
        )

    if act_low == "open_file":
        raw_q = str(action.path or action.target_query or action.text or "").strip()
        if not raw_q:
            return ExecutionResult(ok=False, message="Missing file or folder path to open.")
        resolved = resolve_operator_file_path(raw_q, must_exist=True)
        target_path = resolved if (resolved and os.path.exists(resolved)) else ""
        if not target_path:
            matches = search_files_local_first(raw_q, max_results=1, timeout_sec=3.5, stop_on_first_exact=True)
            if matches:
                target_path = str(matches[0])
        if not target_path or not os.path.exists(target_path):
            return ExecutionResult(ok=False, message=f"File or folder not found: {raw_q}")
        try:
            if sys.platform == "win32" and hasattr(os, "startfile"):
                os.startfile(target_path)  # type: ignore[attr-defined]
            return ExecutionResult(
                ok=True,
                message=f"Opened '{target_path}'.",
                strategy=LocateStrategy.DIRECT.value,
            )
        except Exception as exc:
            return ExecutionResult(ok=False, message=f"Could not open '{target_path}': {exc}")

    must_exist = act_low in ("list_dir", "read_file", "delete_file", "move_file", "rename_file", "copy_file")
    raw_input_path = action.path or ("Desktop" if act_low == "list_dir" else "")
    path = resolve_operator_file_path(raw_input_path, must_exist=must_exist)
    if not path:
        return ExecutionResult(ok=False, message="Missing file path.")

    try:
        if act_low == "list_dir":
            if not os.path.isdir(path):
                return ExecutionResult(ok=False, message=f"Directory not found: {path}")
            entries = sorted(os.listdir(path))[:60]
            formatted = [
                f"[DIR] {name}" if os.path.isdir(os.path.join(path, name)) else name
                for name in entries
            ]
            listing = ", ".join(formatted) if formatted else "(empty directory)"
            msg = f"Directory '{path}': {listing}"

            # If user asked for a logical folder (Desktop/Documents) and both local + OneDrive exist,
            # show local first and note OneDrive secondary contents if local is empty or sparse.
            raw_fold = fold_tr_key(raw_input_path)
            od_folders = get_onedrive_user_folders()
            alias_key = (
                "desktop"
                if raw_fold in ("desktop", "masaustu", "masaüstü", "")
                else ("documents" if raw_fold in ("documents", "belgeler") else "")
            )
            od_alt = od_folders.get(alias_key, "") if alias_key else ""
            if od_alt and os.path.isdir(od_alt) and os.path.normcase(od_alt) != os.path.normcase(path):
                try:
                    od_entries = sorted(os.listdir(od_alt))[:25]
                    if od_entries:
                        od_fmt = ", ".join(
                            f"[DIR] {n}" if os.path.isdir(os.path.join(od_alt, n)) else n
                            for n in od_entries
                        )
                        msg += f" | Secondary OneDrive '{od_alt}': {od_fmt}"
                except OSError:
                    pass
            return ExecutionResult(ok=True, message=msg, strategy=LocateStrategy.DIRECT.value)

        if act_low == "read_file":
            if not os.path.isfile(path):
                matches = search_files_local_first(os.path.basename(path), max_results=1, timeout_sec=2.5, stop_on_first_exact=True)
                if matches and matches[0].is_file():
                    path = str(matches[0])
                else:
                    return ExecutionResult(ok=False, message=f"File not found: {path}")
            content = ""
            for enc in ("utf-8", "utf-8-sig", "cp1254", "latin-1"):
                try:
                    with open(path, "r", encoding=enc) as fh:
                        content = fh.read(3500)
                    break
                except UnicodeDecodeError:
                    continue
            return ExecutionResult(ok=True, message=f"Read '{path}': {content}", strategy=LocateStrategy.DIRECT.value)

        if act_low == "create_folder":
            os.makedirs(path, exist_ok=True)
            return ExecutionResult(ok=True, message=f"Created folder: {path}", strategy=LocateStrategy.DIRECT.value)

        if act_low == "delete_file":
            if os.path.isdir(path):
                shutil.rmtree(path)
            elif os.path.exists(path):
                os.remove(path)
            else:
                return ExecutionResult(ok=False, message=f"Path not found: {path}")
            return ExecutionResult(ok=True, message=f"Deleted: {path}", strategy=LocateStrategy.DIRECT.value)

        if act_low == "copy_file":
            if not os.path.exists(path):
                return ExecutionResult(ok=False, message=f"Source path not found: {path}")
            raw_dest = str(action.detail or action.text or "").strip()
            if not raw_dest:
                return ExecutionResult(ok=False, message="Missing destination path for copy_file.")
            dest = resolve_operator_file_path(raw_dest, base_dir=os.path.dirname(path), must_exist=False)
            if os.path.isdir(dest):
                dest = os.path.join(dest, os.path.basename(path))
            os.makedirs(os.path.dirname(dest) or ".", exist_ok=True)
            if os.path.isdir(path):
                shutil.copytree(path, dest, dirs_exist_ok=True)
            else:
                shutil.copy2(path, dest)
            return ExecutionResult(ok=True, message=f"Copied '{path}' to '{dest}'.", strategy=LocateStrategy.DIRECT.value)

        if act_low == "append_file":
            os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
            needs_newline = False
            if os.path.isfile(path) and os.path.getsize(path) > 0 and not str(action.text).startswith("\n"):
                try:
                    with open(path, "rb") as chk:
                        chk.seek(-1, os.SEEK_END)
                        needs_newline = chk.read(1) not in (b"\n", b"\r")
                except Exception:
                    needs_newline = False
            with open(path, "a", encoding="utf-8") as fh:
                if needs_newline:
                    fh.write("\n")
                fh.write(action.text)
            return ExecutionResult(ok=True, message=f"Appended to file: {path}", strategy=LocateStrategy.DIRECT.value)

        if act_low in ("modify_file", "write_file", "overwrite_file"):
            os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
            with open(path, "w", encoding="utf-8") as fh:
                fh.write(action.text)
            return ExecutionResult(ok=True, message=f"Wrote file: {path}", strategy=LocateStrategy.DIRECT.value)

        if act_low in ("move_file", "rename_file"):
            if not os.path.exists(path):
                return ExecutionResult(ok=False, message=f"Source path not found: {path}")
            raw_dest = str(action.detail or action.text or "").strip()
            if not raw_dest:
                return ExecutionResult(ok=False, message="Missing destination path.")
            dest = resolve_operator_file_path(raw_dest, base_dir=os.path.dirname(path), must_exist=False)
            os.makedirs(os.path.dirname(dest) or ".", exist_ok=True)
            shutil.move(path, dest)
            return ExecutionResult(ok=True, message=f"Moved '{path}' to '{dest}'.", strategy=LocateStrategy.DIRECT.value)
    except Exception as exc:
        return ExecutionResult(ok=False, message=f"File operation failed: {exc}")

    return ExecutionResult(ok=False, message=f"Unhandled file action: {act}")
