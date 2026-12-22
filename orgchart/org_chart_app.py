"""Main GUI application for the org chart tool."""

import json
import os
import tkinter as tk
from pathlib import Path
from tkinter import filedialog, messagebox, ttk
from typing import Dict, List, Optional, Tuple

from PIL import Image, ImageDraw, ImageTk

from .excel_reader import read_employees_from_excel
from .models import Employee


CARD_WIDTH = 200
CARD_HEIGHT = 280
CARD_PADDING = 10
IMAGE_SIZE = 80
HEADER_HEIGHT = 30

COLOR_HEADER = "#2C3E50"
COLOR_HEADER_TEXT = "#FFFFFF"
COLOR_CARD_BG = "#FFFFFF"
COLOR_CARD_BORDER = "#BDC3C7"
COLOR_CANVAS_BG = "#ECF0F1"
COLOR_TEXT_PRIMARY = "#2C3E50"
COLOR_TEXT_SECONDARY = "#7F8C8D"
COLOR_ACCENT = "#3498DB"


class EmployeeCard(tk.Frame):
    """A draggable card representing an employee."""

    def __init__(
        self,
        parent: tk.Widget,
        employee: Employee,
        app: "OrgChartApp",
        **kwargs,
    ):
        super().__init__(
            parent,
            bg=COLOR_CARD_BG,
            bd=2,
            relief=tk.RIDGE,
            width=CARD_WIDTH,
            height=CARD_HEIGHT,
            **kwargs,
        )
        self.employee = employee
        self.app = app
        self._drag_start_x = 0
        self._drag_start_y = 0
        self._photo_image: Optional[ImageTk.PhotoImage] = None

        self.pack_propagate(False)
        self._build_ui()
        self._bind_drag()

    def _build_ui(self) -> None:
        """Build the card UI."""
        # Header with position
        header = tk.Frame(self, bg=COLOR_HEADER, height=HEADER_HEIGHT)
        header.pack(fill=tk.X)
        header.pack_propagate(False)

        position_label = tk.Label(
            header,
            text=self.employee.position or "—",
            bg=COLOR_HEADER,
            fg=COLOR_HEADER_TEXT,
            font=("Segoe UI", 9, "bold"),
            anchor="center",
        )
        position_label.pack(expand=True, fill=tk.BOTH)

        # Content area
        content = tk.Frame(self, bg=COLOR_CARD_BG)
        content.pack(expand=True, fill=tk.BOTH, padx=CARD_PADDING, pady=CARD_PADDING)

        # Image
        image_frame = tk.Frame(content, bg=COLOR_CARD_BG, width=IMAGE_SIZE, height=IMAGE_SIZE)
        image_frame.pack(pady=(0, 8))
        image_frame.pack_propagate(False)

        self._load_image(image_frame)

        # Name
        name_label = tk.Label(
            content,
            text=self.employee.full_name,
            bg=COLOR_CARD_BG,
            fg=COLOR_TEXT_PRIMARY,
            font=("Segoe UI", 11, "bold"),
            wraplength=CARD_WIDTH - 2 * CARD_PADDING,
            justify="center",
        )
        name_label.pack(pady=(0, 4))

        # Department (if available)
        if self.employee.department:
            dept_label = tk.Label(
                content,
                text=self.employee.department,
                bg=COLOR_CARD_BG,
                fg=COLOR_ACCENT,
                font=("Segoe UI", 8, "italic"),
                wraplength=CARD_WIDTH - 2 * CARD_PADDING,
            )
            dept_label.pack(pady=(0, 4))

        # Separator
        sep = tk.Frame(content, bg=COLOR_CARD_BORDER, height=1)
        sep.pack(fill=tk.X, pady=4)

        # Contact info
        info_frame = tk.Frame(content, bg=COLOR_CARD_BG)
        info_frame.pack(fill=tk.X)

        if self.employee.phone:
            phone_label = tk.Label(
                info_frame,
                text=f"📞 {self.employee.phone}",
                bg=COLOR_CARD_BG,
                fg=COLOR_TEXT_SECONDARY,
                font=("Segoe UI", 8),
                anchor="w",
            )
            phone_label.pack(fill=tk.X, pady=1)

        if self.employee.email:
            email_label = tk.Label(
                info_frame,
                text=f"✉️ {self.employee.email}",
                bg=COLOR_CARD_BG,
                fg=COLOR_TEXT_SECONDARY,
                font=("Segoe UI", 8),
                anchor="w",
                wraplength=CARD_WIDTH - 2 * CARD_PADDING,
                justify="left",
            )
            email_label.pack(fill=tk.X, pady=1)

    def _load_image(self, parent: tk.Frame) -> None:
        """Load and display the employee image or a placeholder."""
        image_label = tk.Label(parent, bg=COLOR_CARD_BG)
        image_label.pack(expand=True, fill=tk.BOTH)

        photo = None
        if self.employee.image_path and os.path.exists(self.employee.image_path):
            try:
                img = Image.open(self.employee.image_path)
                img = img.convert("RGBA")
                img.thumbnail((IMAGE_SIZE, IMAGE_SIZE), Image.Resampling.LANCZOS)

                # Create circular mask
                mask = Image.new("L", img.size, 0)
                draw = ImageDraw.Draw(mask)
                draw.ellipse((0, 0, img.size[0], img.size[1]), fill=255)

                # Create rounded image
                output = Image.new("RGBA", img.size, (0, 0, 0, 0))
                output.paste(img, (0, 0), mask)

                photo = ImageTk.PhotoImage(output)
            except Exception:
                photo = None

        if photo is None:
            # Placeholder with initials
            placeholder = Image.new("RGBA", (IMAGE_SIZE, IMAGE_SIZE), (0, 0, 0, 0))
            draw = ImageDraw.Draw(placeholder)
            draw.ellipse(
                (0, 0, IMAGE_SIZE, IMAGE_SIZE),
                fill=COLOR_ACCENT,
            )
            initials = self._get_initials()
            # Draw initials
            bbox = draw.textbbox((0, 0), initials, font=None)
            text_width = bbox[2] - bbox[0]
            text_height = bbox[3] - bbox[1]
            x = (IMAGE_SIZE - text_width) // 2
            y = (IMAGE_SIZE - text_height) // 2
            draw.text((x, y), initials, fill="white")
            photo = ImageTk.PhotoImage(placeholder)

        self._photo_image = photo
        image_label.configure(image=photo)
        image_label.image = photo

    def _get_initials(self) -> str:
        """Get initials from employee name."""
        first = self.employee.first_name[:1].upper() if self.employee.first_name else ""
        last = self.employee.last_name[:1].upper() if self.employee.last_name else ""
        return f"{first}{last}" or "?"

    def _bind_drag(self) -> None:
        """Bind drag and drop events."""
        self.bind("<ButtonPress-1>", self._on_drag_start)
        self.bind("<B1-Motion>", self._on_drag_motion)
        self.bind("<ButtonRelease-1>", self._on_drag_end)

        # Bind to all children as well
        for child in self.winfo_children():
            self._bind_to_children(child)

    def _bind_to_children(self, widget: tk.Widget) -> None:
        """Recursively bind drag events to all child widgets."""
        widget.bind("<ButtonPress-1>", self._on_drag_start)
        widget.bind("<B1-Motion>", self._on_drag_motion)
        widget.bind("<ButtonRelease-1>", self._on_drag_end)
        for child in widget.winfo_children():
            self._bind_to_children(child)

    def _on_drag_start(self, event: tk.Event) -> None:
        """Handle drag start."""
        self._drag_start_x = event.x_root - self.winfo_rootx()
        self._drag_start_y = event.y_root - self.winfo_rooty()
        self.lift()
        self.configure(relief=tk.RAISED, bd=3)

    def _on_drag_motion(self, event: tk.Event) -> None:
        """Handle drag motion."""
        if isinstance(self.master, tk.Canvas):
            canvas = self.master
            new_x = event.x_root - canvas.winfo_rootx() - self._drag_start_x
            new_y = event.y_root - canvas.winfo_rooty() - self._drag_start_y

            # Find the canvas window item for this card
            for item in canvas.find_all():
                if canvas.itemcget(item, "window") == str(self):
                    canvas.coords(item, new_x, new_y)
                    self.employee.x = new_x
                    self.employee.y = new_y
                    break

    def _on_drag_end(self, event: tk.Event) -> None:
        """Handle drag end."""
        self.configure(relief=tk.RIDGE, bd=2)
        self.app.mark_dirty()


