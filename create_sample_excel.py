"""Script to create a sample Excel file with employee data for testing."""

from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter


def create_sample_excel(output_path: str = "beispieldaten.xlsx") -> None:
    """Create a sample Excel file with employee data."""
    wb = Workbook()
    ws = wb.active
    ws.title = "Mitarbeiter"

    # Headers
    headers = ["ID", "Vorname", "Nachname", "Position", "Telefon", "Email", "Bild", "Abteilung"]

    # Header styling
    header_fill = PatternFill(start_color="2C3E50", end_color="2C3E50", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True, size=11)

    for col, header in enumerate(headers, start=1):
        cell = ws.cell(row=1, column=col, value=header)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center")

    # Sample data
    employees = [
        ("1", "Max", "Mustermann", "Geschäftsführer", "+49 123 456789", "max.mustermann@firma.de", "", "Geschäftsleitung"),
        ("2", "Anna", "Schmidt", "Personalchefin", "+49 123 456790", "anna.schmidt@firma.de", "", "Personal"),
        ("3", "Thomas", "Müller", "CTO", "+49 123 456791", "thomas.mueller@firma.de", "", "IT"),
        ("4", "Sarah", "Weber", "Lead Developer", "+49 123 456792", "sarah.weber@firma.de", "", "IT"),
        ("5", "Michael", "Fischer", "Senior Developer", "+49 123 456793", "michael.fischer@firma.de", "", "IT"),
        ("6", "Julia", "Wagner", "Developer", "+49 123 456794", "julia.wagner@firma.de", "", "IT"),
        ("7", "Daniel", "Becker", "Developer", "+49 123 456795", "daniel.becker@firma.de", "", "IT"),
        ("8", "Laura", "Hoffmann", "UX Designer", "+49 123 456796", "laura.hoffmann@firma.de", "", "Design"),
        ("9", "David", "Schulz", "UI Designer", "+49 123 456797", "david.schulz@firma.de", "", "Design"),
        ("10", "Emma", "Koch", "Marketing Managerin", "+49 123 456798", "emma.koch@firma.de", "", "Marketing"),
        ("11", "Lukas", "Richter", "Sales Manager", "+49 123 456799", "lukas.richter@firma.de", "", "Vertrieb"),
        ("12", "Mia", "Klein", "Sales Representative", "+49 123 456800", "mia.klein@firma.de", "", "Vertrieb"),
        ("13", "Felix", "Wolf", "Buchhalter", "+49 123 456801", "felix.wolf@firma.de", "", "Finanzen"),
        ("14", "Hannah", "Schröder", "Controllerin", "+49 123 456802", "hannah.schroeder@firma.de", "", "Finanzen"),
        ("15", " Jonas", "Neumann", "Office Manager", "+49 123 456803", "jonas.neumann@firma.de", "", "Verwaltung"),
    ]

    for row_idx, emp in enumerate(employees, start=2):
        for col_idx, value in enumerate(emp, start=1):
            cell = ws.cell(row=row_idx, column=col_idx, value=value)
            cell.alignment = Alignment(vertical="center")

            # Alternate row colors
            if row_idx % 2 == 0:
                cell.fill = PatternFill(start_color="F2F2F2", end_color="F2F2F2", fill_type="solid")

    # Column widths
    column_widths = [6, 12, 14, 22, 18, 28, 20, 18]
    for col, width in enumerate(column_widths, start=1):
        ws.column_dimensions[get_column_letter(col)].width = width

    # Row height for header
    ws.row_dimensions[1].height = 25

    # Freeze header row
    ws.freeze_panes = "A2"

    wb.save(output_path)
    print(f"Beispieldatei erstellt: {output_path}")
    print(f"{len(employees)} Mitarbeiter eingetragen.")


if __name__ == "__main__":
    create_sample_excel()
