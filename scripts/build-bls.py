"""Converts the BLS 4.0 workbook to public/bls.json, keeping only the values the app uses.

Usage: python3 scripts/build-bls.py BLS_4_0_Daten_2025_DE.xlsx
Source: Max Rubner-Institut (2025), DOI 10.25826/Data20251217-134202-0, CC BY 4.0. Needs openpyxl.
"""
import json
import sys
from collections import Counter

import openpyxl

COLUMNS = {
    "ENERCC": "[kcal/100g]", "FAT": "[g/100g]", "CHO": "[g/100g]",
    "SUGAR": "[g/100g]", "PROT625": "[g/100g]", "NACL": "[g/100g]",
    # Last, because an open page of an older version reads the columns before it by position.
    "FASAT": "[g/100g]",
}
special = Counter()


def number(value, key):
    """Numbers stay, traces become 0 (present, but below what can be measured), missing stays None."""
    if isinstance(value, (int, float)):
        return round(value, 0 if key == "ENERCC" else 2)
    text = str(value or "").strip()
    special[f"{key} {text!r}"] += 1
    if text == "TR" or text.startswith("<"):
        return 0
    if text in ("", "-"):
        return None
    return round(float(text.replace(",", ".")), 0 if key == "ENERCC" else 2)


sheet = openpyxl.load_workbook(sys.argv[1], read_only=True).worksheets[0]
rows = sheet.iter_rows(values_only=True)
header = [str(cell or "") for cell in next(rows)]
index = {}
for key, unit in COLUMNS.items():
    matches = [i for i, title in enumerate(header) if title.startswith(key + " ") and title.endswith(unit)]
    assert len(matches) == 1, (key, matches)
    index[key] = matches[0]

foods = []
for row in rows:
    if not row[0]:
        continue
    values = [number(row[index[key]], key) for key in COLUMNS]
    foods.append([row[0], row[1].strip()] + [int(v) if v is not None and v == int(v) else v for v in values])

assert len({food[0] for food in foods}) == len(foods), "duplicate codes"
with open("public/bls.json", "w", encoding="utf-8") as file:
    json.dump(foods, file, ensure_ascii=False, separators=(",", ":"))
print(len(foods), "foods;", dict(special))
