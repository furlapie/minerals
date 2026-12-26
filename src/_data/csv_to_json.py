#!/usr/bin/env python3
"""Converts the specimen collection CSV export into specimens.json
and modelgallery.json (one entry per unique 3D shape).

Expected CSV headers (any order):
shelf, box, number, color, shiny, type, display_name, main, habit, matrix,
from_who, from_where, country, date_acquired, weight_g,
quantity, price, tier, description, wip, mohs

Usage:
python csv_to_json.py specimens.csv specimens.json
"""

import csv
import json
import os
import sys

from derive import build_gallery, compute_models

HERE = os.path.dirname(os.path.abspath(__file__))

# Color ids used in the spreadsheet -> hex. palette.json also feeds the website.
with open(os.path.join(HERE, "palette.json"), encoding="utf-8") as f:
    COLOR_PALETTE = {color["id"]: color["hex"] for color in json.load(f)}


def to_int(value, default=0):
    value = (value or "").strip()
    if value == "":
        return default
    try:
        return int(float(value))
    except ValueError:
        return default


def to_float(value, default=0):
    value = (value or "").strip()
    if value == "":
        return default
    cleaned = "".join(ch for ch in value if ch.isdigit() or ch in ".-")
    try:
        return float(cleaned) if "." in cleaned else int(cleaned)
    except ValueError:
        return default


def to_bool(value):
    return str(value).strip() in ("1", "true", "True", "Y", "y")


def parse_colors(value):
    hexes = []
    for part in (value or "").split()[:3]:
        try:
            color_id = int(part)
        except ValueError:
            print(f"WARNING: non-numeric color id '{part}' — skipped")
            continue
        hex_value = COLOR_PALETTE.get(color_id)
        if hex_value is None:
            print(f"WARNING: unknown color id '{color_id}' — skipped (add it to palette.json)")
            continue
        hexes.append(hex_value)
    return hexes


def build_origin(from_where, country):
    parts = [(from_where or "").strip(), (country or "").strip()]
    return ", ".join(part for part in parts if part)


def convert(csv_path, json_path):
    specimens = []

    with open(csv_path, newline="", encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            box = to_int(row.get("box"))
            number = to_int(row.get("number"))

            specimen = {
                "slug": f"{box}-{number}",
                "shelf": to_int(row.get("shelf")),
                "box": box,
                "number": number,
                "colors": parse_colors(row.get("color")),
                "shiny": to_bool(row.get("shiny")),
                "type": (row.get("type") or "").strip(),
                "name": (row.get("display_name") or row.get("name") or "").strip(),
                "main": (row.get("main") or "").strip(),
                "habit": (row.get("habit") or "").strip(),
                "mohs": (row.get("mohs") or "").strip(),
                "matrix": (row.get("matrix") or "").strip(),
                "from_who": (row.get("from_who") or "").strip(),
                "from_where": build_origin(row.get("from_where"), row.get("country")),
                "date_acquired": to_int(row.get("date_acquired")),
                "weight_g": to_float(row.get("weight_g")),
                "quantity": to_int(row.get("quantity"), default=1),
                "price": to_float(row.get("price")),
                "tier": to_int(row.get("tier")),
                "description": (row.get("description") or "").strip(),
                "wip": to_bool(row.get("wip")),
            }
            specimen["models"] = compute_models(specimen)
            specimens.append(specimen)

    specimens.sort(key=lambda m: (m["shelf"], m["box"], m["number"]))

    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(specimens, f, ensure_ascii=False, indent=2)

    gallery = build_gallery(specimens)
    gallery_path = os.path.join(os.path.dirname(os.path.abspath(json_path)), "modelgallery.json")
    with open(gallery_path, "w", encoding="utf-8") as f:
        json.dump(gallery, f, ensure_ascii=False, indent=2)
    print(f"{len(gallery)} unique 3D shapes -> {gallery_path}")

    return specimens


if __name__ == "__main__":
    csv_path = sys.argv[1] if len(sys.argv) > 1 else "specimens.csv"
    json_path = sys.argv[2] if len(sys.argv) > 2 else "specimens.json"
    result = convert(csv_path, json_path)
    print(f"Converted {len(result)} specimens -> {json_path}")

    slugs = [m["slug"] for m in result]
    dupes = {s for s in slugs if slugs.count(s) > 1}
    if dupes:
        print(f"WARNING: duplicate slugs found (check box/number pairs): {dupes}")
