"""Tests for the orgchart application."""

import os
import tempfile
import unittest
from pathlib import Path

from openpyxl import Workbook

from orgchart.excel_reader import read_employees_from_excel
from orgchart.models import Employee


class TestEmployee(unittest.TestCase):
    """Test the Employee data model."""

    def test_full_name(self):
        emp = Employee(id="1", first_name="Max", last_name="Mustermann", position="CEO")
        self.assertEqual(emp.full_name, "Max Mustermann")

    def test_display_name(self):
        emp = Employee(id="1", first_name="Max", last_name="Mustermann", position="CEO")
        self.assertEqual(emp.display_name, "Mustermann, Max")

    def test_to_dict_from_dict(self):
        emp = Employee(
            id="1",
            first_name="Max",
            last_name="Mustermann",
            position="CEO",
            phone="123",
            email="max@test.de",
            department="Management",
            x=100,
            y=200,
        )
        data = emp.to_dict()
        emp2 = Employee.from_dict(data)
        self.assertEqual(emp.id, emp2.id)
        self.assertEqual(emp.full_name, emp2.full_name)
        self.assertEqual(emp.x, emp2.x)
        self.assertEqual(emp.y, emp2.y)


class TestExcelReader(unittest.TestCase):
    """Test the Excel reader."""

    def setUp(self):
        """Create a temporary Excel file for testing."""
        self.temp_dir = tempfile.mkdtemp()
        self.test_file = os.path.join(self.temp_dir, "test.xlsx")
        self._create_test_excel()

    def tearDown(self):
        """Clean up temporary files."""
        import shutil
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    def _create_test_excel(self):
        """Create a test Excel file."""
        wb = Workbook()
        ws = wb.active

        # Headers
        headers = ["ID", "Vorname", "Nachname", "Position", "Telefon", "Email", "Bild", "Abteilung"]
        for col, header in enumerate(headers, start=1):
            ws.cell(row=1, column=col, value=header)

        # Data
        data = [
            ("1", "Max", "Mustermann", "CEO", "+49 123", "max@test.de", "", "Management"),
            ("2", "Anna", "Schmidt", "HR Lead", "+49 456", "anna@test.de", "", "HR"),
            ("3", "Tom", "Müller", "Developer", "", "tom@test.de", "", "IT"),
        ]
        for row_idx, row_data in enumerate(data, start=2):
            for col_idx, value in enumerate(row_data, start=1):
                ws.cell(row=row_idx, column=col_idx, value=value)

        wb.save(self.test_file)

    def test_read_employees(self):
        """Test reading employees from Excel."""
        employees = read_employees_from_excel(self.test_file)
        self.assertEqual(len(employees), 3)

        # Check first employee
        emp = employees[0]
        self.assertEqual(emp.first_name, "Max")
        self.assertEqual(emp.last_name, "Mustermann")
        self.assertEqual(emp.position, "CEO")
        self.assertEqual(emp.phone, "+49 123")
        self.assertEqual(emp.email, "max@test.de")
        self.assertEqual(emp.department, "Management")

    def test_read_employees_fuzzy_headers(self):
        """Test that fuzzy header matching works."""
        # Create file with different header names
        wb = Workbook()
        ws = wb.active
        ws.cell(row=1, column=1, value="FirstName")
        ws.cell(row=1, column=2, value="LastName")
        ws.cell(row=1, column=3, value="Title")
        ws.cell(row=2, column=1, value="John")
        ws.cell(row=2, column=2, value="Doe")
        ws.cell(row=2, column=3, value="Manager")

        fuzzy_file = os.path.join(self.temp_dir, "fuzzy.xlsx")
        wb.save(fuzzy_file)

        employees = read_employees_from_excel(fuzzy_file)
        self.assertEqual(len(employees), 1)
        self.assertEqual(employees[0].first_name, "John")
        self.assertEqual(employees[0].last_name, "Doe")

    def test_file_not_found(self):
        """Test that FileNotFoundError is raised for missing files."""
        with self.assertRaises(FileNotFoundError):
            read_employees_from_excel("/nonexistent/path/file.xlsx")

    def test_invalid_format(self):
        """Test that ValueError is raised for invalid file formats."""
        bad_file = os.path.join(self.temp_dir, "test.txt")
        Path(bad_file).touch()
        with self.assertRaises(ValueError):
            read_employees_from_excel(bad_file)

    def test_empty_rows_skipped(self):
        """Test that empty rows are skipped."""
        wb = Workbook()
        ws = wb.active
        ws.cell(row=1, column=1, value="Vorname")
        ws.cell(row=1, column=2, value="Nachname")
        ws.cell(row=1, column=3, value="Position")
        # Row 2 is empty
        ws.cell(row=3, column=1, value="Max")
        ws.cell(row=3, column=2, value="Mustermann")
        ws.cell(row=3, column=3, value="CEO")

        empty_file = os.path.join(self.temp_dir, "empty_rows.xlsx")
        wb.save(empty_file)

        employees = read_employees_from_excel(empty_file)
        self.assertEqual(len(employees), 1)
        self.assertEqual(employees[0].first_name, "Max")

    def test_missing_required_column(self):
        """Test that ValueError is raised when required columns are missing."""
        wb = Workbook()
        ws = wb.active
        ws.cell(row=1, column=1, value="Vorname")
        # Missing Nachname column
        ws.cell(row=2, column=1, value="Max")

        bad_file = os.path.join(self.temp_dir, "missing_col.xlsx")
        wb.save(bad_file)

        with self.assertRaises(ValueError) as ctx:
            read_employees_from_excel(bad_file)
        self.assertIn("Nachname", str(ctx.exception))


if __name__ == "__main__":
    unittest.main()
