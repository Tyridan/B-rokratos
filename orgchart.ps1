<#
.SYNOPSIS
    Organigramm-Generator - Zero-Install Version
    Erstellt ein Organigramm aus einer Excel-Datei mit frei verschiebbaren Kacheln.

.DESCRIPTION
    Benötigt KEINE Installation - nutzt nur in Windows eingebaute Komponenten:
    - PowerShell 5.1+ (ab Windows 10 dabei)
    - .NET Framework (System.Windows.Forms, System.Drawing, System.IO.Compression)
    
    Die Excel-Datei (.xlsx) wird nativ als ZIP-Archiv mit XML gelesen,
    Microsoft Excel wird NICHT benötigt.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File orgchart.ps1
    powershell -ExecutionPolicy Bypass -File orgchart.ps1 -ExcelPath "mitarbeiter.xlsx"
#>

param(
    [string]$ExcelPath = ""
)

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.IO.Compression.FileSystem
Add-Type -AssemblyName System.Xml

# ============================================
# Konfiguration
# ============================================
$script:CardWidth = 200
$script:CardHeight = 260
$script:ImageSize = 80
$script:HeaderHeight = 30

$script:ColorHeader = [System.Drawing.Color]::FromArgb(44, 62, 80)
$script:ColorCardBg = [System.Drawing.Color]::White
$script:ColorCanvasBg = [System.Drawing.Color]::FromArgb(236, 240, 241)
$script:ColorTextPrimary = [System.Drawing.Color]::FromArgb(44, 62, 80)
$script:ColorTextSecondary = [System.Drawing.Color]::FromArgb(127, 140, 141)
$script:ColorAccent = [System.Drawing.Color]::FromArgb(52, 152, 219)
$script:ColorBorder = [System.Drawing.Color]::FromArgb(189, 195, 199)

# ============================================
# XLSX Reader (nativ, ohne Excel)
# ============================================

function Convert-ColumnToIndex {
    param([string]$ColumnRef)
    $letters = $ColumnRef -replace '\d', ''
    $index = 0
    foreach ($char in $letters.ToUpper().ToCharArray()) {
        $index = $index * 26 + ([int]$char - 64)
    }
    return $index - 1
}

function Read-XlsxFile {
    param([string]$Path)

    if (-not (Test-Path $Path)) {
        throw "Datei nicht gefunden: $Path"
    }

    $extension = [System.IO.Path]::GetExtension($Path).ToLower()
    if ($extension -notin @('.xlsx', '.xlsm')) {
        throw "Ungültiges Dateiformat. Erwartet: .xlsx oder .xlsm"
    }

    $zip = [System.IO.Compression.ZipFile]::OpenRead($Path)
    try {
        # --- Shared Strings lesen ---
        $sharedStrings = @()
        $ssEntry = $zip.GetEntry("xl/sharedStrings.xml")
        if ($ssEntry) {
            $reader = New-Object System.IO.StreamReader($ssEntry.Open())
            try {
                $xml = New-Object System.Xml.XmlDocument
                $xml.Load($reader)
                $ns = New-Object System.Xml.XmlNamespaceManager($xml.NameTable)
                $ns.AddNamespace("x", "http://schemas.openxmlformats.org/spreadsheetml/2006/main")
                foreach ($si in $xml.SelectNodes("//x:sst/x:si", $ns)) {
                    $text = ""
                    foreach ($t in $si.SelectNodes(".//x:t", $ns)) {
                        $text += $t.InnerText
                    }
                    $sharedStrings += $text
                }
            } finally {
                $reader.Close()
            }
        }

        # --- Erstes Arbeitsblatt lesen ---
        $sheetEntry = $zip.GetEntry("xl/worksheets/sheet1.xml")
        if (-not $sheetEntry) {
            throw "Kein Arbeitsblatt in der Datei gefunden."
        }

        $reader = New-Object System.IO.StreamReader($sheetEntry.Open())
        try {
            $sheetXml = New-Object System.Xml.XmlDocument
            $sheetXml.Load($reader)
        } finally {
            $reader.Close()
        }

        $ns = New-Object System.Xml.XmlNamespaceManager($sheetXml.NameTable)
        $ns.AddNamespace("x", "http://schemas.openxmlformats.org/spreadsheetml/2006/main")

        # --- Zeilen parsen ---
        $rows = @()
        foreach ($row in $sheetXml.SelectNodes("//x:sheetData/x:row", $ns)) {
            $cells = @{}
            foreach ($c in $row.SelectNodes("x:c", $ns)) {
                $colIndex = Convert-ColumnToIndex $c.GetAttribute("r")
                $cellType = $c.GetAttribute("t")
                $value = ""

                if ($cellType -eq "s") {
                    $vNode = $c.SelectSingleNode("x:v", $ns)
                    if ($vNode) {
                        $idx = [int]$vNode.InnerText
                        if ($idx -lt $sharedStrings.Count) {
                            $value = $sharedStrings[$idx]
                        }
                    }
                } elseif ($cellType -eq "inlineStr") {
                    $tNode = $c.SelectSingleNode(".//x:t", $ns)
                    if ($tNode) { $value = $tNode.InnerText }
                } else {
                    $vNode = $c.SelectSingleNode("x:v", $ns)
                    if ($vNode) { $value = $vNode.InnerText }
                }

                $cells[$colIndex] = $value.Trim()
            }
            $rows += ,$cells
        }

        return $rows
    } finally {
        $zip.Dispose()
    }
}

