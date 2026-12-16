"""Database schema, connection management, and initial reference seeding for HCMS.

Implements the exact relational schema from SRS Chapter 7:
- USER (user_id, name, usn, email, phone, password, role)
- COMPLAINT_CATEGORY (category_id, category_name, description)
- HOSTEL_BLOCK (block_id, block_name, warden_name, phone)
- COMPLAINT (complaint_id, user_id, staff_id, category_id, block_id, room_no,
             description, priority, complaint_date, status, remarks)
- FEEDBACK (feedback_id, complaint_id, rating, comments)
"""

from __future__ import annotations

import os
import sqlite3
from contextlib import contextmanager
from typing import Iterator

DEFAULT_DB_PATH = os.path.join(os.path.dirname(__file__), "hostel_complaints.db")


def get_db_path() -> str:
    return os.environ.get("HCMS_DB_PATH", DEFAULT_DB_PATH)


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(get_db_path(), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    return conn


@contextmanager
def db_session() -> Iterator[sqlite3.Connection]:
    conn = get_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS USER (
    user_id INTEGER PRIMARY KEY AUTOINCREMENT,
    name VARCHAR(50) NOT NULL,
    usn VARCHAR(10) UNIQUE,
    email VARCHAR(50) NOT NULL UNIQUE,
    phone VARCHAR(10) NOT NULL,
    password VARCHAR(100) NOT NULL,
    role VARCHAR(15) NOT NULL CHECK (role IN ('Student', 'Staff', 'Admin'))
);

CREATE TABLE IF NOT EXISTS COMPLAINT_CATEGORY (
    category_id INTEGER PRIMARY KEY AUTOINCREMENT,
    category_name VARCHAR(50) NOT NULL UNIQUE,
    description VARCHAR(100) NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS HOSTEL_BLOCK (
    block_id INTEGER PRIMARY KEY AUTOINCREMENT,
    block_name VARCHAR(50) NOT NULL UNIQUE,
    warden_name VARCHAR(50) NOT NULL,
    phone VARCHAR(10) NOT NULL
);

CREATE TABLE IF NOT EXISTS COMPLAINT (
    complaint_id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    staff_id INTEGER,
    category_id INTEGER NOT NULL,
    block_id INTEGER NOT NULL,
    room_no VARCHAR(10) NOT NULL,
    description VARCHAR(200) NOT NULL,
    priority VARCHAR(10) NOT NULL DEFAULT 'Medium' CHECK (priority IN ('Low', 'Medium', 'High')),
    complaint_date DATE NOT NULL,
    status VARCHAR(15) NOT NULL DEFAULT 'Pending' CHECK (
        status IN ('Pending', 'Assigned', 'In Progress', 'Resolved', 'Not Resolved', 'Withdrawn')
    ),
    remarks VARCHAR(200) NOT NULL DEFAULT '',
    FOREIGN KEY (user_id) REFERENCES USER(user_id) ON DELETE RESTRICT,
    FOREIGN KEY (staff_id) REFERENCES USER(user_id) ON DELETE SET NULL,
    FOREIGN KEY (category_id) REFERENCES COMPLAINT_CATEGORY(category_id) ON DELETE RESTRICT,
    FOREIGN KEY (block_id) REFERENCES HOSTEL_BLOCK(block_id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS FEEDBACK (
    feedback_id INTEGER PRIMARY KEY AUTOINCREMENT,
    complaint_id INTEGER NOT NULL UNIQUE,
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comments VARCHAR(200) NOT NULL DEFAULT '',
    FOREIGN KEY (complaint_id) REFERENCES COMPLAINT(complaint_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_complaint_user ON COMPLAINT(user_id);
CREATE INDEX IF NOT EXISTS idx_complaint_staff ON COMPLAINT(staff_id);
CREATE INDEX IF NOT EXISTS idx_complaint_status ON COMPLAINT(status);
CREATE INDEX IF NOT EXISTS idx_complaint_date ON COMPLAINT(complaint_date);
"""

# Reference complaint categories from SRS Chapter 9 (Table 9.1) + Security & Locks
DEFAULT_CATEGORIES = [
    ("Electrical", "Fans, lights, switches, sockets"),
    ("Plumbing and Water", "Leaking taps, blocked drains, no water supply"),
    ("Furniture", "Cot, table, chair, cupboard"),
    ("Cleanliness", "Rooms, corridors, washrooms"),
    ("Mess and Food", "Food quality, hygiene in the mess"),
    ("Internet and Wi-Fi", "No connection, slow speed"),
    ("Security and Locks", "Door latches, window locks, corridor lighting"),
    ("Other", "Any other hostel problem"),
]

# Reference hostel blocks so students can submit complaints immediately
DEFAULT_BLOCKS = [
    ("Block A - Visvesvaraya", "Mr. Raghavendra Rao", "9845011223"),
    ("Block B - Sir M.V.", "Mr. Suresh Kulkarni", "9845022334"),
    ("Block C - Kalpana Chawla", "Mrs. Kavitha Hegde", "9845033445"),
    ("Block D - Research Wing", "Dr. Mahesh Deshpande", "9845044556"),
]


def init_db() -> None:
    with db_session() as conn:
        conn.executescript(SCHEMA_SQL)

        cat_count = conn.execute("SELECT COUNT(*) FROM COMPLAINT_CATEGORY").fetchone()[0]
        if cat_count == 0:
            conn.executemany(
                "INSERT INTO COMPLAINT_CATEGORY (category_name, description) VALUES (?, ?)",
                DEFAULT_CATEGORIES,
            )

        block_count = conn.execute("SELECT COUNT(*) FROM HOSTEL_BLOCK").fetchone()[0]
        if block_count == 0:
            conn.executemany(
                "INSERT INTO HOSTEL_BLOCK (block_name, warden_name, phone) VALUES (?, ?, ?)",
                DEFAULT_BLOCKS,
            )
