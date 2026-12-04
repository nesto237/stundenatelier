"""Erzeugt drei fiktive Lehrer-Wochenstundenpläne als PDF (KW 49–51 / 2026).

Schule, Lehrkraft und Kollegium sind frei erfunden. Aufruf:
    python3 tools/beispiel_pdfs.py
Ausgabe: public/beispiele/Stundenplan_NEU_KW49.pdf … KW51.pdf
"""
from pathlib import Path
import datetime as dt
import fitz  # PyMuPDF

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "beispiele"
FONT = "/System/Library/Fonts/Supplemental/Arial.ttf"
FONT_B = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"

SCHOOL = "Gymnasium am Wiesengrund"
ADDRESS = "Musterstraße 12 · 12345 Musterstadt · Schuljahr 2026/27"
TEACHER = "Mazlum Kop"
SHORT = "KOP"

DAYS = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag"]
# (Label, Beginn, Ende, Art)
ROWS = [
    ("Frühaufsicht", "07:40", "07:55", "break"),
    ("1.", "07:55", "08:40", "lesson"), ("2.", "08:45", "09:30", "lesson"),
    ("Große Pause", "09:30", "09:50", "break"),
    ("3.", "09:50", "10:35", "lesson"), ("4.", "10:40", "11:25", "lesson"),
    ("Kleine Pause", "11:25", "11:40", "break"),
    ("5.", "11:40", "12:25", "lesson"), ("6.", "12:30", "13:15", "lesson"),
    ("Mittagspause", "13:15", "14:00", "break"),
    ("7.", "14:00", "14:45", "lesson"), ("8.", "14:50", "15:35", "lesson"),
]

INK = (0.11, 0.13, 0.18)
MUTED = (0.42, 0.45, 0.52)
LINE = (0.80, 0.82, 0.86)
RED = (0.80, 0.16, 0.12)
TINT = {
    "Mathematik": (0.87, 0.92, 1.0), "Physik": (0.93, 0.89, 1.0),
    "Klassenlehrerstunde": (0.89, 0.96, 0.92), "Robotik AG": (1.0, 0.94, 0.84),
    "Aufsicht": (1.0, 0.97, 0.80), "Konferenz": (0.92, 0.93, 0.95),
}

# Regulärer Plan: (Tag, Zeilenlabel) -> (Fach, Klasse, Raum)
BASE = {
    (0, "1."): ("Mathematik", "7b", "R 104"), (0, "2."): ("Mathematik", "7b", "R 104"),
    (0, "3."): ("Physik", "9a", "Ph 1"), (0, "4."): ("Physik", "9a", "Ph 1"),
    (0, "5."): ("Mathematik", "10c", "R 212"),
    (1, "2."): ("Mathematik", "Q1 GK", "R 301"), (1, "3."): ("Mathematik", "Q1 GK", "R 301"),
    (1, "4."): ("Physik", "8d", "Ph 2"), (1, "5."): ("Klassenlehrerstunde", "7b", "R 104"),
    (1, "6."): ("Mathematik", "5a", "R 015"), (1, "7."): ("Robotik AG", "Jg. 7–9", "Ph 1"),
    (2, "1."): ("Physik", "EF", "Ph 1"), (2, "2."): ("Physik", "EF", "Ph 1"),
    (2, "3."): ("Mathematik", "7b", "R 104"), (2, "4."): ("Mathematik", "10c", "R 212"),
    (2, "5."): ("Physik", "8d", "Ph 2"),
    (3, "1."): ("Mathematik", "5a", "R 015"), (3, "2."): ("Mathematik", "5a", "R 015"),
    (3, "4."): ("Mathematik", "Q1 GK", "R 301"), (3, "5."): ("Mathematik", "10c", "R 212"),
    (3, "6."): ("Physik", "9a", "Ph 1"),
    (4, "1."): ("Mathematik", "7b", "R 104"), (4, "2."): ("Physik", "EF", "Ph 1"),
    (4, "3."): ("Mathematik", "Q1 GK", "R 301"), (4, "4."): ("Mathematik", "5a", "R 015"),
}
# Pausenaufsichten: (Tag, Zeilenindex der Pause) -> Ort
# Zeilen: 0 Frühaufsicht, 3 Große Pause, 6 Kleine Pause, 9 Mittagspause
DUTIES = {(1, 0): "Eingangshalle", (2, 3): "Großer Hof", (4, 6): "Mensa"}


def week(start, kw, changes, duties_override=None, notes=()):
    cells = {k: {"subject": v[0], "class": v[1], "room": v[2], "note": ""} for k, v in BASE.items()}
    for key, val in changes.items():
        if val is None:
            cells.pop(key, None)
        else:
            cells[key] = {**cells.get(key, {"subject": "", "class": "", "room": "", "note": ""}), **val}
    duties = dict(DUTIES)
    for key, val in (duties_override or {}).items():
        if val is None:
            duties.pop(key, None)
        else:
            duties[key] = val
    return {"start": start, "kw": kw, "cells": cells, "duties": duties, "notes": list(notes)}