# ============================================
# Spalten-Erkennung (Fuzzy Matching)
# ============================================

$script:ColumnMapping = @{
    id          = @("id", "mitarbeiternummer", "personalnummer", "nr")
    first_name  = @("vorname", "firstname", "givenname", "rufname")
    last_name   = @("nachname", "lastname", "surname", "familienname", "name")
    position    = @("position", "stelle", "funktion", "rolle", "jobtitel", "title")
    phone       = @("telefon", "phone", "tel", "telephone", "telefonnummer", "durchwahl")
    email       = @("email", "e-mail", "mail", "emailaddress")
    image_path  = @("bild", "image", "foto", "photo", "bildpfad", "picture")
    department  = @("abteilung", "department", "bereich", "team")
}

function Normalize-Header {
    param([string]$Header)
    return $Header.Trim().ToLower() -replace "_", "" -replace " ", "" -replace "-", ""
}

function Find-AllColumns {
    param([hashtable]$HeaderRow)

    $normalizedHeaders = @{}
    foreach ($key in $HeaderRow.Keys) {
        $normalizedHeaders[$key] = Normalize-Header $HeaderRow[$key]
    }

    $usedColumns = @{}
    $result = @{}

    # Priorität: spezifischste Felder zuerst
    $priority = @("first_name", "last_name", "position", "email", "phone", "image_path", "department", "id")

    foreach ($field in $priority) {
        $names = $script:ColumnMapping[$field]
        $colIndex = $null

        # Pass 1: Exakter Treffer
        foreach ($name in $names) {
            $normName = Normalize-Header $name
            foreach ($key in $normalizedHeaders.Keys) {
                if (-not $usedColumns.ContainsKey($key) -and $normalizedHeaders[$key] -eq $normName) {
                    $colIndex = $key
                    break
                }
            }
            if ($null -ne $colIndex) { break }
        }

        # Pass 2: Substring-Treffer (min. 4 Zeichen)
        if ($null -eq $colIndex) {
            foreach ($name in $names) {
                $normName = Normalize-Header $name
                if ($normName.Length -lt 4) { continue }
                foreach ($key in $normalizedHeaders.Keys) {
                    if (-not $usedColumns.ContainsKey($key) -and
                        $normalizedHeaders[$key].Contains($normName) -and
                        $normalizedHeaders[$key].Length -gt $normName.Length) {
                        $colIndex = $key
                        break
                    }
                }
                if ($null -ne $colIndex) { break }
            }
        }

        if ($null -ne $colIndex) {
            $usedColumns[$colIndex] = $true
        }
        $result[$field] = $colIndex
    }

    return $result
}

function Get-CellValue {
    param([hashtable]$Row, $ColIndex)
    if ($null -eq $ColIndex -or -not $Row.ContainsKey($ColIndex)) {
        return ""
    }
    return $Row[$ColIndex]
}

