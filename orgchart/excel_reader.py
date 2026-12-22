"""Excel reader for employee data."""

import os
from pathlib import Path
from typing import List, Optional

from openpyxl import load_workbook

from .models import Employee


COLUMN_MAPPING = {
    "id": ["id", "ID", "Id", "mitarbeiternummer", "personalnummer", "nr"],
    "first_name": ["vorname", "firstname", "first_name", "givenname", "rufname"],
    "last_name": ["nachname", "lastname", "last_name", "surname", "familienname", "name"],
    "position": ["position", "stelle", "funktion", "rolle", "jobtitel", "title", "abteilung_position"],
    "phone": ["telefon", "phone", "tel", "telephone", "telefonnummer", "durchwahl"],
    "email": ["email", "e-mail", "mail", "email_address"],
    "image_path": ["bild", "image", "foto", "photo", "bildpfad", "image_path", "picture"],
    "department": ["abteilung", "department", "bereich", "team", "costcenter"],
}


def _normalize_header(header: str) -> str:
    """Normalize a header string for comparison."""
    return str(header).strip().lower().replace("_", "").replace(" ", "")


def _find_all_columns(headers: List[str]) -> dict:
    """Find column indices for all fields, avoiding double-matching.

    Returns a dict mapping field names to column indices (or None).
    Processes fields in order of specificity to avoid generic names
    (like 'name') matching compound headers (like 'vorname').
    """
    normalized_headers = [_normalize_header(h) for h in headers]
    used_columns: set = set()
    result: dict = {}

    # Process fields in order: most specific first
    # Fields with more distinctive names go first
    field_priority = [
        "first_name",
        "last_name",
        "position",
        "email",
        "phone",
        "image_path",
        "department",
        "id",
    ]

    for field_name in field_priority:
        possible_names = COLUMN_MAPPING.get(field_name, [])
        normalized_names = [_normalize_header(n) for n in possible_names]
        col_idx = None

        # Pass 1: exact match on unused columns
        for name in normalized_names:
            for idx, header in enumerate(normalized_headers):
                if idx not in used_columns and header == name:
                    col_idx = idx
                    break
            if col_idx is not None:
                break

        # Pass 2: substring match on unused columns (min 4 chars, compound words)
        if col_idx is None:
            for name in normalized_names:
                if len(name) < 4:
                    continue
                for idx, header in enumerate(normalized_headers):
                    if idx not in used_columns and name in header and len(header) > len(name):
                        col_idx = idx
                        break
                if col_idx is not None:
                    break

        if col_idx is not None:
            used_columns.add(col_idx)
        result[field_name] = col_idx

    return result


def _get_cell_value(row: tuple, col_idx: Optional[int]) -> str:
    """Safely get a cell value from a row."""
    if col_idx is None or col_idx >= len(row):
        return ""
    value = row[col_idx]
    if value is None:
        return ""
    return str(value).strip()


def read_employees_from_excel(file_path: str) -> List[Employee]:
    """
    Read employee data from an Excel file.

    Expected columns (case-insensitive, fuzzy matching):
    - Vorname / FirstName
    - Nachname / LastName / Name
    - Position / Stelle / Funktion
    - Telefon / Phone (optional)
    - Email (optional)
    - Bild / Image / Foto (optional, path to image file)
    - Abteilung / Department (optional)
    - ID / Personalnummer (optional)

    Args:
        file_path: Path to the Excel file (.xlsx)

    Returns:
        List of Employee objects

    Raises:
        FileNotFoundError: If the file doesn't exist
        ValueError: If the file format is invalid or required columns are missing
    """
    path = Path(file_path)
    if not path.exists():
        raise FileNotFoundError(f"Datei nicht gefunden: {file_path}")

    if path.suffix.lower() not in (".xlsx", ".xlsm"):
        raise ValueError(f"Ungültiges Dateiformat. Erwartet: .xlsx oder .xlsm, erhalten: {path.suffix}")

    try:
        wb = load_workbook(filename=file_path, read_only=True, data_only=True)
    except Exception as e:
        raise ValueError(f"Fehler beim Öffnen der Excel-Datei: {e}")

    # Use the first worksheet
    ws = wb.worksheets[0]

    rows = list(ws.iter_rows(values_only=True))
    wb.close()

    if not rows:
        raise ValueError("Die Excel-Datei ist leer.")

    # First row is headers
    headers = [str(h) if h is not None else "" for h in rows[0]]

    # Find column indices for all fields at once (avoids double-matching)
    col_map = _find_all_columns(headers)

    # Validate required fields
    if col_map["first_name"] is None:
        raise ValueError(
            "Pflichtspalte 'Vorname' nicht gefunden. "
            "Erwartete Spalten: Vorname, Nachname, Position"
        )
    if col_map["last_name"] is None:
        raise ValueError(
            "Pflichtspalte 'Nachname' nicht gefunden. "
            "Erwartete Spalten: Vorname, Nachname, Position"
        )

    employees: List[Employee] = []
    base_dir = path.parent

    for row_idx, row in enumerate(rows[1:], start=2):
        # Skip empty rows
        if all(cell is None or str(cell).strip() == "" for cell in row):
            continue

        first_name = _get_cell_value(row, col_map["first_name"])
        last_name = _get_cell_value(row, col_map["last_name"])

        # Skip rows without name
        if not first_name and not last_name:
            continue

        position = _get_cell_value(row, col_map["position"])
        phone = _get_cell_value(row, col_map["phone"])
        email = _get_cell_value(row, col_map["email"])
        department = _get_cell_value(row, col_map["department"])
        image_path = _get_cell_value(row, col_map["image_path"])
        emp_id = _get_cell_value(row, col_map["id"])

        # Resolve relative image paths
        if image_path and not os.path.isabs(image_path):
            image_path = str(base_dir / image_path)

        # Generate ID if not provided
        if not emp_id:
            emp_id = f"emp_{row_idx}"

        employee = Employee(
            id=emp_id,
            first_name=first_name,
            last_name=last_name,
            position=position,
            phone=phone,
            email=email,
            image_path=image_path if image_path else None,
            department=department,
        )
        employees.append(employee)

    if not employees:
        raise ValueError("Keine Mitarbeiterdaten gefunden. Bitte prüfen Sie die Excel-Datei.")

    return employees


def get_excel_template_headers() -> List[str]:
    """Return the recommended column headers for the Excel template."""
    return [
        "ID",
        "Vorname",
        "Nachname",
        "Position",
        "Telefon",
        "Email",
        "Bild",
        "Abteilung",
    ]
