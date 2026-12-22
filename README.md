# Organigramm-Generator

Ein Windows-Tool zur Erstellung von Organigrammen aus Excel-Dateien. Mitarbeiter-Kacheln mit Foto, Name, Position und Kontaktdaten können frei per Drag & Drop positioniert werden.

## Features

- 📂 **Excel-Import**: Liest Mitarbeiterdaten aus .xlsx-Dateien
- 🖼️ **Mitarbeiter-Kacheln**: Foto, Name, Position, Telefon, E-Mail, Abteilung
- 🖱️ **Drag & Drop**: Kacheln frei auf der Arbeitsfläche positionieren
- 💾 **Positions-Speicherung**: Speichert die Anordnung für späteres Laden
- 📐 **Auto-Anordnung**: Automatische Anordnung nach Abteilungen oder als Raster
- ⌨️ **Tastenkürzel**: Strg+O (öffnen), Strg+S (speichern), F5 (auto-anordnen)

## Schnellstart

### Voraussetzungen

- Windows 10/11
- [Python 3.10+](https://www.python.org/downloads/) (bei Installation "Add to PATH" aktivieren)

### Installation & Start

1. Repository klonen oder herunterladen
2. Doppelklick auf **`start_orgchart.bat`**
   - Beim ersten Start werden automatisch alle Abhängigkeiten installiert
   - Danach öffnet sich das Programmfenster

### Beispieldaten erstellen

```bash
python create_sample_excel.py
```

Dies erstellt eine `beispieldaten.xlsx` mit 15 Beispiel-Mitarbeitern.

## Excel-Format

Die Excel-Datei benötigt folgende Spalten (Groß-/Kleinschreibung egal):

| Spalte | Pflicht | Beschreibung |
|--------|---------|--------------|
| Vorname | ✅ | Vorname des Mitarbeiters |
| Nachname | ✅ | Nachname des Mitarbeiters |
| Position | ✅ | Position/Rolle im Unternehmen |
| Telefon | ❌ | Telefonnummer |
| Email | ❌ | E-Mail-Adresse |
| Bild | ❌ | Pfad zum Foto (relativ oder absolut) |
| Abteilung | ❌ | Abteilungszugehörigkeit |
| ID | ❌ | Eindeutige Mitarbeiter-ID |

### Beispiel

| ID | Vorname | Nachname | Position | Telefon | Email | Bild | Abteilung |
|----|---------|----------|----------|---------|-------|------|-----------|
| 1 | Max | Mustermann | Geschäftsführer | +49 123 456789 | max@firma.de | fotos/max.jpg | Geschäftsleitung |
| 2 | Anna | Schmidt | Personalchefin | +49 123 456790 | anna@firma.de | fotos/anna.jpg | Personal |

### Bilder

- Unterstützte Formate: JPG, PNG, GIF, BMP
- Bilder werden automatisch rund zugeschnitten
- Ohne Bild wird ein Platzhalter mit Initialen angezeigt
- Relative Pfade werden relativ zur Excel-Datei aufgelöst

## Bedienung

### Datei öffnen
- Klick auf **"📂 Excel öffnen"** oder `Strg+O`
- Excel-Datei mit Mitarbeiterdaten auswählen

### Kacheln positionieren
- **Ziehen**: Kachel mit linker Maustaste anklicken und ziehen
- **Scrollen**: Mausrad zum vertikalen Scrollen
- Die Position wird beim Ziehen automatisch gespeichert

### Anordnen
- **"🔄 Auto-Anordnen"** oder `F5`: Gruppiert nach Abteilungen
- **"📐 Raster anordnen"**: Gleichmäßiges 5-Spalten-Raster

### Speichern
- Klick auf **"💾 Position speichern"** oder `Strg+S`
- Positionen werden in `<dateiname>.positions.json` gespeichert
- Beim nächsten Öffnen der gleichen Excel-Datei werden die Positionen automatisch geladen

## Projektstruktur

```
B-rokratos/
├── main.py                  # Einstiegspunkt
├── start_orgchart.bat       # Windows-Starter
├── create_sample_excel.py   # Beispieldaten-Generator
├── requirements.txt         # Python-Abhängigkeiten
├── orgchart/
│   ├── __init__.py
│   ├── models.py            # Employee-Datenmodell
│   ├── excel_reader.py      # Excel-Import
│   └── org_chart_app.py     # GUI-Anwendung
└── README.md
```

## Technologien

- **Python 3.10+**
- **tkinter** – GUI-Framework (im Python-Standard enthalten)
- **openpyxl** – Excel-Dateien lesen/schreiben
- **Pillow** – Bildverarbeitung (runde Vorschauen)

## Tastenkürzel

| Kürzel | Aktion |
|--------|--------|
| `Strg+O` | Excel-Datei öffnen |
| `Strg+S` | Positionen speichern |
| `F5` | Auto-Anordnung |

## Lizenz

MIT