function Import-EmployeesFromExcel {
    param([string]$Path)

    $rows = Read-XlsxFile $Path
    if ($rows.Count -eq 0) {
        throw "Die Excel-Datei ist leer."
    }

    # Erste Zeile = Header
    $headerRow = $rows[0]
    $colMap = Find-AllColumns $headerRow

    if ($null -eq $colMap["first_name"]) {
        throw "Pflichtspalte 'Vorname' nicht gefunden."
    }
    if ($null -eq $colMap["last_name"]) {
        throw "Pflichtspalte 'Nachname' nicht gefunden."
    }

    $baseDir = Split-Path $Path -Parent
    $employees = @()
    $rowNum = 1

    foreach ($row in ($rows | Select-Object -Skip 1)) {
        $rowNum++
        $firstName = Get-CellValue $row $colMap["first_name"]
        $lastName = Get-CellValue $row $colMap["last_name"]

        if ([string]::IsNullOrWhiteSpace($firstName) -and [string]::IsNullOrWhiteSpace($lastName)) {
            continue
        }

        $imagePath = Get-CellValue $row $colMap["image_path"]
        if ($imagePath -and -not [System.IO.Path]::IsPathRooted($imagePath)) {
            $imagePath = Join-Path $baseDir $imagePath
        }

        $empId = Get-CellValue $row $colMap["id"]
        if ([string]::IsNullOrWhiteSpace($empId)) {
            $empId = "emp_$rowNum"
        }

        $employees += [PSCustomObject]@{
            Id         = $empId
            FirstName  = $firstName
            LastName   = $lastName
            Position   = Get-CellValue $row $colMap["position"]
            Phone      = Get-CellValue $row $colMap["phone"]
            Email      = Get-CellValue $row $colMap["email"]
            Department = Get-CellValue $row $colMap["department"]
            ImagePath  = $imagePath
            X          = 0
            Y          = 0
        }
    }

    if ($employees.Count -eq 0) {
        throw "Keine Mitarbeiterdaten gefunden."
    }

    return $employees
}

# ============================================
# Bild-Funktionen
# ============================================

function Get-CircularImage {
    param([string]$Path, [int]$Size)

    try {
        $img = [System.Drawing.Image]::FromFile($Path)
        $bmp = New-Object System.Drawing.Bitmap($Size, $Size)
        $graphics = [System.Drawing.Graphics]::FromImage($bmp)
        $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias

        $gpPath = New-Object System.Drawing.Drawing2D.GraphicsPath
        $gpPath.AddEllipse(0, 0, $Size - 1, $Size - 1)
        $graphics.SetClip($gpPath)

        # Bild proportional einpassen (Cover)
        $ratioX = $Size / $img.Width
        $ratioY = $Size / $img.Height
        $ratio = [Math]::Max($ratioX, $ratioY)
        $newWidth = [int]($img.Width * $ratio)
        $newHeight = [int]($img.Height * $ratio)
        $offsetX = ($Size - $newWidth) / 2
        $offsetY = ($Size - $newHeight) / 2

        $graphics.DrawImage($img, $offsetX, $offsetY, $newWidth, $newHeight)

        $graphics.Dispose()
        $img.Dispose()
        $gpPath.Dispose()
        return $bmp
    } catch {
        return $null
    }
}

function Get-PlaceholderImage {
    param([string]$Initials, [int]$Size)

    $bmp = New-Object System.Drawing.Bitmap($Size, $Size)
    $graphics = [System.Drawing.Graphics]::FromImage($bmp)
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $graphics.Clear([System.Drawing.Color]::Transparent)

    $brush = New-Object System.Drawing.SolidBrush($script:ColorAccent)
    $graphics.FillEllipse($brush, 0, 0, $Size - 1, $Size - 1)

    $font = New-Object System.Drawing.Font("Segoe UI", [int]($Size * 0.35), [System.Drawing.FontStyle]::Bold)
    $textBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
    $format = New-Object System.Drawing.StringFormat
    $format.Alignment = [System.Drawing.StringAlignment]::Center
    $format.LineAlignment = [System.Drawing.StringAlignment]::Center

    $rect = New-Object System.Drawing.RectangleF(0, 0, $Size, $Size)
    $graphics.DrawString($Initials, $font, $textBrush, $rect, $format)

    $graphics.Dispose()
    $brush.Dispose()
    $font.Dispose()
    $textBrush.Dispose()
    return $bmp
}

function Get-Initials {
    param($Employee)
    $first = if ($Employee.FirstName) { $Employee.FirstName.Substring(0, 1).ToUpper() } else { "" }
    $last = if ($Employee.LastName) { $Employee.LastName.Substring(0, 1).ToUpper() } else { "" }
    $initials = "$first$last"
    if ([string]::IsNullOrEmpty($initials)) { $initials = "?" }
    return $initials
}

# ============================================
# Drag & Drop (globale Maus-Verfolgung)
# ============================================

$script:dragCard = $null
$script:dragStartMouse = [System.Drawing.Point]::Empty
$script:dragStartCard = [System.Drawing.Point]::Empty
$script:dirty = $false
$script:employees = @()
$script:currentFile = ""
$script:cardControls = @{}

