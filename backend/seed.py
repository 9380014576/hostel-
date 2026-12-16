"""Seed or refresh realistic hostel blocks, categories, students, staff, complaints, and feedback.

Usage:
    python3 -m backend.seed
"""

from __future__ import annotations

import os
from datetime import date, timedelta

from backend.auth import hash_password
from backend.db import DEFAULT_BLOCKS, DEFAULT_CATEGORIES, db_session, init_db


def seed_sample_data() -> None:
    init_db()
    today = date.today()
    seed_pw = os.environ.get("HCMS_SEED_PASSWORD", "").strip()
    # Non-scrypt locked marker until Admin sets a password via Manage Users (or HCMS_SEED_PASSWORD is set)
    default_pw_hash = hash_password(seed_pw) if seed_pw else "!locked-set-via-admin"

    with db_session() as conn:
        # 1. Update existing Block A/B/C names & add Block D
        block_renames = [
            ("Block A", "Block A - Visvesvaraya", "Mr. Raghavendra Rao", "9845011223"),
            ("Block B", "Block B - Sir M.V.", "Mr. Suresh Kulkarni", "9845022334"),
            ("Block C", "Block C - Kalpana Chawla", "Mrs. Kavitha Hegde", "9845033445"),
        ]
        for old_name, new_name, warden, phone in block_renames:
            existing_new = conn.execute(
                "SELECT 1 FROM HOSTEL_BLOCK WHERE block_name = ?", (new_name,)
            ).fetchone()
            if not existing_new:
                conn.execute(
                    """
                    UPDATE HOSTEL_BLOCK
                    SET block_name = ?, warden_name = ?, phone = ?
                    WHERE block_name = ?
                    """,
                    (new_name, warden, phone, old_name),
                )

        for b_name, warden, phone in DEFAULT_BLOCKS:
            if not conn.execute(
                "SELECT 1 FROM HOSTEL_BLOCK WHERE block_name = ?", (b_name,)
            ).fetchone():
                conn.execute(
                    "INSERT INTO HOSTEL_BLOCK (block_name, warden_name, phone) VALUES (?, ?, ?)",
                    (b_name, warden, phone),
                )

        # 2. Ensure all categories exist
        for c_name, c_desc in DEFAULT_CATEGORIES:
            if not conn.execute(
                "SELECT 1 FROM COMPLAINT_CATEGORY WHERE category_name = ?", (c_name,)
            ).fetchone():
                conn.execute(
                    "INSERT INTO COMPLAINT_CATEGORY (category_name, description) VALUES (?, ?)",
                    (c_name, c_desc),
                )

        # 3. Ensure sample students exist (preserving existing registered users)
        sample_students = [
            ("Prajwal S S", "4PM24CS099", "prajwal.ss@pesitm.edu", "9845100101"),
            ("Rahul Kalmani", "4PM24CS111", "rahul.kalmani@pesitm.edu", "9845100102"),
            ("Rehanulla", "4PM24CS117", "rehanulla@pesitm.edu", "9845100103"),
            ("Ananya Kulkarni", "4PM24CS014", "ananya.k@pesitm.edu", "9845100104"),
        ]
        for name, usn, email, phone in sample_students:
            if not conn.execute(
                "SELECT 1 FROM USER WHERE LOWER(email) = ? OR UPPER(usn) = ?",
                (email.lower(), usn.upper()),
            ).fetchone():
                conn.execute(
                    """
                    INSERT INTO USER (name, usn, email, phone, password, role)
                    VALUES (?, ?, ?, ?, ?, 'Student')
                    """,
                    (name, usn, email, phone, default_pw_hash),
                )

        # 4. Ensure maintenance staff exist
        sample_staff = [
            ("Ramesh Naik", "ramesh.electrical@pesitm.edu", "9900112201"),
            ("Manjunath Gowda", "manjunath.plumbing@pesitm.edu", "9900112202"),
            ("Lakshmi Devi", "lakshmi.housekeeping@pesitm.edu", "9900112203"),
            ("Karthik Shetty", "karthik.network@pesitm.edu", "9900112204"),
        ]
        for name, email, phone in sample_staff:
            if not conn.execute(
                "SELECT 1 FROM USER WHERE LOWER(email) = ?", (email.lower(),)
            ).fetchone():
                conn.execute(
                    """
                    INSERT INTO USER (name, usn, email, phone, password, role)
                    VALUES (?, NULL, ?, ?, ?, 'Staff')
                    """,
                    (name, email, phone, default_pw_hash),
                )

        # Lookup IDs for seeding complaints
        students = conn.execute(
            "SELECT user_id, name FROM USER WHERE role = 'Student' ORDER BY user_id ASC"
        ).fetchall()
        staff_map = {
            r["email"]: r["user_id"]
            for r in conn.execute("SELECT user_id, email FROM USER WHERE role = 'Staff'").fetchall()
        }
        cat_map = {
            r["category_name"]: r["category_id"]
            for r in conn.execute("SELECT category_id, category_name FROM COMPLAINT_CATEGORY").fetchall()
        }
        block_map = {
            r["block_name"]: r["block_id"]
            for r in conn.execute("SELECT block_id, block_name FROM HOSTEL_BLOCK").fetchall()
        }

        primary_student_id = students[0]["user_id"]
        student_by_idx = lambda i: students[i % len(students)]["user_id"]

        # 5. Seed fresh complaints if fewer than 5 active records exist
        existing_count = conn.execute("SELECT COUNT(*) FROM COMPLAINT").fetchone()[0]
        if existing_count < 5:
            sample_complaints = [
                (
                    primary_student_id,
                    None,
                    cat_map["Electrical"],
                    block_map["Block A - Visvesvaraya"],
                    "250",
                    "Ceiling fan regulator is sparking at speed 3",
                    "High",
                    today.isoformat(),
                    "Pending",
                    "",
                ),
                (
                    primary_student_id,
                    staff_map["karthik.network@pesitm.edu"],
                    cat_map["Internet and Wi-Fi"],
                    block_map["Block A - Visvesvaraya"],
                    "250",
                    "2nd floor corridor access point drops connection every 10 minutes",
                    "Medium",
                    (today - timedelta(days=1)).isoformat(),
                    "In Progress",
                    "Inspecting access point PoE switch",
                ),
                (
                    primary_student_id,
                    staff_map["ramesh.electrical@pesitm.edu"],
                    cat_map["Electrical"],
                    block_map["Block A - Visvesvaraya"],
                    "250",
                    "Study desk LED tube light flickering",
                    "Low",
                    (today - timedelta(days=3)).isoformat(),
                    "Resolved",
                    "Replaced LED batten fixture and tested",
                ),
                (
                    student_by_idx(1),
                    None,
                    cat_map["Plumbing and Water"],
                    block_map["Block B - Sir M.V."],
                    "104",
                    "Washbasin tap continuously dripping water",
                    "Medium",
                    today.isoformat(),
                    "Pending",
                    "",
                ),
                (
                    student_by_idx(2),
                    staff_map["manjunath.plumbing@pesitm.edu"],
                    cat_map["Plumbing and Water"],
                    block_map["Block B - Sir M.V."],
                    "212",
                    "Hot water solar line has no pressure in morning hours",
                    "High",
                    (today - timedelta(days=2)).isoformat(),
                    "Assigned",
                    "",
                ),
                (
                    student_by_idx(3),
                    staff_map["lakshmi.housekeeping@pesitm.edu"],
                    cat_map["Cleanliness"],
                    block_map["Block C - Kalpana Chawla"],
                    "305",
                    "Third floor west corridor washroom exhaust needs cleaning",
                    "Medium",
                    (today - timedelta(days=4)).isoformat(),
                    "Resolved",
                    "Deep cleaned exhaust grille and sanitized washroom",
                ),
                (
                    student_by_idx(4),
                    staff_map["ramesh.electrical@pesitm.edu"],
                    cat_map["Security and Locks"],
                    block_map["Block C - Kalpana Chawla"],
                    "118",
                    "Main room door latch bolt is misaligned and jams",
                    "High",
                    (today - timedelta(days=5)).isoformat(),
                    "Not Resolved",
                    "Requires replacement mortise lockset from central store",
                ),
                (
                    student_by_idx(1),
                    staff_map["karthik.network@pesitm.edu"],
                    cat_map["Furniture"],
                    block_map["Block D - Research Wing"],
                    "402",
                    "Study chair hydraulic height cylinder sinks slowly",
                    "Low",
                    (today - timedelta(days=6)).isoformat(),
                    "Resolved",
                    "Swapped with spare ergonomic chair from Block D store",
                ),
            ]

            for item in sample_complaints:
                cur = conn.execute(
                    """
                    INSERT INTO COMPLAINT (
                        user_id, staff_id, category_id, block_id,
                        room_no, description, priority, complaint_date, status, remarks
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    item,
                )
                cid = cur.lastrowid
                # Add feedback to 2 resolved complaints (leave primary student's resolved complaint unrated so they can test FR-13)
                if item[8] == "Resolved" and item[0] != primary_student_id:
                    rating = 5 if "Deep cleaned" in item[9] else 4
                    comment = (
                        "Quick response and clean work."
                        if rating == 5
                        else "Chair replaced promptly."
                    )
                    conn.execute(
                        "INSERT INTO FEEDBACK (complaint_id, rating, comments) VALUES (?, ?, ?)",
                        (cid, rating, comment),
                    )


if __name__ == "__main__":
    seed_sample_data()
    print("Sample data updated and created successfully.")
