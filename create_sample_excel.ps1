<#
.SYNOPSIS
    Erstellt eine Beispiel-Excel-Datei mit Mitarbeiterdaten.

.DESCRIPTION
    Generiert "beispieldaten.xlsx" mit 15 Beispiel-Mitarbeitern.
    Benötigt keine Installation - nutzt nur .NET-Bordmittel.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File create_sample_excel.ps1
#>

Add-Type -AssemblyName System.IO.Compression.FileSystem

function New-SampleExcel {
    param([string]$OutputPath = "beispieldaten.xlsx")

    $employees = @(
        @("1", "Max", "Mustermann", "Geschäftsführer", "+49 123 456789", "max.mustermann@firma.de", "", "Geschäftsleitung"),
        @("2", "Anna", "Schmidt", "Personalchefin", "+49 123 456790", "anna.schmidt@firma.de", "", "Personal"),
        @("3", "Thomas", "Müller", "CTO", "+49 123 456791", "thomas.mueller@firma.de", "", "IT"),
        @("4", "Sarah", "Weber", "Lead Developer", "+49 123 456792", "sarah.weber@firma.de", "", "IT"),
        @("5", "Michael", "Fischer", "Senior Developer", "+49 123 456793", "michael.fischer@firma.de", "", "IT"),
        @("6", "Julia", "Wagner", "Developer", "+49 123 456794", "julia.wagner@firma.de", "", "IT"),
        @("7", "Daniel", "Becker", "Developer", "+49 123 456795", "daniel.becker@firma.de", "", "IT"),
        @("8", "Laura", "Hoffmann", "UX Designer", "+49 123 456796", "laura.hoffmann@firma.de", "", "Design"),
        @("9", "David", "Schulz", "UI Designer", "+49 123 456797", "david.schulz@firma.de", "", "Design"),
        @("10", "Emma", "Koch", "Marketing Managerin", "+49 123 456798", "emma.koch@firma.de", "", "Marketing"),
        @("11", "Lukas", "Richter", "Sales Manager", "+49 123 456799", "lukas.richter@firma.de", "", "Vertrieb"),
        @("12", "Mia", "Klein", "Sales Representative", "+49 123 456800", "mia.klein@firma.de", "", "Vertrieb"),
        @("13", "Felix", "Wolf", "Buchhalter", "+49 123 456801", "felix.wolf@firma.de", "", "Finanzen"),
        @("14", "Hannah", "Schröder", "Controllerin", "+49 123 456802", "hannah.schroeder@firma.de", "", "Finanzen"),
        @("15", "Jonas", "Neumann", "Office Manager", "+49 123 456803", "jonas.neumann@firma.de", "", "Verwaltung")
    )

    $headers = @("ID", "Vorname", "Nachname", "Position", "Telefon", "Email", "Bild", "Abteilung")

    # XML escapen
    function Escape-Xml { param([string]$s) return $s -replace "&", "&amp;" -replace "<", "&lt;" -replace ">", "&gt;" }

    # Shared Strings aufbauen
    $sharedStrings = New-Object System.Collections.Generic.List[string]
    $stringIndex = @{}
    function Get-StringIndex {
        param([string]$s)
        if (-not $stringIndex.ContainsKey($s)) {
            $stringIndex[$s] = $sharedStrings.Count
            $sharedStrings.Add($s)
        }
        return $stringIndex[$s]
    }

    # Zellen für eine Zeile bauen
    function ConvertTo-ColumnLetter {
        param([int]$Index)
        $letter = ""
        $idx = $Index + 1
        while ($idx -gt 0) {
            $rem = ($idx - 1) % 26
            $letter = [char](65 + $rem) + $letter
            $idx = [int](($idx - 1) / 26)
        }
        return $letter
    }

    $rowsXml = ""

    # Header-Zeile
    $rowNum = 1
    $cellsXml = ""
    for ($col = 0; $col -lt $headers.Count; $col++) {
        $colLetter = ConvertTo-ColumnLetter $col
        $sIdx = Get-StringIndex $headers[$col]
        $cellsXml += "<c r=`"$colLetter$rowNum`" t=`"s`" s=`"1`"><v>$sIdx</v></c>"
    }
    $rowsXml += "<row r=`"$rowNum`">$cellsXml</row>"

    # Daten-Zeilen
    $rowNum = 1
    foreach ($emp in $employees) {
        $rowNum++
        $cellsXml = ""
        for ($col = 0; $col -lt $emp.Count; $col++) {
            $colLetter = ConvertTo-ColumnLetter $col
            $value = $emp[$col]
            if ($value) {
                $sIdx = Get-StringIndex $value
                $cellsXml += "<c r=`"$colLetter$rowNum`" t=`"s`"><v>$sIdx</v></c>"
            }
        }
        $rowsXml += "<row r=`"$rowNum`">$cellsXml</row>"
    }

    # Shared Strings XML
    $ssXml = ""
    foreach ($s in $sharedStrings) {
        $ssXml += "<si><t xml:space=`"preserve`">$(Escape-Xml $s)</t></si>"
    }

    $sharedStringsXml = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="$($sharedStrings.Count)" uniqueCount="$($sharedStrings.Count)">$ssXml</sst>
"@

    $sheetXml = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols><col min="1" max="1" width="6" customWidth="1"/><col min="2" max="3" width="14" customWidth="1"/><col min="4" max="4" width="22" customWidth="1"/><col min="5" max="5" width="18" customWidth="1"/><col min="6" max="6" width="28" customWidth="1"/><col min="7" max="7" width="20" customWidth="1"/><col min="8" max="8" width="18" customWidth="1"/></cols>
<sheetData>$rowsXml</sheetData>
</worksheet>
"@

    $workbookXml = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="Mitarbeiter" sheetId="1" r:id="rId1"/></sheets>
</workbook>
"@

    $workbookRelsXml = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>
"@

    $rootRelsXml = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>
"@

    $contentTypesXml = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
</Types>
"@

    # ZIP erstellen
    if (Test-Path $OutputPath) { Remove-Item $OutputPath -Force }
    $zip = [System.IO.Compression.ZipFile]::Open($OutputPath, [System.IO.Compression.ZipArchiveMode]::Create)
    try {
        $entries = @{
            "[Content_Types].xml"        = $contentTypesXml
            "_rels/.rels"                = $rootRelsXml
            "xl/workbook.xml"            = $workbookXml
            "xl/_rels/workbook.xml.rels" = $workbookRelsXml
            "xl/worksheets/sheet1.xml"   = $sheetXml
            "xl/sharedStrings.xml"       = $sharedStringsXml
        }
        foreach ($name in $entries.Keys) {
            $entry = $zip.CreateEntry($name)
            $writer = New-Object System.IO.StreamWriter($entry.Open())
            try {
                $writer.Write($entries[$name])
            } finally {
                $writer.Close()
            }
        }
    } finally {
        $zip.Dispose()
    }

    Write-Host "Beispieldatei erstellt: $OutputPath" -ForegroundColor Green
    Write-Host "$($employees.Count) Mitarbeiter eingetragen."
}

New-SampleExcel