function Register-DragHandlers {
    param($Control, $Card)

    $Control.Add_MouseDown({
        param($sender, $e)
        if ($e.Button -eq [System.Windows.Forms.MouseButtons]::Left) {
            $script:dragCard = $Card
            $script:dragStartMouse = [System.Windows.Forms.Control]::MousePosition
            $script:dragStartCard = $Card.Location
            $Card.BringToFront()
            $Card.BorderStyle = [System.Windows.Forms.BorderStyle]::FixedSingle
        }
    }.GetNewClosure())

    $Control.Add_MouseMove({
        param($sender, $e)
        if ($null -ne $script:dragCard -and $e.Button -eq [System.Windows.Forms.MouseButtons]::Left) {
            $currentMouse = [System.Windows.Forms.Control]::MousePosition
            $dx = $currentMouse.X - $script:dragStartMouse.X
            $dy = $currentMouse.Y - $script:dragStartMouse.Y
            $newX = $script:dragStartCard.X + $dx
            $newY = $script:dragStartCard.Y + $dy
            if ($newX -lt 0) { $newX = 0 }
            if ($newY -lt 0) { $newY = 0 }
            $script:dragCard.Location = New-Object System.Drawing.Point($newX, $newY)
        }
    }.GetNewClosure())

    $Control.Add_MouseUp({
        param($sender, $e)
        if ($null -ne $script:dragCard) {
            $script:dragCard.BorderStyle = [System.Windows.Forms.BorderStyle]::None
            # Position im Employee-Objekt speichern
            $emp = $script:employees | Where-Object { $_.Id -eq $script:dragCard.Tag } | Select-Object -First 1
            if ($emp) {
                $emp.X = $script:dragCard.Location.X
                $emp.Y = $script:dragCard.Location.Y
            }
            $script:dragCard = $null
            $script:dirty = $true
            Update-StatusLabel
        }
    }.GetNewClosure())
}

function Register-DragHandlersRecursive {
    param($Control, $Card)
    Register-DragHandlers $Control $Card
    foreach ($child in $Control.Controls) {
        Register-DragHandlersRecursive $child $Card
    }
}

# ============================================
# UI Funktionen
# ============================================

function Update-StatusLabel {
    if ($script:dirty) {
        $script:statusLabel.Text = "● Ungespeichert"
        $script:statusLabel.ForeColor = [System.Drawing.Color]::FromArgb(241, 196, 15)
    } else {
        $script:statusLabel.Text = ""
    }
}

