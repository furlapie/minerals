#!/usr/bin/env python3
import hashlib
import json
import os
import shutil
import sys
import re
import unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
HABITS_DIR = os.path.abspath(os.path.join(HERE, "..", "habits"))
CATALOGS = os.path.join(HERE, "catalogs.json")  # the list of collections, see lib/catalogs.js
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
ORIGINALS = os.path.join(ROOT, "originals")
# The temporary folder where Sveltia drops new images. The other collections have a folder in it.
UPLOADS_DIR = os.path.abspath(os.path.join(HERE, "..", "_uploads"))

def slugify(text):
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    text = re.sub(r"[^a-zA-Z0-9\s-]", "", text).lower()
    return re.sub(r"[\s-]+", "-", text).strip("-")

def split_list(value):
    return [p.strip() for p in (value or "").split(",")]

def resolve_model(main, habit):
    """specific (species-habit.stl) -> generic (habit.stl) -> None"""
    stems = []
    if main:
        stems.append(f"{slugify(main)}-{habit}")
    stems.append(habit)
    for stem in stems:
        if os.path.exists(os.path.join(HABITS_DIR, stem + ".stl")):
            return stem
    return None

def compute_models(s):
    mains, habits = split_list(s.get("main")), split_list(s.get("habit"))
    models = []
    for i, h in enumerate(habits):
        if not h:
            continue
        main = mains[i] if i < len(mains) else ""
        stem = resolve_model(main, h)
        if stem:
            models.append({"main": main, "habit": h, "file": stem})
    return models

def build_gallery(specimens):
    """One entry per unique shape: files with identical bytes merge into one card."""
    groups = {}
    for s in specimens:
        for m in s["models"]:
            with open(os.path.join(HABITS_DIR, m["file"] + ".stl"), "rb") as fh:
                digest = hashlib.md5(fh.read()).hexdigest()
            g = groups.setdefault((m["habit"], digest), {"files": set(), "species": set(), "specimens": set()})
            g["files"].add(m["file"])
            if m["main"]:
                g["species"].add(m["main"])
            g["specimens"].add(s["slug"])

    out = [{
        "habit": habit,
        "file": habit if habit in g["files"] else min(g["files"]),
        "species": sorted(g["species"]),
        "specimen_count": len(g["specimens"]),
    } for (habit, _), g in groups.items()]
    out.sort(key=lambda e: e["file"])
    return out

def place_of(s, separator):
    """Box and number: "3-12" or "A-12". A collection without boxes only has numbers."""
    return separator.join(str(s[key]) for key in ("box", "number") if s.get(key) not in (None, ""))

def sort_key(s):
    """By shelf, box and number. Boxes with letters come after boxes with numbers."""
    return [(isinstance(v, str), v) for v in (s.get(key) or 0 for key in ("shelf", "box", "number"))]

def derive(catalog):
    """Processes one collection. The main one has no suffix in its file names, and no folder of its own for new photos."""
    suffix = "" if catalog.get("main") else f"-{catalog['id']}"
    folder = "" if catalog.get("main") else catalog["id"]
    specimens_file = os.path.join(HERE, f"specimens{suffix}.json")
    gallery_file = os.path.join(HERE, f"modelgallery{suffix}.json")
    uploads_dir = os.path.join(UPLOADS_DIR, folder) if folder else UPLOADS_DIR
    originals = os.path.join(ORIGINALS, folder) if folder else ORIGINALS

    with open(specimens_file, encoding="utf-8") as f:
        specimens = json.load(f)

    for s in specimens:
        s["slug"] = s.get("slug") or place_of(s, "-")

    # Stop here, before a photo can replace the original of the other specimen
    slugs = [s["slug"] for s in specimens]
    dupes = sorted({slug for slug in slugs if slugs.count(slug) > 1})
    if dupes:
        print(f"ERROR: duplicate slugs in {os.path.basename(specimens_file)}: {dupes}")
        sys.exit(1)

    # Check if we have new images to process
    has_uploads = os.path.exists(uploads_dir) and any(entry.is_file() for entry in os.scandir(uploads_dir))
    if has_uploads:
        print(f"Found new images in {uploads_dir}, processing...")
        os.makedirs(originals, exist_ok=True)

    for s in specimens:
        slug = s["slug"]
        expected = place_of(s, "-")
        if slug != expected:
            print(f"WARNING: slug '{slug}' != box-number '{expected}'")

        s["models"] = compute_models(s)
        s.pop("has_specific", None)  # older files carry this unused copy of "has any model"

        # Image processing logic
        photo = s.get("photo")
        if photo and has_uploads:
            # Sveltia saves the path as "/src/_uploads/IMG_123.jpg", or "/src/_uploads/second/IMG_123.jpg"
            # We only need the filename
            filename = os.path.basename(photo)
            src = os.path.join(uploads_dir, filename)
            ext = os.path.splitext(filename)[1].lower()
            name = place_of(s, ".") + ext
            dst = os.path.join(originals, name)
            
            if os.path.exists(src):
                # 1. Copy to originals with correct name
                shutil.copyfile(src, dst)
                print(f"  -> Copied {filename} to {os.path.relpath(dst, ROOT)}")

                # 2. Scrap the temporary upload
                os.remove(src)
                print(f"  -> Deleted {filename} from _uploads")

                # 3. Forget its name: a later photo of another specimen may have the same one
                s["photo"] = ""

    for i, s in enumerate(specimens):
        s["cms_index"] = i

    specimens.sort(key=sort_key)

    with open(specimens_file, "w", encoding="utf-8") as f:
        json.dump(specimens, f, ensure_ascii=False, indent=2)

    gallery = build_gallery(specimens)
    with open(gallery_file, "w", encoding="utf-8") as f:
        json.dump(gallery, f, ensure_ascii=False, indent=2)

    print(f"{catalog['name']}: {len(specimens)} specimens, {len(gallery)} unique 3D shapes")

def main():
    with open(CATALOGS, encoding="utf-8") as f:
        for catalog in json.load(f):
            derive(catalog)

if __name__ == "__main__":
    main()
