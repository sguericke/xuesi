#!/usr/bin/env python3
"""Prüft alle Kurse und Aufgaben vor dem Commit.

Aufruf:  python3 scripts/pruefe.py            (alle Kurse)
         python3 scripts/pruefe.py fds/2026WiSeBlock2

Fehler (❌) brechen ab, Warnungen (⚠️) nicht. Exit-Code 1 bei Fehlern.
Nur Python-Standardbibliothek. Der Abgleich mit vertraulichen Referenztexten läuft nur lokal
und gibt keine Referenztexte aus, nur die Fundstelle in der eigenen Aufgabe.
"""
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# Lokale Einstellungen (nicht im Repo): .lokal.json im Repo-Ordner, z. B.
# {"referenztexte": {"<fach>": "<absoluter Pfad zum Ordner mit Referenztexten>"}}
LOKAL = ROOT / ".lokal.json"


def lokale_einstellung(schluessel):
    try:
        return json.loads(LOKAL.read_text(encoding="utf-8")).get(schluessel) or {}
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


TYPEN = {"multiple_choice", "zahl", "freitext", "lueckentext", "code"}
SCHWIERIGKEIT = {"leicht", "mittel", "schwer"}
NGRAMM = 8  # so viele aufeinanderfolgende Wörter gleich = verdächtig nah an einem Referenztext

fehler, warnungen = [], []


def err(ort, text):
    fehler.append(f"❌ {ort}: {text}")


def warn(ort, text):
    warnungen.append(f"⚠️  {ort}: {text}")