function New-EmployeeCard {
    param($Employee, $ParentPanel)

    $card = New-Object System.Windows.Forms.Panel
    $card.Width = $script:CardWidth
    $card.Height = $script:CardHeight
    $card.BackColor = $script:ColorCardBg
    $card.Location = New-Object System.Drawing.Point($Employee.X, $Employee.Y)
    $card.Tag = $Employee.Id
    $card.Cursor = [System.Windows.Forms.Cursors]::SizeAll

    # Rahmen
    $card.Paint.Add({
        param($sender, $e)
        $rect = New-Object System.Drawing.Rectangle(0, 0, $sender.Width - 1, $sender.Height - 1)
        $pen = New-Object System.Drawing.Pen($script:ColorBorder, 2)
        $e.Graphics.DrawRectangle($pen, $rect)
        $pen.Dispose()
    }.GetNewClosure())

    # --- Header mit Position ---
    $header = New-Object System.Windows.Forms.Panel
    $header.Dock = [System.Windows.Forms.DockStyle]::Top
    $header.Height = $script:HeaderHeight
    $header.BackColor = $script:ColorHeader
    $card.Controls.Add($header)

    $positionLabel = New-Object System.Windows.Forms.Label
    $positionLabel.Dock = [System.Windows.Forms.DockStyle]::Fill
    $positionLabel.Text = if ($Employee.Position) { $Employee.Position } else { "—" }
    $positionLabel.ForeColor = [System.Drawing.Color]::White
    $positionLabel.Font = New-Object System.Drawing.Font("Segoe UI", 9, [System.Drawing.FontStyle]::Bold)
    $positionLabel.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
    $header.Controls.Add($positionLabel)

    # --- Bild ---
    $pictureBox = New-Object System.Windows.Forms.PictureBox
    $pictureBox.Width = $script:ImageSize
    $pictureBox.Height = $script:ImageSize
    $pictureBox.Left = ($script:CardWidth - $script:ImageSize) / 2
    $pictureBox.Top = $script:HeaderHeight + 12
    $pictureBox.SizeMode = [System.Windows.Forms.PictureBoxSizeMode]::StretchImage
    $pictureBox.BackColor = [System.Drawing.Color]::Transparent

    $image = $null
    if ($Employee.ImagePath -and (Test-Path $Employee.ImagePath)) {
        $image = Get-CircularImage $Employee.ImagePath $script:ImageSize
    }
    if ($null -eq $image) {
        $image = Get-PlaceholderImage (Get-Initials $Employee) $script:ImageSize
    }
    $pictureBox.Image = $image
    $card.Controls.Add($pictureBox)

    # --- Name ---
    $nameLabel = New-Object System.Windows.Forms.Label
    $nameLabel.Width = $script:CardWidth - 20
    $nameLabel.Left = 10
    $nameLabel.Top = $pictureBox.Top + $script:ImageSize + 8
    $nameLabel.Height = 22
    $nameLabel.Text = "$($Employee.FirstName) $($Employee.LastName)".Trim()
    $nameLabel.ForeColor = $script:ColorTextPrimary
    $nameLabel.Font = New-Object System.Drawing.Font("Segoe UI", 11, [System.Drawing.FontStyle]::Bold)
    $nameLabel.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
    $card.Controls.Add($nameLabel)

    $currentTop = $nameLabel.Top + $nameLabel.Height + 2

    # --- Abteilung ---
    if ($Employee.Department) {
        $deptLabel = New-Object System.Windows.Forms.Label
        $deptLabel.Width = $script:CardWidth - 20
        $deptLabel.Left = 10
        $deptLabel.Top = $currentTop
        $deptLabel.Height = 16
        $deptLabel.Text = $Employee.Department
        $deptLabel.ForeColor = $script:ColorAccent
        $deptLabel.Font = New-Object System.Drawing.Font("Segoe UI", 8, [System.Drawing.FontStyle]::Italic)
        $deptLabel.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
        $card.Controls.Add($deptLabel)
        $currentTop += $deptLabel.Height + 2
    }

    # --- Trennlinie ---
    $separator = New-Object System.Windows.Forms.Panel
    $separator.Width = $script:CardWidth - 30
    $separator.Left = 15
    $separator.Top = $currentTop + 4
    $separator.Height = 1
    $separator.BackColor = $script:ColorBorder
    $card.Controls.Add($separator)
    $currentTop += 10

    # --- Telefon ---
    if ($Employee.Phone) {
        $phoneLabel = New-Object System.Windows.Forms.Label
        $phoneLabel.Width = $script:CardWidth - 20
        $phoneLabel.Left = 10
        $phoneLabel.Top = $currentTop
        $phoneLabel.Height = 16
        $phoneLabel.Text = "Tel: $($Employee.Phone)"
        $phoneLabel.ForeColor = $script:ColorTextSecondary
        $phoneLabel.Font = New-Object System.Drawing.Font("Segoe UI", 8)
        $phoneLabel.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
        $card.Controls.Add($phoneLabel)
        $currentTop += $phoneLabel.Height
    }

    # --- E-Mail ---
    if ($Employee.Email) {
        $emailLabel = New-Object System.Windows.Forms.Label
        $emailLabel.Width = $script:CardWidth - 20
        $emailLabel.Left = 10
        $emailLabel.Top = $currentTop
        $emailLabel.Height = 16
        $emailLabel.Text = $Employee.Email
        $emailLabel.ForeColor = $script:ColorTextSecondary
        $emailLabel.Font = New-Object System.Drawing.Font("Segoe UI", 8)
        $emailLabel.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
        $card.Controls.Add($emailLabel)
    }

    # Drag & Drop für Karte und alle Kinder registrieren
    Register-DragHandlersRecursive $card $card

    $ParentPanel.Controls.Add($card)
    $script:cardControls[$Employee.Id] = $card
    return $card
}

function Clear-Cards {
    foreach ($card in $script:cardControls.Values) {
        if ($null -ne $card -and -not $card.IsDisposed) {
            $card.Dispose()
        }
    }
    $script:cardControls = @{}
    # Nur Karten entfernen, Empty-Label behalten
    $toRemove = @()
    foreach ($ctrl in $script:canvasPanel.Controls) {
        if ($ctrl -is [System.Windows.Forms.Panel] -and $ctrl.Tag) {
            $toRemove += $ctrl
        }
    }
    foreach ($ctrl in $toRemove) {
        $script:canvasPanel.Controls.Remove($ctrl)
    }
    Update-EmptyLabelVisibility
}

function Update-EmptyLabelVisibility {
    if ($null -eq $script:emptyLabel -or $script:emptyLabel.IsDisposed) { return }
    $script:emptyLabel.Visible = ($script:employees.Count -eq 0)
}

function Show-Employees {
    Clear-Cards

    if ($script:employees.Count -eq 0) {
        Update-EmptyLabelVisibility
        return
    }

    $index = 0
    foreach ($emp in $script:employees) {
        # Standard-Position wenn noch nicht gesetzt
        if ($emp.X -eq 0 -and $emp.Y -eq 0) {
            $emp.X = 20 + ($index % 5) * ($script:CardWidth + 20)
            $emp.Y = 20 + [math]::Floor($index / 5) * ($script:CardHeight + 20)
        }
        New-EmployeeCard $emp $script:canvasPanel | Out-Null
        $index++
    }

    Update-EmptyLabelVisibility
    Update-CanvasSize
}

