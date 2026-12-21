# Oefenen – Niederländisch für den Alltag (PWA)

Installierbare, offlinefähige Lern-App für Deutschsprachige: Bestellen & Urlaub, Durchsagen (Fähre/Zug), Schilder, Podcast-/Alltagssprache. 175 Vokabeln (A1–B1), 10 Szenarien, SRS, Tagesplaner und optionaler Supabase-Sync. Kein Build-Schritt – reine statische Dateien.

## 3-Minuten-Setup

1. **GitHub Pages**
   - Neues Repo anlegen, alle Dateien hochladen (Branch `main`).
   - *Settings → Pages → Deploy from a branch → `main` / `(root)`* → nach ~1 Minute erreichbar unter `https://<user>.github.io/<repo>/`.
2. **Supabase (optional – die App läuft auch ohne)**
   - Projekt auf supabase.com anlegen.
   - *SQL Editor* → Inhalt von `supabase/schema.sql` einfügen → **Run**.
   - *Authentication → URL Configuration*: **Site URL** und **Redirect URLs** auf deine Pages-URL setzen (`https://<user>.github.io/<repo>/`).
3. **Keys eintragen**
   - `js/config.example.js` nach `js/config.js` kopieren, `SUPABASE_URL` und `SUPABASE_ANON_KEY` (*Project Settings → API*) eintragen, committen.
   - Der anon-Key ist öffentlich vorgesehen; der Schutz kommt von den RLS-Policies. **Niemals** den `service_role`-Key eintragen.
4. App öffnen → *Mehr → Sync* → E-Mail → Magic-Link anklicken. Fertig.

Installieren: Android/Chrome/Edge/Windows über das Browser-Menü *App installieren* (oder Button unter *Mehr*).

## Lokal testen
```bash
python3 -m http.server 8080   # dann http://localhost:8080
```
(Service Worker und Installation funktionieren auf `localhost` und HTTPS.)

## Audio-Kaskade
`js/audio.js` wählt pro Wiedergabe automatisch die beste Stufe:

| Stufe | Quelle | Anzeige |
|---|---|---|
| 1 | `audio/<id>.mp3` (laut `audio/manifest.json`) oder lokale `audio_url`, im Service Worker gecacht | Clip |
| 2 | `audio_url` (https) im Vokabeleintrag oder `NEURAL_TTS_URL` aus `config.js`; Forvo-Button als „Original-Check" | Neural-URL |
| 3 | Browser-`speechSynthesis` (`nl-NL`), nur wenn nichts anderes existiert | TTS-Fallback |

Clips einmalig erzeugen und committen:
```bash
pip install edge-tts
python scripts/build_audio.py                 # Vokabeln + Szenarien → audio/*.mp3 + manifest.json
python scripts/build_audio.py --voice nl-NL-FennaNeural --force
```

## Sync-Design
- `localStorage` ist die Wahrheit; jede Änderung landet sofort lokal **und** in einer Outbox.
- Push im Hintergrund (Debounce, Retry mit Backoff), zusätzlich bei `online`, `visibilitychange` und Start; Pull beim Start.
- Konflikte: Reviews → höchste `reps` gewinnt, Logs werden vereinigt; Fortschritt → neueres `updated_at`, XP/Best = Maximum; Pläne → neueres `updated_at`, erledigte Aufgaben bleiben erledigt; eigene Vokabeln → neueres `updated_at`.
- Ohne `config.js` oder ohne Login bleibt alles lokal. Manueller JSON-Export/Import unter *Mehr → Backup*.

## Eigene Vokabeln
*Vokabeln → Import*: JSON-Array oder CSV mit Kopfzeile
`cefr,category,nl,de,ipa,example_nl,example_de,audio_url,cognate_hint` (Vorlage per Button). `category`: `Urlaub/Bestellen`, `Durchsagen`, `Podcast/Alltag`, `Schilder`.

## Tastatur
`Space`/`Enter` weiter · `1`–`4` Antwort/Bewertung · `A` Audio · `S` langsam · `H` Hinweis (50:50 / Buchstaben) · `T` Text zeigen · beim Tippen `Alt+A` / `Alt+H`.

## Updates ausrollen
Der Service Worker liefert zuerst aus dem Cache und lädt im Hintergrund nach – nach einem Deploy ist die neue Version nach dem zweiten Öffnen aktiv. Bei größeren Änderungen `VERSION` in `sw.js` erhöhen.

## Struktur
```
index.html  manifest.json  sw.js
css/style.css
js/ config.example.js storage.js supabase-sync.js audio.js srs.js planner.js exercises.js app.js
data/ vocab.json scenarios.json
supabase/schema.sql
scripts/build_audio.py
icons/ audio/
```
