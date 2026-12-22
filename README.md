# Organigramm-Generator

Ein **Zero-Install** Windows-Tool zur Erstellung von Organigrammen aus Excel-Dateien. Mitarbeiter-Kacheln mit Foto, Name, Position und Kontaktdaten können frei per Drag & Drop positioniert werden.

**Keine Installation erforderlich** – nutzt ausschließlich in Windows eingebaute Komponenten (PowerShell + .NET Framework).

## Features

- 📂 **Excel-Import**: Liest .xlsx-Dateien nativ (als ZIP/XML) – **Microsoft Excel wird nicht benötigt**
- 🖼️ **Mitarbeiter-Kacheln**: Runde Fotos (oder Initialen-Platzhalter), Name, Position, Telefon, E-Mail, Abteilung
- 🖱️ **Drag & Drop**: Kacheln frei auf der Arbeitsfläche positionieren
- 💾 **Positions-Speicherung**: Speichert die Anordnung als JSON für späteres Laden
- 📐 **Auto-Anordnung**: Nach Abteilungen gruppiert oder als Raster
- ⌨️ **Tastenkürzel**: Strg+O (öffnen), Strg+S (speichern), F5 (auto-anordnen)

## Voraussetzungen

- **Windows 10 oder Windows 11** (PowerShell 5.1+ ist bereits installiert)
- Das war's. Kein Python, kein Excel, keine weiteren Installationen.

## Schnellstart

1. Repository herunterladen oder klonen
2. Doppelklick auf **`start_orgchart.bat`**
3. Im Fenster auf **"Excel öffnen"** klicken und eine .xlsx-Datei auswählen

### Optional: Excel-Datei direkt übergeben

```batch
start_orgchart.bat "pfad\zu\mitarbeiter.xlsx"
```

Oder per Drag & Drop: Excel-Datei auf `start_orgchart.bat` ziehen.

### Beispieldaten erstellen

```batch
powershell -ExecutionPolicy Bypass -File create_sample_excel.ps1
```

Dies erstellt eine `beispieldaten.xlsx` mit 15 Beispiel-Mitarbeitern zum Ausprobieren.

## Excel-Format

Die Excel-Datei benötigt folgende Spalten (Groß-/Kleinschreibung egal, fuzzy Matching):

| Spalte | Pflicht | Beschreibung | Erkannte Varianten |
|--------|---------|--------------|-------------------|
| Vorname | ✅ | Vorname | Vorname, FirstName, Rufname |
| Nachname | ✅ | Nachname | Nachname, LastName, Name, Surname |
| Position | ✅ | Position/Rolle | Position, Stelle, Funktion, Titel |
| Telefon | ❌ | Telefonnummer | Telefon, Phone, Tel, Durchwahl |
| Email | ❌ | E-Mail-Adresse | Email, E-Mail, Mail |
| Bild | ❌ | Pfad zum Foto | Bild, Image, Foto, Picture |
| Abteilung | ❌ | Abteilung | Abteilung, Department, Team, Bereich |
| ID | ❌ | Mitarbeiter-ID | ID, Personalnummer, Nr |

### Beispiel

| ID | Vorname | Nachname | Position | Telefon | Email | Bild | Abteilung |
|----|---------|----------|----------|---------|-------|------|-----------|
| 1 | Max | Mustermann | Geschäftsführer | +49 123 456789 | max@firma.de | fotos/max.jpg | Geschäftsleitung |
| 2 | Anna | Schmidt | Personalchefin | +49 123 456790 | anna@firma.de | fotos/anna.jpg | Personal |

### Bilder

- Unterstützte Formate: JPG, PNG, GIF, BMP (alles was .NET/`System.Drawing` kann)
- Bilder werden automatisch **rund zugeschnitten** (Cover-Modus)
- Ohne Bild wird ein ** Platzhalter mit Initialen** angezeigt
- Relative Pfade werden relativ zur Excel-Datei aufgelöst

## Bedienung

### Datei öffnen
- Klick auf **"Excel öffnen"** oder `Strg+O`
- Oder: Excel-Datei beim Start als Parameter übergeben / auf die .bat ziehen

### Kacheln positionieren
- **Ziehen**: Kachel mit linker Maustaste anklicken und ziehen
- **Scrollen**: Mausrad zum vertikalen Scrollen
- Ungespeicherte Änderungen werden mit "● Ungespeichert" angezeigt

### Anordnen
- **"Auto-Anordnen"** oder `F5`: Gruppiert nach Abteilungen
- **"Raster anordnen"**: Gleichmäßiges 5-Spalten-Raster

### Speichern
- Klick auf **"Positionen speichern"** oder `Strg+S`
- Positionen werden in `<dateiname>.positions.json` gespeichert
- Beim nächsten Öffnen der gleichen Excel-Datei werden die Positionen automatisch geladen

## Projektstruktur

```
B-rokratos/
├── start_orgchart.bat          # Launcher (Doppelklick genügt)
├── orgchart.ps1                # Hauptprogramm (XLSX-Reader + GUI)
├── create_sample_excel.ps1     # Beispieldaten-Generator
├── README.md
└── .gitignore
```

## Wie es funktioniert (technisch)

- **XLSX-Reader**: Eine .xlsx-Datei ist ein ZIP-Archiv mit XML-Dateien. Das Skript liest `xl/sharedStrings.xml` (Textwerte) und `xl/worksheets/sheet1.xml` (Zelldaten) direkt über .NET `System.IO.Compression` und `System.Xml` – ganz ohne Excel oder externe Bibliotheken.
- **GUI**: Ein natives Windows-Fenster über `System.Windows.Forms` (Windows Forms). Die Kacheln sind `Panel`-Controls mit `PictureBox` (Foto) und `Label`-Controls (Text).
- **Drag & Drop**: Verfolgt die Mausposition bildschirmweit (`Control::MousePosition`), dadurch funktioniert das Ziehen auch über Kind-Controls hinweg.
- **Runde Bilder**: `System.Drawing` mit `GraphicsPath.AddEllipse` als Clipping-Region.

## Tastenkürzel

| Kürzel | Aktion |
|--------|--------|
| `Strg+O` | Excel-Datei öffnen |
| `Strg+S` | Positionen speichern |
| `F5` | Auto-Anordnung |

## Lizenz

MIT
