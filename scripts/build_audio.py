#!/usr/bin/env python3
"""Erzeugt Audio-Clips (Stufe 1 der Audio-Kaskade) mit edge-tts.

Installation:   pip install edge-tts
Aufruf:         python scripts/build_audio.py                # Vokabeln + Szenarien, vorhandene Dateien werden übersprungen
                python scripts/build_audio.py --slow         # zusätzlich langsame Clips (für die Tempo-Wahl)
                python scripts/build_audio.py --only vocab   # nur data/vocab.json
                python scripts/build_audio.py --voice nl-BE-ArnaudNeural --force
                python scripts/build_audio.py --list-voices

Ergebnis:       audio/<id>.mp3  +  audio/manifest.json  ({ "<id>": "audio/<id>.mp3" })
Danach die Dateien ins Repo committen – die App nutzt sie automatisch (und cached sie offline).
"""
import argparse
import asyncio
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
AUDIO = ROOT / "audio"


def collect(only: str, examples: bool = False):
    """Liefert {id: text} aus vocab.json und scenarios.json (gleiche IDs wie die App)."""
    items = {}
    if only in ("all", "vocab"):
        vocab = json.loads((ROOT / "data" / "vocab.json").read_text(encoding="utf-8"))
        vocab = vocab if isinstance(vocab, list) else vocab.get("vocab", [])
        for v in vocab:
            if v.get("audio_url"):  # externe URL vorhanden → kein Clip nötig
                continue
            items[v["id"]] = v["nl"]
            # Beispielsätze optional (IDs: <id>-ex)
            if examples and v.get("example_nl"):
                items[f'{v["id"]}-ex'] = v["example_nl"]
    if only in ("all", "scenarios"):
        data = json.loads((ROOT / "data" / "scenarios.json").read_text(encoding="utf-8"))
        for sc in data.get("scenarios", []):
            for st in sc.get("steps", []):
                a = st.get("audio")
                if a and a.get("id") and a.get("text"):
                    items[a["id"]] = a["text"]
            for k, p in enumerate(sc.get("phrases", [])):
                items[f'{sc["id"]}-p{k}'] = p["nl"]
    return items


async def render(edge_tts, items, voice, rate, force, jobs, slow_rate=None):
    AUDIO.mkdir(exist_ok=True)
    sem = asyncio.Semaphore(jobs)
    done = skipped = failed = 0

    async def one(i, text, rate=rate, suffix=''):
        nonlocal done, skipped, failed
        out = AUDIO / f"{safe(i)}{suffix}.mp3"
        if out.exists() and out.stat().st_size > 500 and not force:
            skipped += 1
            return
        async with sem:
            for attempt in range(3):
                try:
                    await edge_tts.Communicate(text, voice, rate=rate).save(str(out))
                    done += 1
                    print(f"  ✓ {i}: {text}")
                    return
                except Exception as e:  # Netzwerk-Hänger → wiederholen
                    if attempt == 2:
                        failed += 1
                        print(f"  ✗ {i}: {e}", file=sys.stderr)
                    else:
                        await asyncio.sleep(1.5 * (attempt + 1))

    jobs_list = [one(i, t) for i, t in items.items()]
    if slow_rate:   # Langsam-Variante: audio/<id>.slow.mp3 (Manifest-Schlüssel "<id>~slow")
        jobs_list += [one(i, t, slow_rate, '.slow') for i, t in items.items()]
    await asyncio.gather(*jobs_list)
    return done, skipped, failed


RESERVED = {"con", "prn", "aux", "nul", *(f"com{n}" for n in range(1, 10)), *(f"lpt{n}" for n in range(1, 10))}
def safe(i):
    """Windows-reservierte Namen (z. B. nul = „null") bekommen einen Unterstrich: nul_.mp3"""
    return i + "_" if i.lower() in RESERVED else i

def key_of(stem):
    stem = stem.replace(".slow", "~slow")
    base, sep, rest = stem.partition("~")
    base = base[:-1] if base.endswith("_") and base[:-1].lower() in RESERVED else base
    return base + sep + rest

def write_manifest():
    manifest = {key_of(p.stem): f"audio/{p.name}" for p in sorted(AUDIO.glob("*.mp3")) if p.stat().st_size > 500}
    (AUDIO / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
    return len(manifest)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", choices=["all", "vocab", "scenarios"], default="all")
    ap.add_argument("--voice", default="nl-NL-ColetteNeural", help="z. B. nl-NL-FennaNeural, nl-NL-MaartenNeural, nl-BE-ArnaudNeural")
    ap.add_argument("--rate", default="-5%", help='Sprechtempo, z. B. "-10%%" (langsamer) oder "+0%%"')
    ap.add_argument("--force", action="store_true", help="vorhandene Dateien neu erzeugen")
    ap.add_argument("--jobs", type=int, default=4, help="parallele Anfragen")
    ap.add_argument("--slow", action="store_true", help="zusätzlich langsame Variante (<id>.slow.mp3, -40%%)")
    ap.add_argument("--examples", action="store_true", help="auch Beispielsätze rendern (<id>-ex.mp3)")
    ap.add_argument("--list-voices", action="store_true")
    args = ap.parse_args()

    try:
        import edge_tts
    except ImportError:
        sys.exit("edge-tts fehlt. Installiere mit:  pip install edge-tts")

    if args.list_voices:
        async def lv():
            for v in await edge_tts.list_voices():
                if v["Locale"].startswith("nl-"):
                    print(v["ShortName"], v["Gender"])
        return asyncio.run(lv())

    items = collect(args.only, args.examples)
    print(f"{len(items)} Texte, Stimme {args.voice}")
    done, skipped, failed = asyncio.run(render(edge_tts, items, args.voice, args.rate, args.force, args.jobs, "-40%" if args.slow else None))
    n = write_manifest()
    print(f"Fertig: {done} neu, {skipped} übersprungen, {failed} Fehler · Manifest mit {n} Clips")
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
