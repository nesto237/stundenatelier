# Stundenatelier – Lehrer-Stundenplan aus PDFs

**Live-Demo:** https://nesto237.github.io/stundenatelier/ · Demo-Zugang: Benutzername `mazlum`, Passwort `kop` (startet leer: einfach die drei Beispiel-PDFs aus `public/beispiele/` auf einmal auswählen)

Viele Schulen verschicken Stundenpläne als PDF: jede Woche eine neue Datei mit Vertretungen, Ausfällen
und Raumänderungen. Auf dem Handy sind diese PDFs kaum lesbar. Stundenatelier liest die PDFs im Browser aus
und zeigt jede Woche als farbiges Stundenraster mit Tagesansicht und Hinweis auf die nächste Stunde. Änderungen
gegenüber der Vorwoche werden automatisch hervorgehoben.

## Funktionen
- **PDF-Import** (auch mehrere Dateien und mehrseitige PDFs). Erkannt werden Kalenderwoche, Lehrkraft,
  Stundenraster, Fach, Klasse, Raum, Pausenaufsichten und Hinweise.
- **Automatische Einordnung** jeder Zelle: Unterricht, Vertretung, Entfall, Raumänderung, Klausur, Termin, Ausflug.
- **Woche:** farbiges Raster, laufende Stunde markiert, Änderungen rot umrandet.
- **Heute:** Tagesablauf mit Doppelstunden, Freistunden und Countdown („noch 30 Min.“).
- **Änderungen:** Liste aller Sonderfälle und Vergleich mit der Vorwoche, Eintrag für Eintrag.
- **Bearbeiten:** Einträge ändern, ergänzen oder löschen. Kalender-Export (.ics), Original-PDF-Vorschau.
- **Installierbar (PWA):** auf dem iPhone über Safari → Teilen → „Zum Home-Bildschirm“, mit Vollbild und Offline-Modus.
- **Konten & Cloud:** Supabase (Postgres, Storage, Auth) mit Row Level Security. Jede Person sieht nur ihre eigenen Wochen.
  Ohne Konto gibt es einen anonymen Gastzugang. Offline arbeitet die App mit der lokalen Kopie (IndexedDB) weiter.

## Technik
React 19 · Vite · pdf.js (Text- und Positionsanalyse im Browser, kein Server nötig) · Supabase · Service Worker ·
GitHub Actions → GitHub Pages.

| Datei | Inhalt |
|---|---|
| `src/parser.js` | Rastererkennung: Wochentag-Spalten, Stundenzeilen, Zellen → strukturierte Einträge |
| `src/store.js` | IndexedDB (offline) + Supabase-Abgleich, Anmeldung |
| `src/main.jsx` | Oberfläche (Woche, Heute, Änderungen, PDFs) |
| `supabase/migrations/` | Tabelle `stundenplan_weeks`, Storage-Bucket, RLS-Regeln |
| `tools/beispiel_pdfs.py` | erzeugt die drei fiktiven Beispiel-PDFs (KW 49–51) |
| `tools/test-parser.mjs` | prüft den Parser an den Beispiel-PDFs (`npm test`) |
| `tools/seed-demo-account.mjs` | legt ein Demo-Konto an (mit `--leer` ohne Daten) oder befüllt es |

## Entwickeln
```bash
npm install
npm run dev            # lokal starten
npm test               # Parser-Tests
npm run build          # PWA-Build für GitHub Pages (dist/)
npm run build:artifact # Einzeldatei-Vorschau (dist-artifact/)
npm run pdfs           # Beispiel-PDFs neu erzeugen und testen
```

Schule, Lehrkräfte und Stundenpläne in den Beispiel-PDFs sind frei erfunden.
