# Oefenen – Niederländisch für den Alltag

Eine App, mit der du Niederländisch **von Grund auf** lernst: ein Kurs mit 36 Einheiten (Aussprache bis E-Mails, komplett A1 → A2 mit allen Grammatikthemen), über 700 Wörter, 18 Alltags-Szenarien (Bestellen, Durchsagen, Schilder, Podcasts), Sprech-, Satzbau- und Falsche-Freunde-Übungen, Statistik und Einstufungstest. Hören geht wahlweise **normal oder langsam**. Sie läuft im Browser, lässt sich installieren und funktioniert offline.

**Du brauchst nur Schritt 1 und 2.** Schritt 3 (Sync) und 4 (bessere Stimme) sind optional.

---

## Schritt 1 – Dateien auf GitHub hochladen (ca. 2 Min.)

1. Auf github.com einloggen → oben rechts **+** → **New repository**.
2. Name z. B. `oefenen`, **Public** wählen → **Create repository**.
3. Auf der neuen Seite **uploading an existing file** anklicken.
4. Den **Inhalt** des entpackten Ordners `nl-app` in das Fenster ziehen (nicht den Ordner selbst – `index.html` muss ganz oben im Repo liegen).
5. Unten **Commit changes** klicken.

## Schritt 2 – Webseite einschalten (ca. 1 Min.)

1. Im Repo: **Settings** → links **Pages**.
2. Bei *Branch* **main** und **/ (root)** wählen → **Save**.
3. Nach 1–2 Minuten steht oben die Adresse: `https://DEIN-NAME.github.io/oefenen/`
4. Adresse öffnen – fertig, die App läuft.

**Installieren:** Android/Chrome: Menü ⋮ → *App installieren*. Windows (Chrome/Edge): Symbol rechts in der Adressleiste oder Menü → *App installieren*. Alternativ: App öffnen → **Mehr** → *App installieren*.

---

## Schritt 3 – Lernstand zwischen Geräten synchronisieren (optional, ca. 5 Min.)

Ohne diesen Schritt wird alles nur auf diesem Gerät gespeichert. Mit Sync hast du denselben Stand auf Handy und PC.

**3a. Konto und Datenbank anlegen**
1. Auf supabase.com kostenlos registrieren → **New project** (Name und Passwort frei wählen, Region z. B. Frankfurt).
2. Warten, bis das Projekt bereit ist.
3. Links **SQL Editor** → **New query**.
4. Den ganzen Inhalt der Datei `supabase/schema.sql` einfügen → **Run**. Meldung „Success" = erledigt.

**3b. Login-Link erlauben**
1. Links **Authentication** → **URL Configuration**.
2. Bei **Site URL** deine Seiten-Adresse eintragen (`https://DEIN-NAME.github.io/oefenen/`).
3. Unter **Redirect URLs** dieselbe Adresse hinzufügen → **Save**.

**3c. Schlüssel in die App eintragen**
1. In Supabase: **Project Settings** → **API**. Dort stehen **Project URL** und **anon public key**.
2. In deinem GitHub-Repo die Datei `js/config.example.js` öffnen → Stift-Symbol → Inhalt kopieren.
3. **Add file → Create new file**, Name `js/config.js`, Inhalt einfügen, die zwei Werte ersetzen → **Commit**.
4. Wichtig: nur den **anon**-Schlüssel verwenden, **nie** den `service_role`-Schlüssel.

**3d. Einloggen**
App öffnen → **Mehr** → E-Mail eingeben → **Magic-Link senden** → Link in der Mail anklicken. Oben rechts steht danach „sync ✓". Ab jetzt läuft alles automatisch im Hintergrund.

---

## Schritt 4 – Bessere Stimme statt Computerstimme (optional, ca. 5 Min.)