class OrgChartApp(tk.Tk):
    """Main application window for the org chart tool."""

    def __init__(self):
        super().__init__()

        self.title("Organigramm-Generator")
        self.geometry("1400x900")
        self.minsize(800, 600)
        self.configure(bg=COLOR_CANVAS_BG)

        self.employees: List[Employee] = []
        self.cards: Dict[str, EmployeeCard] = {}
        self.current_file: Optional[str] = None
        self.dirty = False
        self._card_offset = 0

        self._build_ui()
        self._bind_shortcuts()

    def _build_ui(self) -> None:
        """Build the main UI."""
        # Toolbar
        toolbar = tk.Frame(self, bg=COLOR_HEADER, height=50)
        toolbar.pack(fill=tk.X)
        toolbar.pack_propagate(False)

        tk.Button(
            toolbar,
            text="📂 Excel öffnen",
            command=self.open_excel,
            bg=COLOR_ACCENT,
            fg="white",
            font=("Segoe UI", 10, "bold"),
            bd=0,
            padx=15,
            pady=5,
            cursor="hand2",
        ).pack(side=tk.LEFT, padx=10, pady=10)

        tk.Button(
            toolbar,
            text="💾 Position speichern",
            command=self.save_positions,
            bg="#27AE60",
            fg="white",
            font=("Segoe UI", 10),
            bd=0,
            padx=15,
            pady=5,
            cursor="hand2",
        ).pack(side=tk.LEFT, padx=5, pady=10)

        tk.Button(
            toolbar,
            text="🔄 Auto-Anordnen",
            command=self.auto_arrange,
            bg="#8E44AD",
            fg="white",
            font=("Segoe UI", 10),
            bd=0,
            padx=15,
            pady=5,
            cursor="hand2",
        ).pack(side=tk.LEFT, padx=5, pady=10)

        tk.Button(
            toolbar,
            text="📐 Raster anordnen",
            command=self.grid_arrange,
            bg="#E67E22",
            fg="white",
            font=("Segoe UI", 10),
            bd=0,
            padx=15,
            pady=5,
            cursor="hand2",
        ).pack(side=tk.LEFT, padx=5, pady=10)

        self.file_label = tk.Label(
            toolbar,
            text="Keine Datei geladen",
            bg=COLOR_HEADER,
            fg=COLOR_HEADER_TEXT,
            font=("Segoe UI", 9),
        )
        self.file_label.pack(side=tk.RIGHT, padx=20)

        self.status_label = tk.Label(
            toolbar,
            text="",
            bg=COLOR_HEADER,
            fg="#F1C40F",
            font=("Segoe UI", 9, "bold"),
        )
        self.status_label.pack(side=tk.RIGHT, padx=10)

        # Canvas with scrollbars
        canvas_frame = tk.Frame(self)
        canvas_frame.pack(expand=True, fill=tk.BOTH, padx=5, pady=5)

        self.canvas = tk.Canvas(
            canvas_frame,
            bg=COLOR_CANVAS_BG,
            highlightthickness=0,
        )

        v_scroll = tk.Scrollbar(canvas_frame, orient=tk.VERTICAL, command=self.canvas.yview)
        h_scroll = tk.Scrollbar(canvas_frame, orient=tk.HORIZONTAL, command=self.canvas.xview)

        self.canvas.configure(
            yscrollcommand=v_scroll.set,
            xscrollcommand=h_scroll.set,
        )

        self.canvas.grid(row=0, column=0, sticky="nsew")
        v_scroll.grid(row=0, column=1, sticky="ns")
        h_scroll.grid(row=1, column=0, sticky="ew")

        canvas_frame.rowconfigure(0, weight=1)
        canvas_frame.columnconfigure(0, weight=1)

        # Inner frame for cards
        self.cards_frame = tk.Frame(self.canvas, bg=COLOR_CANVAS_BG)
        self.canvas_window = self.canvas.create_window(
            (0, 0),
            window=self.cards_frame,
            anchor="nw",
        )

        self.cards_frame.bind("<Configure>", self._on_frame_configure)
        self.canvas.bind("<Configure>", self._on_canvas_configure)

        # Enable mouse wheel scrolling
        self.canvas.bind_all("<MouseWheel>", self._on_mousewheel)
        self.canvas.bind_all("<Button-4>", self._on_mousewheel)
        self.canvas.bind_all("<Button-5>", self._on_mousewheel)

        # Empty state label
        self.empty_label = tk.Label(
            self.cards_frame,
            text="📂\n\nKeine Daten geladen\n\nKlicken Sie auf 'Excel öffnen' um eine\nMitarbeiterdatei zu laden.",
            bg=COLOR_CANVAS_BG,
            fg=COLOR_TEXT_SECONDARY,
            font=("Segoe UI", 14),
            justify="center",
        )
        self.empty_label.pack(expand=True, pady=100)

    def _bind_shortcuts(self) -> None:
        """Bind keyboard shortcuts."""
        self.bind("<Control-o>", lambda e: self.open_excel())
        self.bind("<Control-s>", lambda e: self.save_positions())
        self.bind("<F5>", lambda e: self.auto_arrange())

    def _on_frame_configure(self, event: tk.Event) -> None:
        """Update scroll region when frame changes."""
        self.canvas.configure(scrollregion=self.canvas.bbox("all"))

    def _on_canvas_configure(self, event: tk.Event) -> None:
        """Handle canvas resize."""
        pass

    def _on_mousewheel(self, event: tk.Event) -> None:
        """Handle mouse wheel scrolling."""
        if event.num == 4:
            self.canvas.yview_scroll(-1, "units")
        elif event.num == 5:
            self.canvas.yview_scroll(1, "units")
        else:
            self.canvas.yview_scroll(int(-1 * (event.delta / 120)), "units")

    def mark_dirty(self) -> None:
        """Mark the document as having unsaved changes."""
        self.dirty = True
        self.status_label.configure(text="● Ungespeichert")

    def mark_clean(self) -> None:
        """Mark the document as saved."""
        self.dirty = False
        self.status_label.configure(text="")

    def open_excel(self) -> None:
        """Open an Excel file with employee data."""
        if self.dirty:
            if not messagebox.askyesno(
                "Ungespeicherte Änderungen",
                "Es gibt ungespeicherte Positionsänderungen. Wirklich fortfahren?",
            ):
                return

        file_path = filedialog.askopenfilename(
            title="Excel-Datei auswählen",
            filetypes=[
                ("Excel-Dateien", "*.xlsx *.xlsm"),
                ("Alle Dateien", "*.*"),
            ],
        )

        if not file_path:
            return

        try:
            employees = read_employees_from_excel(file_path)
        except Exception as e:
            messagebox.showerror("Fehler", f"Fehler beim Lesen der Datei:\n\n{e}")
            return

        self.employees = employees
        self.current_file = file_path
        self.file_label.configure(text=os.path.basename(file_path))

        # Try to load saved positions
        self._load_saved_positions()

        self._render_cards()
        self.mark_clean()

        messagebox.showinfo(
            "Erfolg",
            f"{len(employees)} Mitarbeiter erfolgreich geladen.\n\n"
            "Ziehen Sie die Kacheln mit der Maus an die gewünschte Position.",
        )

    def _load_saved_positions(self) -> None:
        """Load saved card positions from a JSON file."""
        if not self.current_file:
            return

        pos_file = Path(self.current_file).with_suffix(".positions.json")
        if not pos_file.exists():
            return

        try:
            with open(pos_file, "r", encoding="utf-8") as f:
                positions = json.load(f)

            for emp in self.employees:
                if emp.id in positions:
                    pos = positions[emp.id]
                    emp.x = pos.get("x", 0)
                    emp.y = pos.get("y", 0)
        except Exception:
            pass

    def save_positions(self) -> None:
        """Save current card positions to a JSON file."""
        if not self.current_file or not self.employees:
            messagebox.showwarning("Hinweis", "Bitte laden Sie zuerst eine Excel-Datei.")
            return

        pos_file = Path(self.current_file).with_suffix(".positions.json")
        positions = {emp.id: {"x": emp.x, "y": emp.y} for emp in self.employees}

        try:
            with open(pos_file, "w", encoding="utf-8") as f:
                json.dump(positions, f, indent=2, ensure_ascii=False)
            self.mark_clean()
            messagebox.showinfo("Gespeichert", f"Positionen gespeichert in:\n{pos_file.name}")
        except Exception as e:
            messagebox.showerror("Fehler", f"Fehler beim Speichern:\n\n{e}")

    def _render_cards(self) -> None:
        """Render all employee cards on the canvas."""
        # Clear existing cards
        for card in self.cards.values():
            card.destroy()
        self.cards.clear()

        # Hide empty label
        self.empty_label.pack_forget()

        if not self.employees:
            self.empty_label.pack(expand=True, pady=100)
            return

        # Create cards
        for i, emp in enumerate(self.employees):
            card = EmployeeCard(self.cards_frame, emp, self)
            self.cards[emp.id] = card

            # Position: use saved position or auto-arrange
            if emp.x == 0 and emp.y == 0:
                emp.x = 20 + (i % 5) * (CARD_WIDTH + 20)
                emp.y = 20 + (i // 5) * (CARD_HEIGHT + 20)

            card.place(x=emp.x, y=emp.y)

        # Update canvas scroll region
        self._update_scroll_region()

    def _update_scroll_region(self) -> None:
        """Update the canvas scroll region to fit all cards."""
        if not self.cards:
            return

        max_x = max(emp.x + CARD_WIDTH for emp in self.employees) + 50
        max_y = max(emp.y + CARD_HEIGHT for emp in self.employees) + 50

        self.cards_frame.configure(width=max_x, height=max_y)
        self.canvas.configure(scrollregion=(0, 0, max_x, max_y))

    def auto_arrange(self) -> None:
        """Automatically arrange cards in a tree/hierarchy layout."""
        if not self.employees:
            return

        # Group by department
        departments: Dict[str, List[Employee]] = {}
        for emp in self.employees:
            dept = emp.department or "Ohne Abteilung"
            if dept not in departments:
                departments[dept] = []
            departments[dept].append(emp)

        y_offset = 30
        for dept, emps in departments.items():
            x_offset = 30
            for emp in emps:
                emp.x = x_offset
                emp.y = y_offset
                if emp.id in self.cards:
                    self.cards[emp.id].place(x=emp.x, y=emp.y)
                x_offset += CARD_WIDTH + 20
            y_offset += CARD_HEIGHT + 40

        self._update_scroll_region()
        self.mark_dirty()

    def grid_arrange(self) -> None:
        """Arrange cards in a uniform grid."""
        if not self.employees:
            return

        cols = 5
        for i, emp in enumerate(self.employees):
            emp.x = 20 + (i % cols) * (CARD_WIDTH + 20)
            emp.y = 20 + (i // cols) * (CARD_HEIGHT + 20)
            if emp.id in self.cards:
                self.cards[emp.id].place(x=emp.x, y=emp.y)

        self._update_scroll_region()
        self.mark_dirty()


def run_app() -> None:
    """Entry point to run the application."""
    app = OrgChartApp()
    app.mainloop()
