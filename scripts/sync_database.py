#!/usr/bin/env python3
"""
Convert database.xlsx into normalized UTF-8 JSON files under data/.

Uses only the Python standard library (zipfile + xml.etree.ElementTree).
Usage:
    python3 scripts/sync_database.py /path/to/database.xlsx
"""

import json
import sys
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
PALACE_ALIASES = {"僕役宮": "交友宮"}


def col_to_index(cell_ref: str) -> int:
    letters = "".join(ch for ch in cell_ref if ch.isalpha())
    idx = 0
    for ch in letters:
        idx = idx * 26 + (ord(ch.upper()) - ord("A") + 1)
    return idx - 1


def normalize_palace(name: str) -> str:
    cleaned = name.strip()
    return PALACE_ALIASES.get(cleaned, cleaned)


def read_xlsx_sheets(xlsx_path: Path) -> dict[str, list[list[str]]]:
    sheets: dict[str, list[list[str]]] = {}
    with zipfile.ZipFile(xlsx_path) as z:
        shared_strings: list[str] = []
        if "xl/sharedStrings.xml" in z.namelist():
            root = ET.fromstring(z.read("xl/sharedStrings.xml"))
            for si in root.findall("m:si", NS):
                shared_strings.append(
                    "".join(t.text or "" for t in si.findall(".//m:t", NS))
                )

        wb = ET.fromstring(z.read("xl/workbook.xml"))
        rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
        rel_map = {el.attrib["Id"]: el.attrib["Target"] for el in rels}

        for sh in wb.findall(".//m:sheet", NS):
            name = sh.attrib["name"]
            rid = sh.attrib[
                "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
            ]
            target = rel_map[rid].lstrip("/")
            if not target.startswith("xl/"):
                target = "xl/" + target

            sroot = ET.fromstring(z.read(target))
            rows: list[list[str]] = []
            for row_el in sroot.findall(".//m:sheetData/m:row", NS):
                row_map: dict[int, str] = {}
                max_col = -1
                for cell_el in row_el.findall("m:c", NS):
                    ci = col_to_index(cell_el.attrib["r"])
                    if ci > max_col:
                        max_col = ci
                    ctype = cell_el.attrib.get("t")
                    v_el = cell_el.find("m:v", NS)
                    if v_el is None:
                        is_el = cell_el.find("m:is", NS)
                        val = (
                            "".join(x.text or "" for x in is_el.findall(".//m:t", NS))
                            if is_el is not None
                            else ""
                        )
                    elif ctype == "s":
                        val = shared_strings[int(v_el.text)]
                    else:
                        val = v_el.text or ""
                    row_map[ci] = val
                rows.append([row_map.get(i, "") for i in range(max_col + 1)])
            sheets[name] = rows
    return sheets


def build_natal_palace(rows: list[list[str]]) -> dict[str, dict[str, str]]:
    out: dict[str, dict[str, str]] = {}
    for row in rows[1:]:
        if len(row) < 3 or not row[0].strip():
            continue
        combo = row[0].strip()
        palace = normalize_palace(row[1])
        copy = row[2].strip()
        out.setdefault(combo, {})[palace] = copy
    return out


def build_wei_2027(rows: list[list[str]]) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for row in rows[1:]:
        if len(row) < 6 or not row[0].strip():
            continue
        key = row[0].strip()
        out[key] = {
            "title": row[1].strip(),
            "fortune": row[2].strip(),
            "crystal": {
                "name": row[3].strip(),
                "tag": row[4].strip(),
                "desc": row[5].strip(),
            },
        }
    return out


def build_sihua_2027(rows: list[list[str]]) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for row in rows[1:]:
        if len(row) < 5 or not row[0].strip():
            continue
        key = row[0].strip()
        badge = row[1].strip()
        color = row[2].strip()
        palace = normalize_palace(row[3])
        copy = row[4].strip()
        if key not in out:
            out[key] = {"badge": badge, "color": color, "palaces": {}}
        out[key]["palaces"][palace] = copy
    return out


def write_json(path: Path, data: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def main() -> None:
    if len(sys.argv) < 2:
        print("Usage: python3 scripts/sync_database.py /path/to/database.xlsx", file=sys.stderr)
        sys.exit(1)

    xlsx_path = Path(sys.argv[1]).expanduser().resolve()
    if not xlsx_path.exists():
        print(f"File not found: {xlsx_path}", file=sys.stderr)
        sys.exit(1)

    repo_root = Path(__file__).resolve().parent.parent
    data_dir = repo_root / "data"

    sheets = read_xlsx_sheets(xlsx_path)

    natal = build_natal_palace(sheets["NATAL_PALACE_456"])
    wei = build_wei_2027(sheets["WEI_2027_DATA"])
    sihua = build_sihua_2027(sheets["SIHUA_2027_DATA"])

    write_json(data_dir / "natal-palace-456.json", natal)
    write_json(data_dir / "wei-2027.json", wei)
    write_json(data_dir / "sihua-2027.json", sihua)

    natal_total = sum(len(v) for v in natal.values())
    sihua_total = sum(len(v["palaces"]) for v in sihua.values())
    print(f"Wrote data/natal-palace-456.json: {len(natal)} combos, {natal_total} entries")
    print(f"Wrote data/wei-2027.json: {len(wei)} entries")
    print(f"Wrote data/sihua-2027.json: {len(sihua)} keys, {sihua_total} entries")

    # Sanity check: ensure no legacy palace name remains
    for fname in ("natal-palace-456.json", "sihua-2027.json"):
        txt = (data_dir / fname).read_text(encoding="utf-8")
        assert '"僕役宮"' not in txt, f"Unnormalized 僕役宮 key found in {fname}"


if __name__ == "__main__":
    main()