def lade(pfad, ort):
    if not pfad.exists():
        err(ort, f"Datei fehlt: {pfad.relative_to(ROOT)}")
        return None
    if pfad.stat().st_size == 0 or not pfad.read_text(encoding="utf-8").strip():
        err(ort, f"Datei ist leer: {pfad.relative_to(ROOT)}")
        return None
    try:
        return json.loads(pfad.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        err(ort, f"Kein gültiges JSON ({e.msg}, Zeile {e.lineno})")
        return None


def leer(x):
    return x is None or (isinstance(x, str) and not x.strip()) or (isinstance(x, (list, dict)) and not x)


# ---------- Abgleich mit Referenztexten (nur lokal) ----------

def woerter(text):
    text = re.sub(r"\$[^$]*\$", " ", text.lower())
    return re.findall(r"[a-zäöüß0-9]+", text)


def referenz_ngramme(fach):
    pfad = lokale_einstellung("referenztexte").get(fach)
    ordner = Path(pfad).expanduser() if pfad else None
    if not ordner or not ordner.is_dir():
        return None
    gramme = set()
    for f in ordner.iterdir():
        text = ""
        try:
            if f.suffix.lower() == ".pdf":
                text = subprocess.run(["pdftotext", str(f), "-"], capture_output=True, text=True, timeout=60).stdout
            elif f.suffix.lower() in (".docx", ".doc", ".rtf", ".txt"):
                text = subprocess.run(["textutil", "-convert", "txt", "-stdout", str(f)], capture_output=True, text=True, timeout=60).stdout
        except (FileNotFoundError, subprocess.TimeoutExpired):
            continue
        w = woerter(text)
        gramme.update(tuple(w[i:i + NGRAMM]) for i in range(len(w) - NGRAMM + 1))
    return gramme


def pruefe_naehe(ort, text, gramme):
    if not gramme or not text:
        return
    w = woerter(text)
    for i in range(len(w) - NGRAMM + 1):
        if tuple(w[i:i + NGRAMM]) in gramme:
            err(ort, f"{NGRAMM} Wörter in Folge wie in einem Referenztext: „{' '.join(w[i:i + NGRAMM])} …“ – umformulieren, neuer Kontext")
            return


# ---------- Aufgaben ----------

def pruefe_abbildung(ort, x, ordner, gramme):
    """Optionale Abbildung {"datei": "abbildungen/….svg", "beschreibung": "…"}, Pfad relativ zum Kursordner."""
    b = x.get("abbildung")
    if b is None:
        return
    if not isinstance(b, dict) or leer(b.get("datei")):
        err(ort, "abbildung braucht {\"datei\": …, \"beschreibung\": …}")
        return
    datei = b["datei"]
    if datei != datei.lower() or datei.startswith("/") or ".." in datei:
        err(ort, f"abbildung „{datei}“: Pfad klein schreiben und relativ zum Kursordner angeben")
    elif ordner is not None and not (ordner / datei).is_file():
        err(ort, f"abbildung „{datei}“ nicht gefunden")
    if leer(b.get("beschreibung")):
        err(ort, "abbildung ohne beschreibung (Alternativtext und Grundlage für die KI-Hilfe)")
    pruefe_naehe(f"{ort} abbildung", b.get("beschreibung") or "", gramme)


def pruefe_teil(ort, t, gramme, punkte_text, ordner=None):
    pruefe_abbildung(ort, t, ordner, gramme)
    typ = t.get("typ") or "freitext"
    if typ not in TYPEN:
        err(ort, f"unbekannter typ „{typ}“ (erlaubt: {', '.join(sorted(TYPEN))})")
        return
    if leer(t.get("text")):
        err(ort, "text fehlt oder ist leer")
    if leer(t.get("beispielloesung")):
        err(ort, "beispielloesung fehlt oder ist leer")
    if "musterlösung" in json.dumps(t, ensure_ascii=False).lower():
        err(ort, "„Musterlösung“ verwenden wir nicht, immer „Beispiellösung“")
    text = t.get("text") or ""

    if typ == "multiple_choice":
        opt, richtig = t.get("optionen"), t.get("richtig")
        if not isinstance(opt, list) or len(opt) < 2 or any(leer(o) for o in opt):
            err(ort, "multiple_choice braucht mindestens 2 nicht leere optionen")
        elif not isinstance(richtig, list) or not richtig:
            err(ort, "richtig fehlt oder ist leer")
        elif any(not isinstance(i, int) or i < 0 or i >= len(opt) for i in richtig):
            err(ort, f"richtig enthält ungültige Indizes {richtig} (0 bis {len(opt) - 1})")
        elif len(set(richtig)) != len(richtig):
            err(ort, "richtig enthält doppelte Indizes")
    elif typ == "zahl":
        a = t.get("antwort")
        if not isinstance(a, (int, float)) or isinstance(a, bool):
            err(ort, "zahl braucht eine numerische antwort (keine Zeichenkette)")
        if "toleranz" in t and (not isinstance(t["toleranz"], (int, float)) or t["toleranz"] < 0):
            err(ort, "toleranz muss eine Zahl ≥ 0 sein")
    elif typ == "lueckentext":
        platz = re.findall(r"\{\{(\d+)\}\}", text)
        luecken = t.get("luecken")
        if not platz:
            err(ort, "lueckentext ohne Platzhalter {{1}}")
        elif [int(p) for p in platz] != list(range(1, len(platz) + 1)):
            err(ort, f"Platzhalter müssen {{{{1}}}}, {{{{2}}}} … in Reihenfolge sein, gefunden: {platz}")
        if not isinstance(luecken, list) or len(luecken) != len(platz):
            err(ort, f"{len(platz)} Platzhalter, aber {len(luecken) if isinstance(luecken, list) else 0} Einträge in luecken")
        elif any(not isinstance(l, list) or not l or any(leer(x) for x in l) for l in luecken):
            err(ort, "jede Lücke braucht eine Liste mit mindestens einer akzeptierten Antwort")
    elif typ == "code":
        if leer(t.get("code")):
            err(ort, "code-Aufgabe ohne code")
    if typ == "freitext" or "bewertung" in t:
        b = t.get("bewertung")
        if not isinstance(b, list) or not b:
            err(ort, "Freitext braucht ein bewertung-Schema: [{kriterium, punkte}, …] (Erwartungshorizont zur Selbstkontrolle)")
        else:
            if any(leer(x.get("kriterium")) or not isinstance(x.get("punkte"), (int, float)) or x["punkte"] <= 0 for x in b):
                err(ort, "jedes Kriterium braucht kriterium und punkte > 0")
            soll = t.get("punkte", punkte_text)
            summe = sum(x.get("punkte", 0) for x in b if isinstance(x.get("punkte"), (int, float)))
            if isinstance(soll, (int, float)) and abs(summe - soll) > 1e-9:
                err(ort, f"Kriterien ergeben {summe:g} Punkte, die Aufgabe hat {soll:g}")
            for x in b:
                pruefe_naehe(f"{ort} kriterium", x.get("kriterium") or "", gramme)
    if re.search(r"\(\d+(,\d+)?\s*Punkte?\)", text):
        warn(ort, "Punktangabe steht im text – gehört ins Feld punkte (die App zeigt sie an)")
    for feld in ("text", "beispielloesung", "erklaerung"):
        pruefe_naehe(f"{ort} {feld}", t.get(feld) or "", gramme)
    for o in t.get("optionen") or []:
        pruefe_naehe(f"{ort} option", o, gramme)


def pruefe_thema(fach, jg, eintrag, gramme, ids):
    datei = eintrag.get("datei", "")
    ort = f"{fach}/{jg}/{datei}"
    if datei != datei.lower():
        err(ort, "Dateiname muss klein geschrieben sein (GitHub Pages unterscheidet Groß/klein)")
    ordner = ROOT / "faecher" / fach / jg
    d = lade(ordner / datei, ort)
    if d is None:
        return
    for feld in ("titel", "vorlesung", "lernziele", "aufgaben"):
        if leer(d.get(feld)):
            err(ort, f"{feld} fehlt oder ist leer")
    if eintrag.get("freigeschaltet") and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(eintrag.get("hinzugefuegt", ""))):
        warn(ort, "hinzugefuegt (JJJJ-MM-TT) fehlt in kurs.json")
    for f in ("bild",):
        if eintrag.get("freigeschaltet") and leer(eintrag.get(f)):
            warn(ort, f"{f} fehlt in kurs.json (Abbildung je Thema anlegen)")
    lz_ids = set()
    for l in d.get("lernziele") or []:
        if leer(l.get("id")) or leer(l.get("text")):
            err(ort, "jedes Lernziel braucht id und text")
        lz_ids.add(l.get("id"))
    # Kein Code in Aufgaben, außer ein Lernziel verlangt es ausdrücklich ("code": true).
    code_lz = {l.get("id") for l in d.get("lernziele") or [] if l.get("code") is True}
    code_muster = re.compile(r"```|\bpython\b|\bimport\s+\w|\bprint\(|\bdef\s+\w+\(|\bpandas\b|\bnumpy\b|\bsklearn\b|scikit-learn|\.fit\(|\.predict\(|\bdf\[", re.I)
    for a in d.get("aufgaben") or []:
        if a.get("lernziel") in code_lz:
            continue
        for t in a.get("teile") or [a]:
            treffer = t.get("typ") == "code" or "code" in t or code_muster.search(json.dumps(t, ensure_ascii=False))
            if a is not t and not treffer:
                treffer = code_muster.search(str(a.get("text", "")))
            if treffer:
                err(f"{ort} › {a.get('id')}", "Code-Aufgabe ohne Freigabe – Code ist klausurirrelevant (nur erlaubt, wenn das Lernziel \"code\": true hat)")
                break
    ohne_art = [a.get("id") for a in d.get("aufgaben") or [] if a.get("art") not in ("rechnen", "anwenden", "wissen")]
    if ohne_art:
        warn(ort, f"{len(ohne_art)} Aufgabe(n) ohne gültige art (rechnen/anwenden/wissen), z. B. {ohne_art[0]} – die App schätzt sie aus dem Typ")
    aufgaben = d.get("aufgaben") or []
    if eintrag.get("freigeschaltet") and len(aufgaben) < 40:
        warn(ort, f"nur {len(aufgaben)} Aufgabe(n) – Vorgabe sind etwa 50 pro Thema")
    genutzt = set()
    punkte_summe = [0]
    for a in aufgaben:
        aid = a.get("id")
        aort = f"{ort} [{aid or '?'}]"
        if leer(aid):
            err(aort, "Aufgabe ohne id")
        elif aid in ids:
            err(aort, f"id doppelt (auch in {ids[aid]}) – ids müssen kursweit eindeutig sein")
        else:
            ids[aid] = datei
        if a.get("lernziel") not in lz_ids:
            err(aort, f"lernziel „{a.get('lernziel')}“ gibt es in lernziele nicht")
        genutzt.add(a.get("lernziel"))
        if a.get("schwierigkeit") not in SCHWIERIGKEIT:
            warn(aort, f"schwierigkeit sollte leicht, mittel oder schwer sein, ist „{a.get('schwierigkeit')}“")
        teile = a.get("teile")
        p = a.get("punkte")
        if teile and p is None:
            tp = [t.get("punkte") for t in teile]
            if any(not isinstance(x, (int, float)) or x <= 0 for x in tp):
                err(aort, "jeder Teil braucht punkte > 0 (oder die Aufgabe ein Feld punkte)")
            p = sum(x for x in tp if isinstance(x, (int, float)))
        elif not isinstance(p, (int, float)) or isinstance(p, bool) or p <= 0:
            err(aort, "punkte fehlt oder ist ≤ 0 (Faustregel: Punkte ≈ Minuten für die Antwort)")
            p = 0
        punkte_summe[0] += p
        if teile:
            if leer(a.get("text")):
                warn(aort, "mehrteilige Aufgabe ohne einleitenden text")
            pruefe_naehe(f"{aort} text", a.get("text") or "", gramme)
            pruefe_abbildung(aort, a, ordner, gramme)
            labels = [t.get("label") for t in teile]
            if any(leer(l) for l in labels) or len(set(labels)) != len(labels):
                err(aort, f"Teile brauchen eindeutige labels, gefunden: {labels}")
            for t in teile:
                pruefe_teil(f"{aort} {t.get('label')})", t, gramme, "", ordner)
        else:
            pruefe_teil(aort, a, gramme, "", ordner)
    for l in lz_ids - genutzt:
        warn(ort, f"Lernziel {l} hat keine Aufgabe")
    return punkte_summe[0]