function Update-CanvasSize {
    if ($script:employees.Count -eq 0) { return }

    $maxX = ($script:employees | Measure-Object -Property X -Maximum).Maximum + $script:CardWidth + 60
    $maxY = ($script:employees | Measure-Object -Property Y -Maximum).Maximum + $script:CardHeight + 60

    $script:canvasPanel.Width = [Math]::Max($maxX, $script:scrollPanel.Width)
    $script:canvasPanel.Height = [Math]::Max($maxY, $script:scrollPanel.Height)
}

function Save-Positions {
    if (-not $script:currentFile -or $script:employees.Count -eq 0) {
        [System.Windows.Forms.MessageBox]::Show("Bitte laden Sie zuerst eine Excel-Datei.", "Hinweis", "OK", "Information")
        return
    }

    $posFile = [System.IO.Path]::ChangeExtension($script:currentFile, ".positions.json")
    $positions = @{}
    foreach ($emp in $script:employees) {
        $positions[$emp.Id] = @{ x = $emp.X; y = $emp.Y }
    }

    try {
        $positions | ConvertTo-Json | Set-Content -Path $posFile -Encoding UTF8
        $script:dirty = $false
        Update-StatusLabel
        [System.Windows.Forms.MessageBox]::Show("Positionen gespeichert in:`n$(Split-Path $posFile -Leaf)", "Gespeichert", "OK", "Information")
    } catch {
        [System.Windows.Forms.MessageBox]::Show("Fehler beim Speichern:`n$_", "Fehler", "OK", "Error")
    }
}

function Load-Positions {
    if (-not $script:currentFile) { return }

    $posFile = [System.IO.Path]::ChangeExtension($script:currentFile, ".positions.json")
    if (-not (Test-Path $posFile)) { return }

    try {
        $positions = Get-Content $posFile -Encoding UTF8 | ConvertFrom-Json -AsHashtable
        foreach ($emp in $script:employees) {
            if ($positions.ContainsKey($emp.Id)) {
                $emp.X = $positions[$emp.Id].x
                $emp.Y = $positions[$emp.Id].y
            }
        }
    } catch {
        # Positionen konnten nicht geladen werden - ignorieren
    }
}

function Open-ExcelFile {
    param([string]$Path = "")

    if ($script:dirty) {
        $result = [System.Windows.Forms.MessageBox]::Show(
            "Es gibt ungespeicherte Positionsänderungen. Wirklich fortfahren?",
            "Ungespeicherte Änderungen",
            "YesNo",
            "Warning"
        )
        if ($result -eq "No") { return }
    }

    if (-not $Path) {
        $dialog = New-Object System.Windows.Forms.OpenFileDialog
        $dialog.Title = "Excel-Datei auswählen"
        $dialog.Filter = "Excel-Dateien (*.xlsx;*.xlsm)|*.xlsx;*.xlsm|Alle Dateien (*.*)|*.*"
        if ($dialog.ShowDialog() -ne "OK") { return }
        $Path = $dialog.FileName
    }

    try {
        $script:employees = Import-EmployeesFromExcel $Path
        $script:currentFile = $Path
        $script:fileLabel.Text = Split-Path $Path -Leaf
        Load-Positions
        Show-Employees
        $script:dirty = $false
        Update-StatusLabel

        [System.Windows.Forms.MessageBox]::Show(
            "$($script:employees.Count) Mitarbeiter geladen.`n`nZiehen Sie die Kacheln mit der Maus an die gewünschte Position.",
            "Erfolg",
            "OK",
            "Information"
        )
    } catch {
        [System.Windows.Forms.MessageBox]::Show("Fehler beim Lesen der Datei:`n`n$_", "Fehler", "OK", "Error")
    }
}

function Invoke-AutoArrange {
    if ($script:employees.Count -eq 0) { return }

    # Nach Abteilung gruppieren
    $departments = $script:employees | Group-Object -Property Department
    $yOffset = 30

    foreach ($dept in $departments) {
        $xOffset = 30
        foreach ($emp in $dept.Group) {
            $emp.X = $xOffset
            $emp.Y = $yOffset
            if ($script:cardControls.ContainsKey($emp.Id)) {
                $script:cardControls[$emp.Id].Location = New-Object System.Drawing.Point($xOffset, $yOffset)
            }
            $xOffset += $script:CardWidth + 20
        }
        $yOffset += $script:CardHeight + 40
    }

    Update-CanvasSize
    $script:dirty = $true
    Update-StatusLabel
}