WEEKS = [
    week(dt.date(2026, 11, 30), 49, {
        (3, "7."): {"subject": "Fachkonferenz Mathematik", "class": "", "room": "Lehrerzimmer", "note": "TERMIN bis 15:35"},
        (4, "3."): {"note": "KLAUSUR Analysis (2 Std.)"},
    }, notes=[
        "Do 03.12.: Fachkonferenz Mathematik, 14:00–15:35 Uhr im Lehrerzimmer.",
        "Fr 04.12.: Klausur Q1 GK – bitte Aufgabenblätter bis Mi im Sekretariat abgeben.",
    ]),
    week(dt.date(2026, 12, 7), 50, {
        (0, "5."): {"note": "ENTFÄLLT 10c im Betriebspraktikum"},
        (2, "4."): {"note": "ENTFÄLLT 10c im Betriebspraktikum"},
        (3, "5."): {"note": "ENTFÄLLT 10c im Betriebspraktikum"},
        (0, "6."): {"subject": "Deutsch", "class": "6b", "room": "R 018", "note": "VERTRETUNG für Hr. Albers"},
        (2, "6."): {"subject": "Biologie", "class": "8a", "room": "R 110", "note": "VERTRETUNG für Fr. Okafor"},
        (1, "4."): {"room": "R 207", "note": "RAUMÄNDERUNG statt Ph 2"},
        (3, "7."): {"subject": "Elternsprechtag", "class": "", "room": "R 104", "note": "TERMIN 14:00–18:00"},
        (3, "8."): {"subject": "Elternsprechtag", "class": "", "room": "R 104", "note": "TERMIN Fortsetzung"},
    }, notes=[
        "10c ist vom 07.12. bis 11.12. im Betriebspraktikum – Unterricht in der 10c entfällt.",
        "Do 10.12.: Elternsprechtag ab 14:00 Uhr, Terminliste liegt im Fach.",
        "Vertretungen: Mo 6. Std. 6b (Hr. Albers), Mi 6. Std. 8a (Fr. Okafor).",
    ]),
    week(dt.date(2026, 12, 14), 51, {
        (0, "1."): {"subject": "Ausflug Weihnachtsmarkt", "class": "7b", "room": "Treffpunkt Haupteingang", "note": "AUSFLUG 08:00–12:30"},
        (0, "2."): {"subject": "Ausflug Weihnachtsmarkt", "class": "7b", "room": "Treffpunkt Haupteingang", "note": "AUSFLUG Fortsetzung"},
        (0, "3."): {"note": "ENTFÄLLT Vertretung durch Hr. Keller"},
        (0, "4."): {"note": "ENTFÄLLT Vertretung durch Hr. Keller"},
        (3, "3."): {"subject": "Englisch", "class": "6a", "room": "R 020", "note": "VERTRETUNG für Fr. Okafor"},
        (4, "3."): {"note": "KLAUSUR Rückgabe und Besprechung"},
    }, duties_override={(4, 6): None, (2, 6): "Aula – Weihnachtskonzert"}, notes=[
        "Mo 14.12.: Ausflug 7b zum Weihnachtsmarkt, Abfahrt 08:00 Uhr.",
        "Fr 18.12.: Unterrichtsende nach der 4. Stunde (11:25 Uhr). Keine Mensa-Aufsicht.",
        "Weihnachtsferien vom 21.12.2026 bis 06.01.2027.",
    ]),
]


def tint_for(cell):
    note = cell.get("note", "")
    if note.startswith("ENTFÄLLT"):
        return (0.96, 0.96, 0.96)
    if note.startswith("VERTRETUNG"):
        return (1.0, 0.90, 0.88)
    for key, col in TINT.items():
        if cell["subject"].startswith(key) or key in cell["subject"]:
            return col
    return (0.93, 0.95, 0.97)


