# Fliesen-Editor

Bilder und Zitate für bedruckte Fliesen gestalten und als PNG in Druckauflösung (1270 dpi) laden.
Eine statische Seite: HTML, CSS und JavaScript-Module, ohne Build und ohne Abhängigkeiten.

## Benutzen

- **Bild:** hochladen, einfügen oder hineinziehen. Fliesen an allen vier Seiten anfügen, bis 6 × 6.
  Ein freier Text lässt sich darauf ziehen und gestalten.
- **Laden:** jede Fliese einzeln (mehrere als ZIP) oder alles als ein durchgehendes Bild.
- **Zitat:** Text in Markdown. `**fett**`, `*kursiv*`, `~~durchgestrichen~~`, `#` und `##` für größere Zeilen.
- **`?mode=plasticfolk`** an der Adresse zeigt alle fertigen Embleme und die schmale Systemschrift.
- **Verschieben:** ziehen oder Pfeiltasten. **Skalieren:** Griff, zwei Finger, `+` und `-` oder der Regler.
- **Tasten:** `Strg/Cmd+Z` rückgängig, `Strg/Cmd+S` Druckdatei laden, im Text `Strg/Cmd+B` und `Strg/Cmd+I`.

## Wo die Daten liegen

Projekte und Bilder liegen nur in diesem Browser (IndexedDB). Safari kann sie löschen, wenn die Seite
sieben Tage nicht besucht wird. **Sichern** legt alles in eine Datei, **Einlesen** holt es zurück und
nimmt auch den Export aus dem Plasticfolk-Druckeditor. Google-Schriften lädt der
Browser bei Google, auch Roboto und Nunito, mit denen ein neues Zitat beginnt.

## Lokal starten

```bash
python3 -m http.server 4321
```

Dann `http://localhost:4321` öffnen. Ein Doppelklick auf `index.html` reicht nicht, weil Browser
Module nicht von `file://` laden.

## Tests

```bash
node --test
```

## GitHub Pages

*Settings → Pages → Deploy from a branch*, Branch `main`, Ordner `/ (root)`.

## Aufbau

| Datei | Inhalt |
| --- | --- |
| `js/layout.js` | Maße, Raster, Markdown, Textsatz, Prüfung beim Einlesen |
| `js/draw.js` | zeichnet Bühne, Vorschaubilder und Druckdateien |
| `js/app.js` | Projekte, Bühne, Einstellungen |
| `js/controls.js` | Regler, Felder, Farben |
| `js/files.js` | PNG-Auflösung, ZIP |
| `js/fonts.js`, `js/store.js` | Google Fonts, IndexedDB |
| `js/emblems.js`, `js/icons.js` | Embleme, Zeichen (Lucide, ISC) |

Die Embleme zeigen Zeichen, die ihren Rechteinhabern gehören. Quellen stehen in `js/emblems.js`.
LEGO® ist eine Marke der LEGO Gruppe, die dieses Projekt weder sponsert noch unterstützt.
