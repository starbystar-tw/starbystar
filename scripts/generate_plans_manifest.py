#!/usr/bin/env python3
"""
Scan assets/plans/ for supported image files and write a naturally-sorted manifest.json.

Uses only the Python standard library.
Usage:
    python3 scripts/generate_plans_manifest.py
"""

import json
import re
from pathlib import Path

SUPPORTED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}


def natural_sort_key(filename: str) -> list:
    parts = re.split(r"(\d+)", filename.lower())
    return [int(p) if p.isdigit() else p for p in parts]


def main() -> None:
    repo_root = Path(__file__).resolve().parent.parent
    plans_dir = repo_root / "assets" / "plans"
    plans_dir.mkdir(parents=True, exist_ok=True)

    images = sorted(
        (
            p.name
            for p in plans_dir.iterdir()
            if p.is_file() and p.suffix.lower() in SUPPORTED_EXTENSIONS
        ),
        key=natural_sort_key,
    )

    manifest_path = plans_dir / "manifest.json"
    manifest_path.write_text(
        json.dumps(images, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Wrote {manifest_path}: {len(images)} image(s) -> {images}")


if __name__ == "__main__":
    main()
