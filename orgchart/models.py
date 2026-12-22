"""Data models for the org chart application."""

from dataclasses import dataclass, field
from typing import Optional


@dataclass
class Employee:
    """Represents an employee in the org chart."""

    id: str
    first_name: str
    last_name: str
    position: str
    phone: str = ""
    email: str = ""
    image_path: Optional[str] = None
    department: str = ""
    x: int = 0
    y: int = 0

    @property
    def full_name(self) -> str:
        """Return the full name (first + last)."""
        return f"{self.first_name} {self.last_name}".strip()

    @property
    def display_name(self) -> str:
        """Return name formatted as 'Last, First'."""
        return f"{self.last_name}, {self.first_name}".strip(", ")

    def to_dict(self) -> dict:
        """Convert to dictionary for serialization."""
        return {
            "id": self.id,
            "first_name": self.first_name,
            "last_name": self.last_name,
            "position": self.position,
            "phone": self.phone,
            "email": self.email,
            "image_path": self.image_path,
            "department": self.department,
            "x": self.x,
            "y": self.y,
        }

    @classmethod
    def from_dict(cls, data: dict) -> "Employee":
        """Create Employee from dictionary."""
        return cls(
            id=data.get("id", ""),
            first_name=data.get("first_name", ""),
            last_name=data.get("last_name", ""),
            position=data.get("position", ""),
            phone=data.get("phone", ""),
            email=data.get("email", ""),
            image_path=data.get("image_path"),
            department=data.get("department", ""),
            x=data.get("x", 0),
            y=data.get("y", 0),
        )
