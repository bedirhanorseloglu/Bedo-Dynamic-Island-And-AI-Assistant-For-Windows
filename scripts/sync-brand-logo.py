"""Single-source-of-truth logo synchronization script for Bedo.

Master input:
  build/icon.png         (full desktop / website / in-app logo, e.g. 512x512 RGBA)

Optional optical compact master:
  build/icon-compact.png (used for <=48px tray/taskbar frames when present and
                          not older than build/icon.png; if build/icon.png is
                          replaced with a newer image, compact frames are derived
                          automatically from build/icon.png)

Generated outputs:
  build/icon.ico          (12 DPI frames: 16..256px)
  electron/tray-icon.ico  (9 DPI frames: 16..64px)
  electron/tray-icon.png  (32px)
  electron/tray-icon@2x.png (64px)
  docs/icon.png           (byte-for-byte copy of build/icon.png)
  public/bedo-logo.png    (byte-for-byte copy of build/icon.png)
  + runs node scripts/brand-dev-electron.cjs (unless --skip-brand)
"""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
import time
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
MASTER_PNG = ROOT / "build" / "icon.png"
COMPACT_PNG = ROOT / "build" / "icon-compact.png"
BUILD_ICO = ROOT / "build" / "icon.ico"
ELECTRON_DIR = ROOT / "electron"
TRAY_ICO = ELECTRON_DIR / "tray-icon.ico"
TRAY_PNG_1X = ELECTRON_DIR / "tray-icon.png"
TRAY_PNG_2X = ELECTRON_DIR / "tray-icon@2x.png"
DOCS_PNG = ROOT / "docs" / "icon.png"
PUBLIC_PNG = ROOT / "public" / "bedo-logo.png"

TRAY_ICO_SIZES = [16, 20, 24, 28, 32, 36, 40, 48, 64]
APP_ICO_SIZES = [16, 20, 24, 28, 32, 36, 40, 48, 64, 96, 128, 256]


def save_ico_atomic(frames: list[Image.Image], sizes: list[int], dest: Path) -> None:
    tmp = dest.with_suffix(dest.suffix + ".tmp")
    frames[-1].save(
        tmp,
        format="ICO",
        sizes=[(s, s) for s in sizes],
        append_images=frames[:-1],
    )
    for attempt in range(4):
        try:
            os.replace(tmp, dest)
            return
        except OSError:
            if attempt == 3:
                raise
            time.sleep(0.25)


def copy_exact(src: Path, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and src.read_bytes() == dest.read_bytes():
        return
    tmp = dest.with_suffix(dest.suffix + ".tmp")
    shutil.copyfile(src, tmp)
    for attempt in range(4):
        try:
            os.replace(tmp, dest)
            return
        except OSError:
            if attempt == 3:
                raise
            time.sleep(0.25)


def trim_transparent_square(img: Image.Image, pad_ratio: float = 0.03) -> Image.Image:
    alpha = img.getchannel("A")
    bbox = alpha.getbbox()
    if not bbox:
        return img
    cropped = img.crop(bbox)
    side = max(cropped.size)
    padded = int(round(side / (1.0 - 2.0 * pad_ratio)))
    canvas = Image.new("RGBA", (padded, padded), (0, 0, 0, 0))
    canvas.alpha_composite(
        cropped,
        ((padded - cropped.width) // 2, (padded - cropped.height) // 2),
    )
    return canvas


def load_compact_master(full_master: Image.Image) -> tuple[Image.Image, str]:
    if COMPACT_PNG.exists():
        compact_mtime = COMPACT_PNG.stat().st_mtime
        master_mtime = MASTER_PNG.stat().st_mtime
        if compact_mtime + 1e-3 >= master_mtime:
            return Image.open(COMPACT_PNG).convert("RGBA"), "build/icon-compact.png"
    return trim_transparent_square(full_master), "derived from build/icon.png"


def downsample_clean(img: Image.Image, size: int) -> Image.Image:
    if img.size == (size, size):
        return img.copy()
    # Area averaging (BOX) avoids ringing/aliasing halos on small tray & taskbar icons.
    if size <= 48 and img.width >= size * 4:
        return img.resize((size, size), Image.Resampling.BOX)
    return img.resize((size, size), Image.Resampling.LANCZOS)


def main() -> int:
    if not MASTER_PNG.exists():
        print(f"[sync-brand-logo] Missing master logo: {MASTER_PNG}", file=sys.stderr)
        return 1

    full_master = Image.open(MASTER_PNG).convert("RGBA")
    compact_master, compact_source = load_compact_master(full_master)
    print(f"[sync-brand-logo] Master: build/icon.png ({full_master.size[0]}x{full_master.size[1]})")
    print(f"[sync-brand-logo] Compact (<=48px): {compact_source}")

    # 1. Byte-for-byte public & docs copies
    copy_exact(MASTER_PNG, DOCS_PNG)
    copy_exact(MASTER_PNG, PUBLIC_PNG)
    print("[sync-brand-logo] Synced docs/icon.png and public/bedo-logo.png")

    # 2. Multi-DPI tray-icon.ico + PNG fallbacks
    tray_frames = [downsample_clean(compact_master, s) for s in TRAY_ICO_SIZES]
    save_ico_atomic(tray_frames, TRAY_ICO_SIZES, TRAY_ICO)
    downsample_clean(compact_master, 32).save(TRAY_PNG_1X, format="PNG", optimize=True)
    downsample_clean(compact_master, 64).save(TRAY_PNG_2X, format="PNG", optimize=True)
    print(f"[sync-brand-logo] Synced electron/tray-icon.ico ({len(TRAY_ICO_SIZES)} sizes) & tray PNGs")

    # 3. Multi-DPI build/icon.ico (compact optical face <=48px, full master >=64px)
    app_frames = [
        downsample_clean(compact_master, s) if s <= 48 else downsample_clean(full_master, s)
        for s in APP_ICO_SIZES
    ]
    save_ico_atomic(app_frames, APP_ICO_SIZES, BUILD_ICO)
    print(f"[sync-brand-logo] Synced build/icon.ico ({len(APP_ICO_SIZES)} sizes)")

    # 4. Re-stamp dev Bedo.exe & Windows shortcuts if available
    if "--skip-brand" not in sys.argv:
        brand_script = ROOT / "scripts" / "brand-dev-electron.cjs"
        if brand_script.exists():
            subprocess.run(["node", str(brand_script)], cwd=str(ROOT), check=False)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
