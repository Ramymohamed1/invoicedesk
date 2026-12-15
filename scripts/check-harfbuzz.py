#!/usr/bin/env python3
"""Cross-check the PDF text pipeline against HarfBuzz.

The PDF renderer does its own Arabic joining (Arabic Presentation Forms) and
bidi reordering, because PDFKit does neither. HarfBuzz, shaping with the same
font, is the reference implementation; for a right-to-left buffer it returns
glyphs in visual order.

Two checks per line:

  letters  the base letters, in visual order. Catches wrong order and dropped
           or duplicated letters.
  forms    each letter's contextual shape (isolated / initial / medial / final).
           Catches joining errors.

Lines containing a lam-alef ligature are compared on letters only: the font
builds that ligature from different glyph combinations than the single
presentation form the renderer uses, so the shapes are not directly comparable
(the rendered result is checked by eye instead).

Requires: pip install uharfbuzz fonttools, plus the two UCD files used by
scripts/generate-arabic-data.py.

  npx tsx scripts/debug-visual.ts /tmp/strings.txt > /tmp/visual.json
  python3 scripts/check-harfbuzz.py /tmp/visual.json
"""
import json
import re
import sys

import uharfbuzz as hb
from fontTools.ttLib import TTFont

FULL_FONT = "/tmp/fonts/NotoNaskhArabic-Regular.ttf"
UNICODE_DATA = "/tmp/UnicodeData.txt"

FORM_NAME = re.compile(r"^ARABIC LETTER (.+) (ISOLATED|FINAL|INITIAL|MEDIAL) FORM$")
SUFFIXED = re.compile(r"^uni([0-9A-F]{4})\.(init|medi|fina|isol)$")
PLAIN_UNI = re.compile(r"^uni([0-9A-F]{4})$")

ALEF_VARIANTS = {0x0622, 0x0623, 0x0625, 0x0627}
LAM = 0x0644
LAM_ALEF_FORMS = set(range(0xFEF5, 0xFEFD))

SUFFIX_FORM = {"init": "initial", "medi": "medial", "fina": "final", "isol": "isolated"}


def read_unicode_data():
    names = {}
    with open(UNICODE_DATA, encoding="utf-8") as handle:
        for line in handle:
            fields = line.rstrip("\n").split(";")
            if len(fields) >= 2:
                names[fields[1]] = int(fields[0], 16)
    return names


def build_tables():
    """codepoint -> (base letter, contextual form) for every presentation form."""
    names = read_unicode_data()
    table = {}
    for name, cp in names.items():
        match = FORM_NAME.match(name)
        if not match:
            continue
        base = names.get(f"ARABIC LETTER {match.group(1)}")
        if base is None:
            continue
        table[cp] = (base, match.group(2).lower())
    return table


def pipeline_entries(runs, form_table):
    entries = []
    has_lam_alef = False
    for run in runs:
        for cp in run["codepoints"]:
            if cp in LAM_ALEF_FORMS:
                has_lam_alef = True
                entries.append(("LAMALEF", "ligature"))
            elif cp == 0x20:
                entries.append((" ", " "))
            elif cp in form_table:
                entries.append(form_table[cp])
            else:
                entries.append((cp, "isolated"))
    return entries, has_lam_alef


def harfbuzz_entries(text, hb_font, order, cmap_reverse, form_table):
    buf = hb.Buffer()
    buf.add_str(text)
    buf.guess_segment_properties()
    buf.direction = "rtl"
    hb.shape(hb_font, buf)

    entries = []
    has_lam_alef = False
    for info in buf.glyph_infos:
        name = order[info.codepoint]

        if name in cmap_reverse:
            cp = cmap_reverse[name]
        else:
            match = PLAIN_UNI.match(name)
            cp = int(match.group(1), 16) if match else None

        if cp is not None:
            if cp == 0x00A0 or cp == 0x20:
                entries.append((" ", " "))
            elif cp in form_table:
                entries.append(form_table[cp])
            elif cp in LAM_ALEF_FORMS:
                has_lam_alef = True
                entries.append(("LAMALEF", "ligature"))
            else:
                entries.append((cp, "isolated"))
            continue

        match = SUFFIXED.match(name)
        if match:
            cp = int(match.group(1), 16)
            entries.append((cp, SUFFIX_FORM[match.group(2)]))
            continue

        if name.startswith("uni0644"):
            has_lam_alef = True
            entries.append(("LAMALEF", "ligature"))
            continue

        # A bare component of the lam-alef ligature.
        has_lam_alef = True
        entries.append(("LAMALEF", "ligature"))

    return entries, has_lam_alef


def collapse_ligatures(entries):
    """Noto builds lam-alef from two or three glyphs; the renderer uses one."""
    out = []
    for entry in entries:
        if out and entry[0] == "LAMALEF" and out[-1][0] == "LAMALEF":
            continue
        out.append(entry)
    return out


def show(entries):
    return " ".join(item if isinstance(item, str) else f"{item:04X}" for item, _ in entries)


def main() -> int:
    path = sys.argv[1] if len(sys.argv) > 1 else "/tmp/visual.json"
    with open(path, encoding="utf-8") as handle:
        cases = json.load(handle)

    form_table = build_tables()

    blob = hb.Blob.from_file_path(FULL_FONT)
    hb_font = hb.Font(hb.Face(blob))
    full = TTFont(FULL_FONT)
    order = full.getGlyphOrder()
    cmap_reverse = {name: cp for cp, name in full.getBestCmap().items()}

    failures = 0
    skipped = 0

    for case in cases:
        text = case["input"]
        pipeline, pipeline_lam_alef = pipeline_entries(case["runs"], form_table)
        reference, reference_lam_alef = harfbuzz_entries(
            text, hb_font, order, cmap_reverse, form_table
        )
        pipeline = collapse_ligatures(pipeline)
        reference = collapse_ligatures(reference)

        # Letters only (drop the form column) is always comparable.
        letters_ok = [item for item, _ in pipeline] == [item for item, _ in reference]
        forms_ok = True
        if not (pipeline_lam_alef or reference_lam_alef):
            forms_ok = pipeline == reference
        else:
            skipped += 1

        ok = letters_ok and forms_ok
        if not ok:
            failures += 1

        print(f"\n{'OK  ' if ok else 'FAIL'} {text}")
        print(f"  harfbuzz: {show(reference)}")
        print(f"  pipeline: {show(pipeline)}")
        if not letters_ok:
            print("  letters differ (order or content)")
        elif not forms_ok:
            for index, (a, b) in enumerate(zip(pipeline, reference)):
                if a != b:
                    print(f"  forms differ at {index}: pipeline={a} harfbuzz={b}")
                    break

    total = len(cases)
    print(f"\n{total - failures}/{total} lines match HarfBuzz; {skipped} compared on letters only (lam-alef)")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