Die App spielt zuerst fertige Audio-Dateien ab. Gibt es keine, nimmt sie die Browser-Stimme (wird in der App als „TTS-Fallback" angezeigt). Dateien erzeugst du einmalig am Computer:

1. Python installieren (python.org), dann im Ordner der App ein Terminal öffnen.
2. `pip install edge-tts`
3. `python scripts/build_audio.py`
4. Es entsteht der Ordner `audio/` mit vielen `.mp3`-Dateien und einer `manifest.json`. Diesen Ordner ins GitHub-Repo hochladen (wie in Schritt 1).

Andere Stimme: `python scripts/build_audio.py --voice nl-NL-FennaNeural --force` (Liste: `--list-voices`).

**Langsame Variante:** `python scripts/build_audio.py --slow` erzeugt zusätzlich `*.slow.mp3`. Ohne diese Dateien spielt die App normale Clips mit 70 % Tempo ab.

Beispielsätze zusätzlich vertonen: `--examples`.

---

## Bedienung in Kürze

- **Kurs** (empfohlen für Anfänger): Einheit für Einheit – Lektion lesen → Wörter lernen → Üben → Test (ab 75 % geschafft). Beim **Einstufungstest** (Kurs → Einstufungstest) startest du an der richtigen Stelle.
- **Heute**: Dein Tagesplan mit Kurs-Schritt, Wiederholungen, Szenario und Drill (kurz / normal / ausführlich). Unerledigtes wird übernommen.
- **Hören**: ▶ Anhören spielt im bevorzugten Tempo, ▶ Langsam immer langsam. Das Standard-Tempo stellst du unter *Mehr → Einstellungen* ein.
- **Übungsarten**: Auswahl, Tippen (mit Hinweisen zu ij, ui, eu, oe, sch), Satz bauen, Lückentext, Übersetzen, Falsche Freunde, Nachsprechen (Mikrofon, je nach Browser), schwache Wörter.
- **Statistik**: Tagesbalken, Wochen-Kalender, schwierigste Wörter.
- **Erinnerung**: Einstellungen → Erinnerung. Achtung: Die Mitteilung kommt nur, solange die App offen ist (Browser-Einschränkung, kein Hintergrund-Push).
- **Tasten**: Leertaste/Enter = weiter, 1–4 = Antwort, A = anhören, S = langsam, H = Hinweis.
- **Neue Version**: Gibt es ein Update, erscheint oben „Neue Version" – einmal anklicken.

## Wenn etwas nicht klappt

| Problem | Lösung |
|---|---|
| Seite zeigt 404 | `index.html` muss direkt im Repo liegen, nicht in einem Unterordner. Pages braucht 1–2 Min. |
| Nach Update sieht man noch die alte Version | App einmal schließen und neu öffnen (zweites Laden zeigt die neue Version). |
| Magic-Link führt ins Leere | Schritt 3b prüfen: die Adresse muss exakt stimmen (mit `https://` und `/` am Ende). |
| Oben steht „Sync-Fehler" | `schema.sql` (3a) ausgeführt? Werte in `js/config.js` richtig? Fehlertext erscheint beim Darüberfahren mit der Maus. |
| Nur Computerstimme | Normal ohne Schritt 4. |
| Lernstand weg (Handy-Daten gelöscht) | Mit Sync: einfach neu einloggen. Ohne: **Mehr → Backup importieren**. Mach ab und zu ein Backup. |

## Für Technikfans

- Lokal testen: `python3 -m http.server 8080` → http://localhost:8080
- Lernstand liegt zuerst lokal, Änderungen werden per Outbox mit Retry nach Supabase gepusht. Konflikte: höchste Wiederholungszahl gewinnt, Logs werden zusammengeführt, XP = Maximum.
- Neue Version ausrollen: `VERSION` in `sw.js` erhöhen.
- Struktur: `index.html`, `sw.js`, `manifest.json`, `css/`, `js/`, `data/` (Vokabeln, Szenarien), `supabase/schema.sql`, `scripts/build_audio.py`.

---

## Eindeutige App-ID (keine Konflikte mit anderen GitHub-Pages-Seiten)

Alle Seiten unter `NAME.github.io` teilen sich Speicher des Browsers. Deshalb haben alle Schlüssel der App das Präfix `oefenen-nl-k7q2m9` (Speicher, Cache, Manifest-`id`, Login-Speicher). Zwei Apps stören sich so nicht. Wenn du die App **kopierst** und parallel betreibst, ändere die ID an drei Stellen identisch: `js/appid.js`, `sw.js` (oben), `manifest.json` (`id`).

## Tests und Updates

- Tests (Node 20+): `npm test` – prüft Lernalgorithmus, Sync-Zusammenführung und Datenqualität.
- Nach Änderungen an Dateien in `sw.js` die Zahl `BUILD` erhöhen, damit Geräte das Update erkennen.
- Der Supabase-Client liegt lokal in `js/vendor-supabase.js` (funktioniert offline, kein CDN nötig).