function Invoke-GridArrange {
    if ($script:employees.Count -eq 0) { return }

    $cols = 5
    $index = 0
    foreach ($emp in $script:employees) {
        $emp.X = 20 + ($index % $cols) * ($script:CardWidth + 20)
        $emp.Y = 20 + [math]::Floor($index / $cols) * ($script:CardHeight + 20)
        if ($script:cardControls.ContainsKey($emp.Id)) {
            $script:cardControls[$emp.Id].Location = New-Object System.Drawing.Point($emp.X, $emp.Y)
        }
        $index++
    }

    Update-CanvasSize
    $script:dirty = $true
    Update-StatusLabel
}

# ============================================
# Hauptfenster
# ============================================

function Show-OrgChartApp {
    $form = New-Object System.Windows.Forms.Form
    $form.Text = "Organigramm-Generator"
    $form.Width = 1400
    $form.Height = 900
    $form.MinimumSize = New-Object System.Drawing.Size(800, 600)
    $form.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
    $form.BackColor = $script:ColorCanvasBg
    $form.Font = New-Object System.Drawing.Font("Segoe UI", 9)

    # --- Toolbar ---
    $toolbar = New-Object System.Windows.Forms.Panel
    $toolbar.Dock = [System.Windows.Forms.DockStyle]::Top
    $toolbar.Height = 50
    $toolbar.BackColor = $script:ColorHeader
    $form.Controls.Add($toolbar)

    $btnOpen = New-Object System.Windows.Forms.Button
    $btnOpen.Text = "Excel öffnen"
    $btnOpen.Width = 130
    $btnOpen.Height = 32
    $btnOpen.Left = 10
    $btnOpen.Top = 9
    $btnOpen.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
    $btnOpen.BackColor = $script:ColorAccent
    $btnOpen.ForeColor = [System.Drawing.Color]::White
    $btnOpen.Font = New-Object System.Drawing.Font("Segoe UI", 9, [System.Drawing.FontStyle]::Bold)
    $btnOpen.Cursor = [System.Windows.Forms.Cursors]::Hand
    $btnOpen.Add_Click({ Open-ExcelFile })
    $toolbar.Controls.Add($btnOpen)

    $btnSave = New-Object System.Windows.Forms.Button
    $btnSave.Text = "Positionen speichern"
    $btnSave.Width = 160
    $btnSave.Height = 32
    $btnSave.Left = 150
    $btnSave.Top = 9
    $btnSave.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
    $btnSave.BackColor = [System.Drawing.Color]::FromArgb(39, 174, 96)
    $btnSave.ForeColor = [System.Drawing.Color]::White
    $btnSave.Cursor = [System.Windows.Forms.Cursors]::Hand
    $btnSave.Add_Click({ Save-Positions })
    $toolbar.Controls.Add($btnSave)

    $btnAuto = New-Object System.Windows.Forms.Button
    $btnAuto.Text = "Auto-Anordnen"
    $btnAuto.Width = 130
    $btnAuto.Height = 32
    $btnAuto.Left = 320
    $btnAuto.Top = 9
    $btnAuto.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
    $btnAuto.BackColor = [System.Drawing.Color]::FromArgb(142, 68, 173)
    $btnAuto.ForeColor = [System.Drawing.Color]::White
    $btnAuto.Cursor = [System.Windows.Forms.Cursors]::Hand
    $btnAuto.Add_Click({ Invoke-AutoArrange })
    $toolbar.Controls.Add($btnAuto)

    $btnGrid = New-Object System.Windows.Forms.Button
    $btnGrid.Text = "Raster anordnen"
    $btnGrid.Width = 130
    $btnGrid.Height = 32
    $btnGrid.Left = 460
    $btnGrid.Top = 9
    $btnGrid.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
    $btnGrid.BackColor = [System.Drawing.Color]::FromArgb(230, 126, 34)
    $btnGrid.ForeColor = [System.Drawing.Color]::White
    $btnGrid.Cursor = [System.Windows.Forms.Cursors]::Hand
    $btnGrid.Add_Click({ Invoke-GridArrange })
    $toolbar.Controls.Add($btnGrid)

    $script:statusLabel = New-Object System.Windows.Forms.Label
    $script:statusLabel.Width = 150
    $script:statusLabel.Height = 20
    $script:statusLabel.Left = $form.Width - 420
    $script:statusLabel.Top = 15
    $script:statusLabel.Anchor = [System.Windows.Forms.AnchorStyles]::Top -bor [System.Windows.Forms.AnchorStyles]::Right
    $script:statusLabel.ForeColor = [System.Drawing.Color]::FromArgb(241, 196, 15)
    $script:statusLabel.Font = New-Object System.Drawing.Font("Segoe UI", 9, [System.Drawing.FontStyle]::Bold)
    $script:statusLabel.TextAlign = [System.Drawing.ContentAlignment]::MiddleRight
    $toolbar.Controls.Add($script:statusLabel)

    $script:fileLabel = New-Object System.Windows.Forms.Label
    $script:fileLabel.Width = 200
    $script:fileLabel.Height = 20
    $script:fileLabel.Left = $form.Width - 260
    $script:fileLabel.Top = 15
    $script:fileLabel.Anchor = [System.Windows.Forms.AnchorStyles]::Top -bor [System.Windows.Forms.AnchorStyles]::Right
    $script:fileLabel.ForeColor = [System.Drawing.Color]::White
    $script:fileLabel.Text = "Keine Datei geladen"
    $script:fileLabel.TextAlign = [System.Drawing.ContentAlignment]::MiddleRight
    $toolbar.Controls.Add($script:fileLabel)

    # --- ScrollPanel mit Canvas ---
    $script:scrollPanel = New-Object System.Windows.Forms.Panel
    $script:scrollPanel.Dock = [System.Windows.Forms.DockStyle]::Fill
    $script:scrollPanel.AutoScroll = $true
    $script:scrollPanel.BackColor = $script:ColorCanvasBg
    $script:scrollPanel.Padding = New-Object System.Windows.Forms.Padding(5)
    $form.Controls.Add($script:scrollPanel)

    $script:canvasPanel = New-Object System.Windows.Forms.Panel
    $script:canvasPanel.Location = New-Object System.Drawing.Point(0, 0)
    $script:canvasPanel.Width = 5000
    $script:canvasPanel.Height = 5000
    $script:canvasPanel.BackColor = $script:ColorCanvasBg
    $script:scrollPanel.Controls.Add($script:canvasPanel)

    # Leerer Zustand
    $script:emptyLabel = New-Object System.Windows.Forms.Label
    $script:emptyLabel.Text = "Keine Daten geladen`n`nKlicken Sie auf 'Excel öffnen', um eine`nMitarbeiterdatei zu laden."
    $script:emptyLabel.ForeColor = $script:ColorTextSecondary
    $script:emptyLabel.Font = New-Object System.Drawing.Font("Segoe UI", 14)
    $script:emptyLabel.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
    $script:emptyLabel.Width = 400
    $script:emptyLabel.Height = 150
    $script:emptyLabel.Left = 100
    $script:emptyLabel.Top = 150
    $script:canvasPanel.Controls.Add($script:emptyLabel)

    # Mausrad-Scrolling
    $script:scrollPanel.Add_MouseWheel({
        param($sender, $e)
        $scroll = $script:scrollPanel
        $newY = $scroll.AutoScrollPosition.Y - [Math]::Sign($e.Delta) * 50
        $scroll.AutoScrollPosition = New-Object System.Drawing.Point(0, [Math]::Abs($newY))
    })

    # Tastenkürzel
    $form.KeyPreview = $true
    $form.Add_KeyDown({
        param($sender, $e)
        if ($e.Control -and $e.KeyCode -eq "O") { Open-ExcelFile; $e.Handled = $true }
        if ($e.Control -and $e.KeyCode -eq "S") { Save-Positions; $e.Handled = $true }
        if ($e.KeyCode -eq "F5") { Invoke-AutoArrange; $e.Handled = $true }
    })

    # Beim Schließen nach ungespeicherten Änderungen fragen
    $form.Add_FormClosing({
        param($sender, $e)
        if ($script:dirty) {
            $result = [System.Windows.Forms.MessageBox]::Show(
                "Es gibt ungespeicherte Positionsänderungen. Trotzdem schließen?",
                "Ungespeicherte Änderungen",
                "YesNo",
                "Warning"
            )
            if ($result -eq "No") { $e.Cancel = $true }
        }
    })

    # Wenn Excel-Pfad als Parameter übergeben wurde, direkt öffnen
    if ($ExcelPath -and (Test-Path $ExcelPath)) {
        $form.Add_Shown({
            param($sender, $e)
            Open-ExcelFile $ExcelPath
        })
    }

    [void]$form.ShowDialog()
    $form.Dispose()
}

# ============================================
# Einstiegspunkt
# ============================================

try {
    [System.Windows.Forms.Application]::EnableVisualStyles()
    [System.Windows.Forms.Application]::SetCompatibleTextRenderingDefault($false)
    Show-OrgChartApp
} catch {
    [System.Windows.Forms.MessageBox]::Show("Unerwarteter Fehler:`n$_", "Fehler", "OK", "Error")
    exit 1
}
