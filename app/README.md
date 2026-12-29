# Fantasy-Land erstellen

Werkzeug zum Erstellen von Fantasy-Ländern im Browser. Mobil zuerst (Touch), funktioniert auch mit Maus. Sprache: Deutsch. Keine Installation, keine Build-Schritte, keine Abhängigkeiten außer einer lokalen Kopie von Polybooljs.

## Starten

`index.html` direkt im Browser öffnen (oder das Verzeichnis statisch ausliefern, z. B. `python3 -m http.server` aus diesem Ordner).

## Bedienung

- **Karte**: Ein Finger verschiebt (im Auswahl-Werkzeug), zwei Finger zoomen/verschieben, Mausrad zoomt. „Alles anzeigen“ (⤢) passt die Karte ins Bild.
- **Werkzeuge unten**: Auswählen, Land (Küste umfahren), Teilen (Linie über ein Gebiet), Gebirge, Fluss, Stadt, Burg. Jedes Werkzeug zeigt seinen Hinweis unter der Kopfzeile.
- **Auswählen**: Objekt antippen. Anker verschieben, Kollision mit einer Kante fügt einen Anker hinzu, Doppelantippen entfernt ihn. Orte lassen sich verschieben.
- **Reiche**: Über „⚑ Reiche“ anlegen (Name + Farbe), einer obersten Provinz im Auswahl-Panel zuweisen. Untergebiete erben Reich und Farbe.
- **Ebenen**: Über „☰ Ebenen“ ausblenden (Auge) und sperren (Schloss).
- **Speichern**: automatisch im Browser (localStorage). Zusätzlich „Als Datei sichern“ und „Datei laden“ im Projekt-Menü (⋯).
- **Rückgängig/Wiederholen**: über die Pfeile in der Kopfzeile.

## Regeln im Datenmodell

- Land ist die Grundlage: Jede sichtbare Gebietsfläche wird gegen das Land geschnitten (`Land ∩ Kontur − Kinder`). Provinzen können nie über das Land hinausragen.
- Grenzen werden geteilt gespeichert: Ankerpunkte sind globale Objekte; Ringe referenzieren dieselben IDs. Zwei Nachbarn folgen damit exakt derselben Grenzlinie, beim Verschieben synchron.
- Ein Gebiet wird durch Teilen zum Container, die Teile werden seine Kinder: Jedes Gebiet hat genau einen Platz in der Hierarchie.
- Reiche nur auf obersten Provinzen; tiefere Ebenen erben.
- Orte, die durch Landänderungen ins Meer fallen, werden orange markiert, nie stillschweigend gelöscht.

## Code

- `js/geometry.js` – Chaikin-Glättung, Polygon-Teilung, Punkt-in-Polygon
- `js/model.js` – Datenmodell, effektive Flächen (Polybool), Reiche, Validierung
- `js/render.js` – Canvas-Zeichnung
- `js/app.js` – Werkzeuge, Eingabe, Undo, Speichern
- `js/vendor/polybool.min.js` – Boolesche Polygon-Operationen (Polybooljs, lokal)

## Tests

- `node tests/logik-tests.js` – Geometrie- und Modell-Logik (Teilen, Vererbung, gemeinsame Grenzen, Landschrumpfung, Serialisierung)
- Browser-Smoke-Tests (Playwright/Chromium) wurden während der Entwicklung genutzt; Ablauf dokumentiert im PR.