def draw(w):
    doc = fitz.open()
    page = doc.new_page(width=842, height=595)
    page.insert_font(fontname="ar", fontfile=FONT)
    page.insert_font(fontname="arb", fontfile=FONT_B)

    def t(x, y, s, size=9, bold=False, color=INK):
        page.insert_text((x, y), s, fontname="arb" if bold else "ar", fontsize=size, color=color)

    def tw(s, size, bold=False):
        return fitz.get_text_length(s, fontname="helv" if not bold else "hebo", fontsize=size)

    end = w["start"] + dt.timedelta(days=4)
    # Kopf
    page.draw_rect(fitz.Rect(28, 28, 62, 62), color=None, fill=(0.16, 0.33, 0.62))
    t(36, 52, "W", 20, True, (1, 1, 1))
    t(72, 44, SCHOOL, 16, True)
    t(72, 58, ADDRESS, 8.5, color=MUTED)
    kw = f"KW {w['kw']}"
    t(814 - tw(kw, 22, True), 48, kw, 22, True)
    rng = f"{w['start']:%d.%m.%Y} – {end:%d.%m.%Y}"
    t(814 - tw(rng, 9), 61, rng, 9, color=MUTED)
    page.draw_line((28, 74), (814, 74), color=LINE, width=0.8)
    t(28, 92, "Lehrerstundenplan", 12, True)
    t(140, 92, f"Lehrkraft: {TEACHER} ({SHORT})  ·  Fächer: Mathematik, Physik  ·  Klassenleitung 7b", 9, color=MUTED)

    # Raster
    left, top, lab_w = 28, 108, 70
    col_w = (814 - left - lab_w) / 5
    head_h = 22
    page.draw_rect(fitz.Rect(left, top, 814, top + head_h), color=None, fill=(0.11, 0.13, 0.18))
    for d, name in enumerate(DAYS):
        x = left + lab_w + d * col_w
        t(x + 6, top + 15, name, 9, True, (1, 1, 1))
        date = f"{w['start'] + dt.timedelta(days=d):%d.%m.}"
        t(x + col_w - 6 - tw(date, 8), top + 15, date, 8, color=(0.75, 0.78, 0.84))
    y = top + head_h
    for ri, (label, start, stop, kind) in enumerate(ROWS):
        h = 33 if kind == "lesson" else 24
        if kind == "break":
            page.draw_rect(fitz.Rect(left, y, 814, y + h), color=None, fill=(0.97, 0.97, 0.98))
            t(left + 6, y + 10, label, 7.5, True, MUTED)
            t(left + 6, y + 19, f"{start}–{stop}", 7, color=MUTED)
        else:
            t(left + 6, y + 12, label, 11, True)
            t(left + 6, y + 23, f"{start}–{stop}", 7.5, color=MUTED)
        for d in range(5):
            x = left + lab_w + d * col_w
            if kind == "break":
                place = w["duties"].get((d, ri))
                if place:
                    page.draw_rect(fitz.Rect(x + 2, y + 2, x + col_w - 2, y + h - 2), color=None, fill=TINT["Aufsicht"])
                    t(x + 6, y + 10, "Aufsicht", 7.5, True)
                    t(x + 6 + tw("Aufsicht", 7.5, True) + 6, y + 10, f"· {place}", 7.5, color=MUTED)
                    t(x + 6, y + 19, f"{start}–{stop} Uhr", 6.5, color=MUTED)
                continue
            cell = w["cells"].get((d, label))
            if not cell:
                continue
            r = fitz.Rect(x + 2, y + 2, x + col_w - 2, y + h - 2)
            changed = cell["note"].split(" ")[0] in ("VERTRETUNG", "ENTFÄLLT", "RAUMÄNDERUNG")
            page.draw_rect(r, color=RED if changed else None, fill=tint_for(cell), width=0.9)
            cancelled = cell["note"].startswith("ENTFÄLLT")
            t(x + 6, y + 12, cell["subject"], 8.5, True, MUTED if cancelled else INK)
            if cancelled:
                page.draw_line((x + 6, y + 9), (x + 6 + tw(cell["subject"], 8.5, True), y + 9), color=RED, width=0.8)
            sub = " · ".join(p for p in (cell["class"], cell["room"]) if p)
            if sub:
                t(x + 6, y + 21.5, sub, 7.5, color=MUTED)
            if cell["note"]:
                t(x + 6, y + 30, cell["note"], 6.5, True, RED if changed else (0.16, 0.33, 0.62))
        page.draw_line((left, y + h), (814, y + h), color=LINE, width=0.5)
        y += h
    for d in range(6):
        x = left + lab_w + d * col_w
        page.draw_line((x, top + head_h), (x, y), color=LINE, width=0.5)

    # Hinweise
    y += 14
    t(left, y, "Hinweise zur Woche", 10, True)
    for note in w["notes"]:
        y += 12
        t(left, y, f"• {note}", 8.5)
    t(left, 582, "Rot umrandet = Änderung gegenüber dem Regelplan · Fiktives Beispiel, erstellt für eine Demo", 7, color=MUTED)
    stamp = f"Stand: {w['start'] - dt.timedelta(days=3):%d.%m.%Y}"
    t(814 - tw(stamp, 7), 582, stamp, 7, color=MUTED)
    doc.set_metadata({"title": f"Lehrerstundenplan {SHORT} KW {w['kw']}", "author": SCHOOL, "creator": "Stundenatelier Demo"})
    return doc


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for w in WEEKS:
        path = OUT / f"Stundenplan_{SHORT}_KW{w['kw']}.pdf"
        doc = draw(w)
        doc.subset_fonts()
        doc.save(path, garbage=4, deflate=True)
        print(path.relative_to(ROOT))