def pruefe_kurs(fach, jg):
    ort = f"{fach}/{jg}"
    if not (ROOT / "faecher" / fach / "fach.json").exists():
        err(fach, "faecher/<fach>/fach.json fehlt")
    kurs = lade(ROOT / "faecher" / fach / jg / "kurs.json", ort)
    if kurs is None:
        return
    for feld in ("titel", "jahrgang", "themen"):
        if feld not in kurs:
            err(ort, f"kurs.json ohne {feld}")
    if kurs.get("jahrgang") and kurs["jahrgang"] != jg:
        err(ort, f"jahrgang in kurs.json („{kurs['jahrgang']}“) passt nicht zum Ordner „{jg}“")
    if not re.fullmatch(r"\d{4}(WiSe|SoSe)(Block\d+)?", jg):
        warn(ort, "Jahrgang folgt nicht dem Schema <Jahr><WiSe|SoSe>Block<n>")
    gramme = referenz_ngramme(fach)
    if gramme is None:
        warn(ort, "kein Ordner mit Referenztexten in .lokal.json – Abgleich übersprungen")
    dateien = [t.get("datei") for t in kurs.get("themen") or []]
    if len(set(dateien)) != len(dateien):
        err(ort, "ein Thema ist in kurs.json doppelt eingetragen")
    ids = {}
    for eintrag in kurs.get("themen") or []:
        if leer(eintrag.get("datei")) or leer(eintrag.get("titel")):
            err(ort, "jedes Thema braucht datei und titel")
            continue
        pruefe_thema(fach, jg, eintrag, gramme, ids)
    # JSON-Dateien im Ordner, die nirgends eingetragen sind
    for f in (ROOT / "faecher" / fach / jg).glob("*.json"):
        if f.name not in ("kurs.json", kurs.get("probeklausur")) and f.name not in dateien:
            warn(ort, f"{f.name} liegt im Ordner, ist aber nicht in kurs.json eingetragen")


def pruefe_vertraulich():
    """Keine Dokumente (PDF/Word) im Repo, nichts davon für den Commit vorgemerkt."""
    for f in ROOT.rglob("*"):
        if ".git" in f.parts:
            continue
        if f.suffix.lower() in (".pdf", ".docx", ".doc"):
            err("Vertraulichkeit", f"verdächtige Datei im Repo-Ordner: {f.relative_to(ROOT)} – außerhalb des Repos ablegen")
    try:
        staged = subprocess.run(["git", "diff", "--cached", "--name-only"], cwd=ROOT, capture_output=True, text=True).stdout.split()
        for s in staged:
            if re.search(r"\.pdf$|\.docx?$", s, re.I):
                err("Vertraulichkeit", f"für den Commit vorgemerkt: {s}")
    except FileNotFoundError:
        pass


def main():
    reg = lade(ROOT / "faecher" / "index.json", "faecher/index.json")
    kurse = []
    if isinstance(reg, list):
        for f in reg:
            for j in f.get("jahrgaenge") or []:
                kurse.append((f.get("fach"), j.get("id")))
                if not (ROOT / "faecher" / str(f.get("fach")) / str(j.get("id")) / "kurs.json").exists():
                    err("faecher/index.json", f"{f.get('fach')}/{j.get('id')} eingetragen, aber kurs.json fehlt")
    elif reg is not None:
        err("faecher/index.json", "muss eine Liste sein")
    if len(sys.argv) > 1:
        kurse = [tuple(a.split("/", 1)) for a in sys.argv[1:]]
    for fach, jg in kurse:
        if (ROOT / "faecher" / fach / jg / "kurs.json").exists():
            pruefe_kurs(fach, jg)
    pruefe_vertraulich()

    for z in fehler + warnungen:
        print(z)
    print(f"\n{len(kurse)} Kurs(e) geprüft: {len(fehler)} Fehler, {len(warnungen)} Warnungen.")
    sys.exit(1 if fehler else 0)


if __name__ == "__main__":
    main()
