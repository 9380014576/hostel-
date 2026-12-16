"""Standalone Python HTTP server for Hostel Complaint Management System (HCMS).

Runs with Python standard library (`http.server.ThreadingHTTPServer` + `sqlite3`)
so it requires zero external dependencies and can execute standalone via:
    python3 backend/app.py
or behind the Express/Vite gateway on port 3000.
"""

from __future__ import annotations

import hmac
import json
import mimetypes
import os
import re
import sqlite3
import sys
from datetime import date, datetime, timezone
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Optional
from urllib.parse import parse_qs, urlparse

# Ensure backend package imports resolve when run as `python3 backend/app.py`
if __package__ is None or __package__ == "":
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from backend.auth import (
    create_access_token,
    hash_password,
    verify_access_token,
    verify_password,
)
from backend.db import db_session, init_db
from backend.excel_export import build_report_workbook
from backend.validators import (
    DATE_RE,
    STAFF_UPDATE_STATUSES,
    VALID_PRIORITIES,
    clean_str,
    validate_email,
    validate_password,
    validate_phone,
    validate_usn,
)

DIST_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "dist"))
MAX_BODY_BYTES = 1024 * 256  # 256 KB


def row_to_user_dict(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "user_id": row["user_id"],
        "name": row["name"],
        "usn": row["usn"] or "",
        "email": row["email"],
        "phone": row["phone"],
        "role": row["role"],
    }


def row_to_complaint_dict(row: sqlite3.Row) -> dict[str, Any]:
    feedback = None
    if row["feedback_id"] is not None:
        feedback = {
            "feedback_id": row["feedback_id"],
            "rating": row["rating"],
            "comments": row["feedback_comments"] or "",
        }
    return {
        "complaint_id": row["complaint_id"],
        "user_id": row["user_id"],
        "student_name": row["student_name"],
        "student_usn": row["student_usn"] or "",
        "student_phone": row["student_phone"],
        "staff_id": row["staff_id"],
        "staff_name": row["staff_name"] or "",
        "category_id": row["category_id"],
        "category_name": row["category_name"],
        "block_id": row["block_id"],
        "block_name": row["block_name"],
        "room_no": row["room_no"],
        "description": row["description"],
        "priority": row["priority"],
        "complaint_date": row["complaint_date"],
        "status": row["status"],
        "remarks": row["remarks"] or "",
        "feedback": feedback,
    }


COMPLAINT_SELECT_SQL = """
SELECT
    c.complaint_id,
    c.user_id,
    stu.name AS student_name,
    stu.usn AS student_usn,
    stu.phone AS student_phone,
    c.staff_id,
    stf.name AS staff_name,
    c.category_id,
    cat.category_name,
    c.block_id,
    blk.block_name,
    c.room_no,
    c.description,
    c.priority,
    c.complaint_date,
    c.status,
    c.remarks,
    fb.feedback_id,
    fb.rating,
    fb.comments AS feedback_comments
FROM COMPLAINT c
JOIN USER stu ON c.user_id = stu.user_id
LEFT JOIN USER stf ON c.staff_id = stf.user_id
JOIN COMPLAINT_CATEGORY cat ON c.category_id = cat.category_id
JOIN HOSTEL_BLOCK blk ON c.block_id = blk.block_id
LEFT JOIN FEEDBACK fb ON c.complaint_id = fb.complaint_id
"""


class HCMSHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args: Any) -> None:
        # Suppress noisy default stderr access logs during normal operation
        if os.environ.get("HCMS_DEBUG") == "1":
            super().log_message(format, *args)

    # ---------- HTTP helpers ----------

    def _send_json(self, status: int, data: Any, extra_headers: Optional[dict[str, str]] = None) -> None:
        body = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _send_binary(
        self,
        status: int,
        content: bytes,
        content_type: str,
        filename: str,
    ) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(content)

    def _send_error(self, status: int, message: str) -> None:
        self._send_json(status, {"error": message})

    def _read_json_body(self) -> Optional[dict[str, Any]]:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_error(HTTPStatus.BAD_REQUEST, "Invalid Content-Length header.")
            return None
        if length <= 0:
            return {}
        if length > MAX_BODY_BYTES:
            self._send_error(HTTPStatus.REQUEST_ENTITY_TOO_LARGE, "Request payload too large.")
            return None
        raw = self.rfile.read(length)
        try:
            parsed = json.loads(raw.decode("utf-8"))
        except Exception:
            self._send_error(HTTPStatus.BAD_REQUEST, "Invalid JSON payload.")
            return None
        if not isinstance(parsed, dict):
            self._send_error(HTTPStatus.BAD_REQUEST, "JSON body must be an object.")
            return None
        return parsed

    def _require_auth(self, allowed_roles: Optional[tuple[str, ...]] = None) -> Optional[dict[str, Any]]:
        auth_header = self.headers.get("Authorization", "")
        if not auth_header.startswith("Bearer "):
            self._send_error(HTTPStatus.UNAUTHORIZED, "Authentication required.")
            return None
        token = auth_header[7:].strip()
        claims = verify_access_token(token)
        if not claims:
            self._send_error(HTTPStatus.UNAUTHORIZED, "Session expired or invalid. Please log in again.")
            return None

        with db_session() as conn:
            user = conn.execute(
                "SELECT user_id, name, usn, email, phone, role FROM USER WHERE user_id = ?",
                (claims["uid"],),
            ).fetchone()
        if not user:
            self._send_error(HTTPStatus.UNAUTHORIZED, "User account no longer exists.")
            return None

        user_dict = row_to_user_dict(user)
        if allowed_roles and user_dict["role"] not in allowed_roles:
            self._send_error(HTTPStatus.FORBIDDEN, "You do not have permission to access this resource.")
            return None
        return user_dict

    # ---------- Routing ----------

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        query = parse_qs(parsed.query)

        if path == "/api/health":
            return self._send_json(HTTPStatus.OK, {"status": "ok", "engine": "python-sqlite"})

        if path == "/api/auth/status":
            return self._handle_auth_status()

        if path == "/api/auth/me":
            user = self._require_auth()
            if user:
                return self._send_json(HTTPStatus.OK, {"user": user})
            return

        if path == "/api/blocks":
            user = self._require_auth()
            if user:
                return self._handle_list_blocks()
            return

        if path == "/api/categories":
            user = self._require_auth()
            if user:
                return self._handle_list_categories()
            return

        if path == "/api/complaints":
            user = self._require_auth()
            if user:
                return self._handle_list_complaints(user, query)
            return

        if path == "/api/admin/users":
            user = self._require_auth(("Admin",))
            if user:
                return self._handle_admin_list_users(query)
            return

        if path == "/api/admin/reports":
            user = self._require_auth(("Admin",))
            if user:
                return self._handle_admin_reports(query)
            return

        if path == "/api/admin/reports/excel":
            user = self._require_auth(("Admin",))
            if user:
                return self._handle_admin_reports_excel(query)
            return

        if path == "/api/admin/backup":
            user = self._require_auth(("Admin",))
            if user:
                return self._handle_admin_backup()
            return

        if path.startswith("/api/"):
            return self._send_error(HTTPStatus.NOT_FOUND, "API endpoint not found.")

        return self._serve_static(path)

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/auth/setup-admin":
            return self._handle_setup_admin()
        if path == "/api/auth/register":
            return self._handle_register()
        if path == "/api/auth/login":
            return self._handle_login()

        if path == "/api/complaints":
            user = self._require_auth(("Student",))
            if user:
                return self._handle_create_complaint(user)
            return

        m = re.fullmatch(r"/api/complaints/(\d+)/withdraw", path)
        if m:
            user = self._require_auth(("Student",))
            if user:
                return self._handle_withdraw_complaint(user, int(m.group(1)))
            return

        m = re.fullmatch(r"/api/complaints/(\d+)/feedback", path)
        if m:
            user = self._require_auth(("Student",))
            if user:
                return self._handle_submit_feedback(user, int(m.group(1)))
            return

        m = re.fullmatch(r"/api/complaints/(\d+)/assign", path)
        if m:
            user = self._require_auth(("Admin",))
            if user:
                return self._handle_assign_complaint(int(m.group(1)))
            return

        if path == "/api/admin/users":
            user = self._require_auth(("Admin",))
            if user:
                return self._handle_admin_create_user()
            return

        if path == "/api/admin/categories":
            user = self._require_auth(("Admin",))
            if user:
                return self._handle_admin_create_category()
            return

        if path == "/api/admin/blocks":
            user = self._require_auth(("Admin",))
            if user:
                return self._handle_admin_create_block()
            return

        return self._send_error(HTTPStatus.NOT_FOUND, "API endpoint not found.")

    def do_PUT(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        m = re.fullmatch(r"/api/admin/users/(\d+)", path)
        if m:
            user = self._require_auth(("Admin",))
            if user:
                return self._handle_admin_update_user(user, int(m.group(1)))
            return

        m = re.fullmatch(r"/api/admin/categories/(\d+)", path)
        if m:
            user = self._require_auth(("Admin",))
            if user:
                return self._handle_admin_update_category(int(m.group(1)))
            return

        m = re.fullmatch(r"/api/admin/blocks/(\d+)", path)
        if m:
            user = self._require_auth(("Admin",))
            if user:
                return self._handle_admin_update_block(int(m.group(1)))
            return

        return self._send_error(HTTPStatus.NOT_FOUND, "API endpoint not found.")

    def do_PATCH(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        m = re.fullmatch(r"/api/complaints/(\d+)/status", path)
        if m:
            user = self._require_auth(("Staff", "Admin"))
            if user:
                return self._handle_update_complaint_status(user, int(m.group(1)))
            return

        return self._send_error(HTTPStatus.NOT_FOUND, "API endpoint not found.")

    def do_DELETE(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        m = re.fullmatch(r"/api/admin/users/(\d+)", path)
        if m:
            user = self._require_auth(("Admin",))
            if user:
                return self._handle_admin_delete_user(user, int(m.group(1)))
            return

        m = re.fullmatch(r"/api/admin/categories/(\d+)", path)
        if m:
            user = self._require_auth(("Admin",))
            if user:
                return self._handle_admin_delete_category(int(m.group(1)))
            return

        m = re.fullmatch(r"/api/admin/blocks/(\d+)", path)
        if m:
            user = self._require_auth(("Admin",))
            if user:
                return self._handle_admin_delete_block(int(m.group(1)))
            return

        return self._send_error(HTTPStatus.NOT_FOUND, "API endpoint not found.")

    # ---------- Auth handlers (FR-01, FR-02, Secure First-Run Setup) ----------

    def _handle_auth_status(self) -> None:
        env_passcode = os.environ.get("ADMIN_PASSCODE", "").strip()
        with db_session() as conn:
            admin_count = conn.execute(
                "SELECT COUNT(*) FROM USER WHERE role = 'Admin'"
            ).fetchone()[0]
        self._send_json(
            HTTPStatus.OK,
            {
                "adminConfigured": admin_count > 0 or bool(env_passcode),
                "envPasscodeActive": bool(env_passcode),
            },
        )

    def _handle_setup_admin(self) -> None:
        env_passcode = os.environ.get("ADMIN_PASSCODE", "").strip()
        if env_passcode:
            return self._send_error(
                HTTPStatus.FORBIDDEN,
                "Administrator access is managed via environment configuration.",
            )

        body = self._read_json_body()
        if body is None:
            return

        name = clean_str(body.get("name"), 50)
        email = clean_str(body.get("email"), 50).lower()
        phone = clean_str(body.get("phone"), 10)
        password = body.get("password") if isinstance(body.get("password"), str) else ""

        if not name:
            return self._send_error(HTTPStatus.BAD_REQUEST, "Administrator name is required.")
        if err := validate_email(email):
            return self._send_error(HTTPStatus.BAD_REQUEST, err)
        if err := validate_phone(phone):
            return self._send_error(HTTPStatus.BAD_REQUEST, err)
        if err := validate_password(password):
            return self._send_error(HTTPStatus.BAD_REQUEST, err)

        pw_hash = hash_password(password)
        with db_session() as conn:
            # Atomic check + insert inside transaction
            existing_admin = conn.execute(
                "SELECT user_id FROM USER WHERE role = 'Admin' LIMIT 1"
            ).fetchone()
            if existing_admin:
                return self._send_error(
                    HTTPStatus.FORBIDDEN,
                    "Administrator account has already been claimed.",
                )
            dup_email = conn.execute(
                "SELECT user_id FROM USER WHERE LOWER(email) = ?", (email,)
            ).fetchone()
            if dup_email:
                return self._send_error(HTTPStatus.CONFLICT, "Email is already registered.")

            cur = conn.execute(
                """
                INSERT INTO USER (name, usn, email, phone, password, role)
                VALUES (?, NULL, ?, ?, ?, 'Admin')
                """,
                (name, email, phone, pw_hash),
            )
            row = conn.execute("SELECT * FROM USER WHERE user_id = ?", (cur.lastrowid,)).fetchone()

        user_dict = row_to_user_dict(row)
        token = create_access_token(user_dict["user_id"], user_dict["role"], user_dict["email"])
        self._send_json(
            HTTPStatus.CREATED,
            {
                "message": "Administrator account configured.",
                "token": token,
                "user": user_dict,
            },
        )

    def _handle_register(self) -> None:
        """FR-01: Student Registration."""
        body = self._read_json_body()
        if body is None:
            return

        name = clean_str(body.get("name"), 50)
        usn = clean_str(body.get("usn"), 10).upper()
        email = clean_str(body.get("email"), 50).lower()
        phone = clean_str(body.get("phone"), 10)
        password = body.get("password") if isinstance(body.get("password"), str) else ""

        if not name:
            return self._send_error(HTTPStatus.BAD_REQUEST, "Full name is required.")
        if err := validate_usn(usn):
            return self._send_error(HTTPStatus.BAD_REQUEST, err)
        if err := validate_email(email):
            return self._send_error(HTTPStatus.BAD_REQUEST, err)
        if err := validate_phone(phone):
            return self._send_error(HTTPStatus.BAD_REQUEST, err)
        if err := validate_password(password):
            return self._send_error(HTTPStatus.BAD_REQUEST, err)

        pw_hash = hash_password(password)
        with db_session() as conn:
            if conn.execute("SELECT 1 FROM USER WHERE LOWER(email) = ?", (email,)).fetchone():
                return self._send_error(HTTPStatus.CONFLICT, "Email is already registered.")
            if conn.execute("SELECT 1 FROM USER WHERE UPPER(usn) = ?", (usn,)).fetchone():
                return self._send_error(HTTPStatus.CONFLICT, "USN is already registered.")

            cur = conn.execute(
                """
                INSERT INTO USER (name, usn, email, phone, password, role)
                VALUES (?, ?, ?, ?, ?, 'Student')
                """,
                (name, usn, email, phone, pw_hash),
            )
            row = conn.execute("SELECT * FROM USER WHERE user_id = ?", (cur.lastrowid,)).fetchone()

        user_dict = row_to_user_dict(row)
        token = create_access_token(user_dict["user_id"], user_dict["role"], user_dict["email"])
        self._send_json(
            HTTPStatus.CREATED,
            {
                "message": "Registration successful",
                "token": token,
                "user": user_dict,
            },
        )

    def _handle_login(self) -> None:
        """FR-02: User Login (Student, Maintenance Staff, Administrator)."""
        body = self._read_json_body()
        if body is None:
            return

        email = clean_str(body.get("email"), 50).lower()
        password = body.get("password") if isinstance(body.get("password"), str) else ""

        if not email or not password:
            return self._send_error(HTTPStatus.BAD_REQUEST, "Email and password are required.")

        env_passcode = os.environ.get("ADMIN_PASSCODE", "").strip()

        with db_session() as conn:
            user = conn.execute(
                "SELECT * FROM USER WHERE LOWER(email) = ?", (email,)
            ).fetchone()

            # Environment ADMIN_PASSCODE override for Admin authentication
            if env_passcode and hmac.compare_digest(password, env_passcode):
                if user and user["role"] == "Admin":
                    user_dict = row_to_user_dict(user)
                    token = create_access_token(user_dict["user_id"], user_dict["role"], user_dict["email"])
                    return self._send_json(HTTPStatus.OK, {"token": token, "user": user_dict})
                if not user:
                    admin_exists = conn.execute(
                        "SELECT 1 FROM USER WHERE role = 'Admin' LIMIT 1"
                    ).fetchone()
                    if not admin_exists:
                        pw_hash = hash_password(env_passcode)
                        cur = conn.execute(
                            """
                            INSERT INTO USER (name, usn, email, phone, password, role)
                            VALUES ('Hostel Administrator', NULL, ?, '9999999999', ?, 'Admin')
                            """,
                            (email, pw_hash),
                        )
                        created = conn.execute(
                            "SELECT * FROM USER WHERE user_id = ?", (cur.lastrowid,)
                        ).fetchone()
                        user_dict = row_to_user_dict(created)
                        token = create_access_token(
                            user_dict["user_id"], user_dict["role"], user_dict["email"]
                        )
                        return self._send_json(HTTPStatus.OK, {"token": token, "user": user_dict})

            if not user or not verify_password(password, user["password"]):
                return self._send_error(HTTPStatus.UNAUTHORIZED, "Invalid email or password")

            user_dict = row_to_user_dict(user)

        token = create_access_token(user_dict["user_id"], user_dict["role"], user_dict["email"])
        self._send_json(HTTPStatus.OK, {"token": token, "user": user_dict})

    # ---------- Shared Reference Data (FR-06, Categories) ----------

    def _handle_list_blocks(self) -> None:
        with db_session() as conn:
            rows = conn.execute(
                "SELECT block_id, block_name, warden_name, phone FROM HOSTEL_BLOCK ORDER BY block_name ASC"
            ).fetchall()
        blocks = [dict(r) for r in rows]
        self._send_json(HTTPStatus.OK, {"blocks": blocks})

    def _handle_list_categories(self) -> None:
        with db_session() as conn:
            rows = conn.execute(
                "SELECT category_id, category_name, description FROM COMPLAINT_CATEGORY ORDER BY category_name ASC"
            ).fetchall()
        categories = [dict(r) for r in rows]
        self._send_json(HTTPStatus.OK, {"categories": categories})

    # ---------- Complaint Handlers (FR-03, FR-04, FR-05, FR-07, FR-08, FR-09, FR-13) ----------

    def _handle_list_complaints(self, user: dict[str, Any], query: dict[str, list[str]]) -> None:
        clauses: list[str] = []
        params: list[Any] = []

        role = user["role"]
        if role == "Student":
            clauses.append("c.user_id = ?")
            params.append(user["user_id"])
        elif role == "Staff":
            clauses.append("c.staff_id = ?")
            params.append(user["user_id"])

        status_filter = query.get("status", [""])[0].strip()
        if status_filter and status_filter != "All":
            clauses.append("c.status = ?")
            params.append(status_filter)

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        sql = f"{COMPLAINT_SELECT_SQL} {where_sql} ORDER BY c.complaint_id DESC"

        with db_session() as conn:
            rows = conn.execute(sql, params).fetchall()
        self._send_json(HTTPStatus.OK, {"complaints": [row_to_complaint_dict(r) for r in rows]})

    def _handle_create_complaint(self, user: dict[str, Any]) -> None:
        """FR-03: Student Submit Complaint."""
        body = self._read_json_body()
        if body is None:
            return

        try:
            category_id = int(body.get("category_id"))
            block_id = int(body.get("block_id"))
        except (TypeError, ValueError):
            return self._send_error(HTTPStatus.BAD_REQUEST, "Complaint category and hostel block are required.")

        room_no = clean_str(body.get("room_no"), 10)
        priority = clean_str(body.get("priority"), 10) or "Medium"
        description = clean_str(body.get("description"), 200)

        if not room_no:
            return self._send_error(HTTPStatus.BAD_REQUEST, "Room number is required.")
        if priority not in VALID_PRIORITIES:
            return self._send_error(HTTPStatus.BAD_REQUEST, "Priority must be Low, Medium, or High.")
        if not description:
            return self._send_error(HTTPStatus.BAD_REQUEST, "Problem description is required.")

        today = date.today().isoformat()
        with db_session() as conn:
            if not conn.execute(
                "SELECT 1 FROM COMPLAINT_CATEGORY WHERE category_id = ?", (category_id,)
            ).fetchone():
                return self._send_error(HTTPStatus.BAD_REQUEST, "Selected complaint category does not exist.")
            if not conn.execute(
                "SELECT 1 FROM HOSTEL_BLOCK WHERE block_id = ?", (block_id,)
            ).fetchone():
                return self._send_error(HTTPStatus.BAD_REQUEST, "Selected hostel block does not exist.")

            cur = conn.execute(
                """
                INSERT INTO COMPLAINT (
                    user_id, staff_id, category_id, block_id,
                    room_no, description, priority, complaint_date, status, remarks
                )
                VALUES (?, NULL, ?, ?, ?, ?, ?, ?, 'Pending', '')
                """,
                (user["user_id"], category_id, block_id, room_no, description, priority, today),
            )
            row = conn.execute(
                f"{COMPLAINT_SELECT_SQL} WHERE c.complaint_id = ?",
                (cur.lastrowid,),
            ).fetchone()

        self._send_json(
            HTTPStatus.CREATED,
            {
                "message": f"Complaint #{cur.lastrowid} submitted successfully.",
                "complaint": row_to_complaint_dict(row),
            },
        )

    def _handle_withdraw_complaint(self, user: dict[str, Any], complaint_id: int) -> None:
        """FR-05: Student Withdraw Complaint (only when Pending)."""
        with db_session() as conn:
            row = conn.execute(
                "SELECT complaint_id, user_id, status FROM COMPLAINT WHERE complaint_id = ?",
                (complaint_id,),
            ).fetchone()
            if not row:
                return self._send_error(HTTPStatus.NOT_FOUND, "Complaint not found.")
            if row["user_id"] != user["user_id"]:
                return self._send_error(HTTPStatus.FORBIDDEN, "You can only withdraw your own complaints.")
            if row["status"] != "Pending":
                return self._send_error(
                    HTTPStatus.BAD_REQUEST,
                    f"Cannot withdraw complaint because its status is '{row['status']}'. Only Pending complaints can be withdrawn.",
                )

            conn.execute(
                "UPDATE COMPLAINT SET status = 'Withdrawn' WHERE complaint_id = ?",
                (complaint_id,),
            )
            updated = conn.execute(
                f"{COMPLAINT_SELECT_SQL} WHERE c.complaint_id = ?",
                (complaint_id,),
            ).fetchone()

        self._send_json(
            HTTPStatus.OK,
            {
                "message": "Complaint withdrawn.",
                "complaint": row_to_complaint_dict(updated),
            },
        )

    def _handle_submit_feedback(self, user: dict[str, Any], complaint_id: int) -> None:
        """FR-13: Student Give Feedback (only once, only when Resolved)."""
        body = self._read_json_body()
        if body is None:
            return

        try:
            rating = int(body.get("rating"))
        except (TypeError, ValueError):
            return self._send_error(HTTPStatus.BAD_REQUEST, "Rating must be a number from 1 to 5.")

        if rating < 1 or rating > 5:
            return self._send_error(HTTPStatus.BAD_REQUEST, "Rating must be between 1 and 5.")

        comments = clean_str(body.get("comments", ""), 200)

        with db_session() as conn:
            row = conn.execute(
                "SELECT complaint_id, user_id, status FROM COMPLAINT WHERE complaint_id = ?",
                (complaint_id,),
            ).fetchone()
            if not row:
                return self._send_error(HTTPStatus.NOT_FOUND, "Complaint not found.")
            if row["user_id"] != user["user_id"]:
                return self._send_error(HTTPStatus.FORBIDDEN, "You can only review your own complaints.")
            if row["status"] != "Resolved":
                return self._send_error(
                    HTTPStatus.BAD_REQUEST,
                    "Feedback can only be submitted after the complaint is Resolved.",
                )
            existing_fb = conn.execute(
                "SELECT 1 FROM FEEDBACK WHERE complaint_id = ?", (complaint_id,)
            ).fetchone()
            if existing_fb:
                return self._send_error(
                    HTTPStatus.CONFLICT,
                    "Feedback has already been submitted for this complaint.",
                )

            conn.execute(
                "INSERT INTO FEEDBACK (complaint_id, rating, comments) VALUES (?, ?, ?)",
                (complaint_id, rating, comments),
            )
            updated = conn.execute(
                f"{COMPLAINT_SELECT_SQL} WHERE c.complaint_id = ?",
                (complaint_id,),
            ).fetchone()

        self._send_json(
            HTTPStatus.CREATED,
            {
                "message": "Thank you for your feedback.",
                "complaint": row_to_complaint_dict(updated),
            },
        )

    def _handle_assign_complaint(self, complaint_id: int) -> None:
        """FR-07: Administrator Assign Complaint to Staff."""
        body = self._read_json_body()
        if body is None:
            return

        try:
            staff_id = int(body.get("staff_id"))
        except (TypeError, ValueError):
            return self._send_error(HTTPStatus.BAD_REQUEST, "Please select a maintenance staff member.")

        with db_session() as conn:
            complaint = conn.execute(
                "SELECT complaint_id, status FROM COMPLAINT WHERE complaint_id = ?",
                (complaint_id,),
            ).fetchone()
            if not complaint:
                return self._send_error(HTTPStatus.NOT_FOUND, "Complaint not found.")
            if complaint["status"] in ("Resolved", "Withdrawn"):
                return self._send_error(
                    HTTPStatus.BAD_REQUEST,
                    f"Cannot assign a complaint with status '{complaint['status']}'.",
                )

            staff = conn.execute(
                "SELECT user_id, name FROM USER WHERE user_id = ? AND role = 'Staff'",
                (staff_id,),
            ).fetchone()
            if not staff:
                return self._send_error(HTTPStatus.BAD_REQUEST, "Selected user is not a maintenance staff member.")

            conn.execute(
                "UPDATE COMPLAINT SET staff_id = ?, status = 'Assigned' WHERE complaint_id = ?",
                (staff_id, complaint_id),
            )
            updated = conn.execute(
                f"{COMPLAINT_SELECT_SQL} WHERE c.complaint_id = ?",
                (complaint_id,),
            ).fetchone()

        self._send_json(
            HTTPStatus.OK,
            {
                "message": f"Complaint assigned to {staff['name']}.",
                "complaint": row_to_complaint_dict(updated),
            },
        )

    def _handle_update_complaint_status(self, user: dict[str, Any], complaint_id: int) -> None:
        """FR-09: Maintenance Staff Update Complaint Status."""
        body = self._read_json_body()
        if body is None:
            return

        new_status = clean_str(body.get("status"), 15)
        remarks = clean_str(body.get("remarks", ""), 200)

        if new_status not in STAFF_UPDATE_STATUSES:
            return self._send_error(
                HTTPStatus.BAD_REQUEST,
                "Status must be In Progress, Resolved, or Not Resolved.",
            )
        if new_status == "Not Resolved" and not remarks:
            return self._send_error(
                HTTPStatus.BAD_REQUEST,
                "Remarks are required when marking a complaint as Not Resolved.",
            )

        with db_session() as conn:
            complaint = conn.execute(
                "SELECT complaint_id, staff_id, status FROM COMPLAINT WHERE complaint_id = ?",
                (complaint_id,),
            ).fetchone()
            if not complaint:
                return self._send_error(HTTPStatus.NOT_FOUND, "Complaint not found.")
            if user["role"] == "Staff" and complaint["staff_id"] != user["user_id"]:
                return self._send_error(HTTPStatus.FORBIDDEN, "This complaint is not assigned to you.")
            if complaint["status"] == "Withdrawn":
                return self._send_error(HTTPStatus.BAD_REQUEST, "Withdrawn complaints cannot be updated.")

            conn.execute(
                "UPDATE COMPLAINT SET status = ?, remarks = ? WHERE complaint_id = ?",
                (new_status, remarks, complaint_id),
            )
            updated = conn.execute(
                f"{COMPLAINT_SELECT_SQL} WHERE c.complaint_id = ?",
                (complaint_id,),
            ).fetchone()

        self._send_json(
            HTTPStatus.OK,
            {
                "message": f"Complaint status updated to {new_status}.",
                "complaint": row_to_complaint_dict(updated),
            },
        )

    # ---------- Admin Management Handlers (FR-10, FR-11, FR-12, NFR-06) ----------

    def _handle_admin_list_users(self, query: dict[str, list[str]]) -> None:
        role_filter = query.get("role", [""])[0].strip()
        with db_session() as conn:
            if role_filter in ("Student", "Staff", "Admin"):
                rows = conn.execute(
                    "SELECT user_id, name, usn, email, phone, role FROM USER WHERE role = ? ORDER BY user_id DESC",
                    (role_filter,),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT user_id, name, usn, email, phone, role FROM USER ORDER BY role ASC, user_id DESC"
                ).fetchall()
        self._send_json(HTTPStatus.OK, {"users": [row_to_user_dict(r) for r in rows]})

    def _handle_admin_create_user(self) -> None:
        """FR-10: Admin add Student or Staff."""
        body = self._read_json_body()
        if body is None:
            return

        role = clean_str(body.get("role"), 15)
        if role not in ("Student", "Staff"):
            return self._send_error(HTTPStatus.BAD_REQUEST, "Role must be Student or Staff.")

        name = clean_str(body.get("name"), 50)
        usn = clean_str(body.get("usn", ""), 10).upper() if role == "Student" else ""
        email = clean_str(body.get("email"), 50).lower()
        phone = clean_str(body.get("phone"), 10)
        password = body.get("password") if isinstance(body.get("password"), str) else ""

        if not name:
            return self._send_error(HTTPStatus.BAD_REQUEST, "Name is required.")
        if role == "Student":
            if err := validate_usn(usn):
                return self._send_error(HTTPStatus.BAD_REQUEST, err)
        if err := validate_email(email):
            return self._send_error(HTTPStatus.BAD_REQUEST, err)
        if err := validate_phone(phone):
            return self._send_error(HTTPStatus.BAD_REQUEST, err)
        if err := validate_password(password):
            return self._send_error(HTTPStatus.BAD_REQUEST, err)

        pw_hash = hash_password(password)
        with db_session() as conn:
            if conn.execute("SELECT 1 FROM USER WHERE LOWER(email) = ?", (email,)).fetchone():
                return self._send_error(HTTPStatus.CONFLICT, "Email already exists.")
            if role == "Student" and conn.execute(
                "SELECT 1 FROM USER WHERE UPPER(usn) = ?", (usn,)
            ).fetchone():
                return self._send_error(HTTPStatus.CONFLICT, "USN already exists.")

            cur = conn.execute(
                """
                INSERT INTO USER (name, usn, email, phone, password, role)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (name, usn if role == "Student" else None, email, phone, pw_hash, role),
            )
            row = conn.execute(
                "SELECT user_id, name, usn, email, phone, role FROM USER WHERE user_id = ?",
                (cur.lastrowid,),
            ).fetchone()

        self._send_json(HTTPStatus.CREATED, {"user": row_to_user_dict(row)})

    def _handle_admin_update_user(self, admin_user: dict[str, Any], target_id: int) -> None:
        body = self._read_json_body()
        if body is None:
            return

        with db_session() as conn:
            existing = conn.execute("SELECT * FROM USER WHERE user_id = ?", (target_id,)).fetchone()
            if not existing:
                return self._send_error(HTTPStatus.NOT_FOUND, "User not found.")

            role = clean_str(body.get("role", existing["role"]), 15)
            if existing["role"] == "Admin" and role != "Admin":
                return self._send_error(HTTPStatus.BAD_REQUEST, "Cannot downgrade an Administrator account.")
            if role not in ("Student", "Staff", "Admin"):
                return self._send_error(HTTPStatus.BAD_REQUEST, "Invalid user role.")

            name = clean_str(body.get("name", existing["name"]), 50)
            email = clean_str(body.get("email", existing["email"]), 50).lower()
            phone = clean_str(body.get("phone", existing["phone"]), 10)
            usn = clean_str(body.get("usn", existing["usn"] or ""), 10).upper() if role == "Student" else ""
            new_password = body.get("password") if isinstance(body.get("password"), str) else ""

            if not name:
                return self._send_error(HTTPStatus.BAD_REQUEST, "Name is required.")
            if role == "Student":
                if err := validate_usn(usn):
                    return self._send_error(HTTPStatus.BAD_REQUEST, err)
            if err := validate_email(email):
                return self._send_error(HTTPStatus.BAD_REQUEST, err)
            if err := validate_phone(phone):
                return self._send_error(HTTPStatus.BAD_REQUEST, err)
            if new_password:
                if err := validate_password(new_password):
                    return self._send_error(HTTPStatus.BAD_REQUEST, err)

            if conn.execute(
                "SELECT 1 FROM USER WHERE LOWER(email) = ? AND user_id != ?", (email, target_id)
            ).fetchone():
                return self._send_error(HTTPStatus.CONFLICT, "Email already exists.")
            if role == "Student" and conn.execute(
                "SELECT 1 FROM USER WHERE UPPER(usn) = ? AND user_id != ?", (usn, target_id)
            ).fetchone():
                return self._send_error(HTTPStatus.CONFLICT, "USN already exists.")

            pw_hash = hash_password(new_password) if new_password else existing["password"]
            conn.execute(
                """
                UPDATE USER
                SET name = ?, usn = ?, email = ?, phone = ?, password = ?, role = ?
                WHERE user_id = ?
                """,
                (name, usn if role == "Student" else None, email, phone, pw_hash, role, target_id),
            )
            updated = conn.execute(
                "SELECT user_id, name, usn, email, phone, role FROM USER WHERE user_id = ?",
                (target_id,),
            ).fetchone()

        self._send_json(HTTPStatus.OK, {"user": row_to_user_dict(updated)})

    def _handle_admin_delete_user(self, admin_user: dict[str, Any], target_id: int) -> None:
        if target_id == admin_user["user_id"]:
            return self._send_error(HTTPStatus.BAD_REQUEST, "You cannot delete your own account.")

        with db_session() as conn:
            target = conn.execute("SELECT role FROM USER WHERE user_id = ?", (target_id,)).fetchone()
            if not target:
                return self._send_error(HTTPStatus.NOT_FOUND, "User not found.")
            if target["role"] == "Admin":
                return self._send_error(HTTPStatus.BAD_REQUEST, "Administrator accounts cannot be deleted here.")

            has_complaints = conn.execute(
                "SELECT 1 FROM COMPLAINT WHERE user_id = ? LIMIT 1", (target_id,)
            ).fetchone()
            if has_complaints:
                return self._send_error(
                    HTTPStatus.CONFLICT,
                    "Cannot delete student because they have existing complaint records.",
                )

            conn.execute("DELETE FROM USER WHERE user_id = ?", (target_id,))

        self._send_json(HTTPStatus.OK, {"message": "User deleted."})

    def _handle_admin_create_category(self) -> None:
        body = self._read_json_body()
        if body is None:
            return
        name = clean_str(body.get("category_name"), 50)
        description = clean_str(body.get("description", ""), 100)
        if not name:
            return self._send_error(HTTPStatus.BAD_REQUEST, "Category name is required.")

        with db_session() as conn:
            if conn.execute(
                "SELECT 1 FROM COMPLAINT_CATEGORY WHERE LOWER(category_name) = ?", (name.lower(),)
            ).fetchone():
                return self._send_error(HTTPStatus.CONFLICT, "Category name already exists.")
            cur = conn.execute(
                "INSERT INTO COMPLAINT_CATEGORY (category_name, description) VALUES (?, ?)",
                (name, description),
            )
            row = conn.execute(
                "SELECT category_id, category_name, description FROM COMPLAINT_CATEGORY WHERE category_id = ?",
                (cur.lastrowid,),
            ).fetchone()
        self._send_json(HTTPStatus.CREATED, {"category": dict(row)})

    def _handle_admin_update_category(self, category_id: int) -> None:
        body = self._read_json_body()
        if body is None:
            return
        name = clean_str(body.get("category_name"), 50)
        description = clean_str(body.get("description", ""), 100)
        if not name:
            return self._send_error(HTTPStatus.BAD_REQUEST, "Category name is required.")

        with db_session() as conn:
            if not conn.execute(
                "SELECT 1 FROM COMPLAINT_CATEGORY WHERE category_id = ?", (category_id,)
            ).fetchone():
                return self._send_error(HTTPStatus.NOT_FOUND, "Category not found.")
            if conn.execute(
                "SELECT 1 FROM COMPLAINT_CATEGORY WHERE LOWER(category_name) = ? AND category_id != ?",
                (name.lower(), category_id),
            ).fetchone():
                return self._send_error(HTTPStatus.CONFLICT, "Category name already exists.")
            conn.execute(
                "UPDATE COMPLAINT_CATEGORY SET category_name = ?, description = ? WHERE category_id = ?",
                (name, description, category_id),
            )
            row = conn.execute(
                "SELECT category_id, category_name, description FROM COMPLAINT_CATEGORY WHERE category_id = ?",
                (category_id,),
            ).fetchone()
        self._send_json(HTTPStatus.OK, {"category": dict(row)})

    def _handle_admin_delete_category(self, category_id: int) -> None:
        with db_session() as conn:
            if not conn.execute(
                "SELECT 1 FROM COMPLAINT_CATEGORY WHERE category_id = ?", (category_id,)
            ).fetchone():
                return self._send_error(HTTPStatus.NOT_FOUND, "Category not found.")
            if conn.execute(
                "SELECT 1 FROM COMPLAINT WHERE category_id = ? LIMIT 1", (category_id,)
            ).fetchone():
                return self._send_error(
                    HTTPStatus.CONFLICT,
                    "Cannot delete category because complaints reference it.",
                )
            conn.execute("DELETE FROM COMPLAINT_CATEGORY WHERE category_id = ?", (category_id,))
        self._send_json(HTTPStatus.OK, {"message": "Category deleted."})

    def _handle_admin_create_block(self) -> None:
        body = self._read_json_body()
        if body is None:
            return
        block_name = clean_str(body.get("block_name"), 50)
        warden_name = clean_str(body.get("warden_name"), 50)
        phone = clean_str(body.get("phone"), 10)

        if not block_name:
            return self._send_error(HTTPStatus.BAD_REQUEST, "Block name is required.")
        if not warden_name:
            return self._send_error(HTTPStatus.BAD_REQUEST, "Warden name is required.")
        if err := validate_phone(phone):
            return self._send_error(HTTPStatus.BAD_REQUEST, err)

        with db_session() as conn:
            if conn.execute(
                "SELECT 1 FROM HOSTEL_BLOCK WHERE LOWER(block_name) = ?", (block_name.lower(),)
            ).fetchone():
                return self._send_error(HTTPStatus.CONFLICT, "Hostel block name already exists.")
            cur = conn.execute(
                "INSERT INTO HOSTEL_BLOCK (block_name, warden_name, phone) VALUES (?, ?, ?)",
                (block_name, warden_name, phone),
            )
            row = conn.execute(
                "SELECT block_id, block_name, warden_name, phone FROM HOSTEL_BLOCK WHERE block_id = ?",
                (cur.lastrowid,),
            ).fetchone()
        self._send_json(HTTPStatus.CREATED, {"block": dict(row)})

    def _handle_admin_update_block(self, block_id: int) -> None:
        body = self._read_json_body()
        if body is None:
            return
        block_name = clean_str(body.get("block_name"), 50)
        warden_name = clean_str(body.get("warden_name"), 50)
        phone = clean_str(body.get("phone"), 10)

        if not block_name:
            return self._send_error(HTTPStatus.BAD_REQUEST, "Block name is required.")
        if not warden_name:
            return self._send_error(HTTPStatus.BAD_REQUEST, "Warden name is required.")
        if err := validate_phone(phone):
            return self._send_error(HTTPStatus.BAD_REQUEST, err)

        with db_session() as conn:
            if not conn.execute("SELECT 1 FROM HOSTEL_BLOCK WHERE block_id = ?", (block_id,)).fetchone():
                return self._send_error(HTTPStatus.NOT_FOUND, "Hostel block not found.")
            if conn.execute(
                "SELECT 1 FROM HOSTEL_BLOCK WHERE LOWER(block_name) = ? AND block_id != ?",
                (block_name.lower(), block_id),
            ).fetchone():
                return self._send_error(HTTPStatus.CONFLICT, "Hostel block name already exists.")
            conn.execute(
                "UPDATE HOSTEL_BLOCK SET block_name = ?, warden_name = ?, phone = ? WHERE block_id = ?",
                (block_name, warden_name, phone, block_id),
            )
            row = conn.execute(
                "SELECT block_id, block_name, warden_name, phone FROM HOSTEL_BLOCK WHERE block_id = ?",
                (block_id,),
            ).fetchone()
        self._send_json(HTTPStatus.OK, {"block": dict(row)})

    def _handle_admin_delete_block(self, block_id: int) -> None:
        with db_session() as conn:
            if not conn.execute("SELECT 1 FROM HOSTEL_BLOCK WHERE block_id = ?", (block_id,)).fetchone():
                return self._send_error(HTTPStatus.NOT_FOUND, "Hostel block not found.")
            if conn.execute(
                "SELECT 1 FROM COMPLAINT WHERE block_id = ? LIMIT 1", (block_id,)
            ).fetchone():
                return self._send_error(
                    HTTPStatus.CONFLICT,
                    "Cannot delete hostel block because complaints reference it.",
                )
            conn.execute("DELETE FROM HOSTEL_BLOCK WHERE block_id = ?", (block_id,))
        self._send_json(HTTPStatus.OK, {"message": "Hostel block deleted."})

    def _compute_report_data(self, query: dict[str, list[str]]) -> Optional[dict[str, Any]]:
        from_date = query.get("from_date", [""])[0].strip()
        to_date = query.get("to_date", [""])[0].strip()

        clauses: list[str] = []
        params: list[Any] = []
        if from_date:
            if not DATE_RE.match(from_date):
                self._send_error(HTTPStatus.BAD_REQUEST, "Invalid from_date format (YYYY-MM-DD).")
                return None
            clauses.append("c.complaint_date >= ?")
            params.append(from_date)
        if to_date:
            if not DATE_RE.match(to_date):
                self._send_error(HTTPStatus.BAD_REQUEST, "Invalid to_date format (YYYY-MM-DD).")
                return None
            clauses.append("c.complaint_date <= ?")
            params.append(to_date)

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""

        with db_session() as conn:
            total = conn.execute(
                f"SELECT COUNT(*) FROM COMPLAINT c {where_sql}", params
            ).fetchone()[0]

            status_rows = conn.execute(
                f"SELECT c.status, COUNT(*) AS count FROM COMPLAINT c {where_sql} GROUP BY c.status",
                params,
            ).fetchall()

            cat_rows = conn.execute(
                f"""
                SELECT cat.category_name, COUNT(c.complaint_id) AS count
                FROM COMPLAINT_CATEGORY cat
                LEFT JOIN COMPLAINT c ON c.category_id = cat.category_id
                {('AND ' + ' AND '.join(clauses)) if clauses else ''}
                GROUP BY cat.category_id, cat.category_name
                ORDER BY count DESC, cat.category_name ASC
                """,
                params,
            ).fetchall()

            block_rows = conn.execute(
                f"""
                SELECT blk.block_name, COUNT(c.complaint_id) AS count
                FROM HOSTEL_BLOCK blk
                LEFT JOIN COMPLAINT c ON c.block_id = blk.block_id
                {('AND ' + ' AND '.join(clauses)) if clauses else ''}
                GROUP BY blk.block_id, blk.block_name
                ORDER BY count DESC, blk.block_name ASC
                """,
                params,
            ).fetchall()

            avg_rating_row = conn.execute(
                f"""
                SELECT AVG(fb.rating) AS avg_rating, COUNT(fb.feedback_id) AS feedback_count
                FROM FEEDBACK fb
                JOIN COMPLAINT c ON c.complaint_id = fb.complaint_id
                {where_sql}
                """,
                params,
            ).fetchone()

            complaints = conn.execute(
                f"{COMPLAINT_SELECT_SQL} {where_sql} ORDER BY c.complaint_date DESC, c.complaint_id DESC",
                params,
            ).fetchall()

        return {
            "total": total,
            "fromDate": from_date or None,
            "toDate": to_date or None,
            "byStatus": [{"status": r["status"], "count": r["count"]} for r in status_rows],
            "byCategory": [{"category_name": r["category_name"], "count": r["count"]} for r in cat_rows],
            "byBlock": [{"block_name": r["block_name"], "count": r["count"]} for r in block_rows],
            "averageRating": round(float(avg_rating_row["avg_rating"]), 2)
            if avg_rating_row["avg_rating"] is not None
            else None,
            "feedbackCount": avg_rating_row["feedback_count"],
            "complaints": [row_to_complaint_dict(r) for r in complaints],
        }

    def _handle_admin_reports(self, query: dict[str, list[str]]) -> None:
        """FR-12: Generate Reports by date range."""
        report = self._compute_report_data(query)
        if report is not None:
            self._send_json(HTTPStatus.OK, report)

    def _handle_admin_reports_excel(self, query: dict[str, list[str]]) -> None:
        """Export full Admin report workbook as an Excel (.xlsx) file."""
        report = self._compute_report_data(query)
        if report is None:
            return
        xlsx_bytes = build_report_workbook(report)
        filename = f"hostel_complaints_report_{date.today().isoformat()}.xlsx"
        self._send_binary(
            HTTPStatus.OK,
            xlsx_bytes,
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            filename,
        )

    def _handle_admin_backup(self) -> None:
        """NFR-06: Export non-sensitive database snapshot JSON for backup."""
        with db_session() as conn:
            users = [
                row_to_user_dict(r)
                for r in conn.execute(
                    "SELECT user_id, name, usn, email, phone, role FROM USER ORDER BY user_id ASC"
                ).fetchall()
            ]
            categories = [
                dict(r)
                for r in conn.execute(
                    "SELECT category_id, category_name, description FROM COMPLAINT_CATEGORY ORDER BY category_id ASC"
                ).fetchall()
            ]
            blocks = [
                dict(r)
                for r in conn.execute(
                    "SELECT block_id, block_name, warden_name, phone FROM HOSTEL_BLOCK ORDER BY block_id ASC"
                ).fetchall()
            ]
            complaints = [
                row_to_complaint_dict(r)
                for r in conn.execute(f"{COMPLAINT_SELECT_SQL} ORDER BY c.complaint_id ASC").fetchall()
            ]

        snapshot = {
            "exportedAt": datetime.now(timezone.utc).isoformat(),
            "system": "Hostel Complaint Management System",
            "tables": {
                "USER": users,
                "COMPLAINT_CATEGORY": categories,
                "HOSTEL_BLOCK": blocks,
                "COMPLAINT": complaints,
            },
        }
        filename = f"hcms_backup_{date.today().isoformat()}.json"
        self._send_json(
            HTTPStatus.OK,
            snapshot,
            extra_headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    # ---------- Standalone Static Serving (when run directly via `python3 backend/app.py`) ----------

    def _serve_static(self, req_path: str) -> None:
        if not os.path.isdir(DIST_DIR):
            return self._send_json(
                HTTPStatus.OK,
                {
                    "message": "HCMS Python API Server is running. Build frontend (`npm run build`) to serve UI directly from Python, or run `npm run dev`."
                },
            )

        clean_rel = req_path.lstrip("/") or "index.html"
        candidate = os.path.abspath(os.path.join(DIST_DIR, clean_rel))
        if not (candidate == DIST_DIR or candidate.startswith(DIST_DIR + os.sep)):
            return self._send_error(HTTPStatus.FORBIDDEN, "Forbidden")

        if not os.path.isfile(candidate):
            candidate = os.path.join(DIST_DIR, "index.html")
            if not os.path.isfile(candidate):
                return self._send_error(HTTPStatus.NOT_FOUND, "Not found")

        mime_type, _ = mimetypes.guess_type(candidate)
        with open(candidate, "rb") as f:
            content = f.read()

        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", mime_type or "application/octet-stream")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)


def run_server() -> None:
    init_db()
    host = os.environ.get("PYTHON_HOST", "127.0.0.1")
    port = int(os.environ.get("PYTHON_PORT", "5050"))
    server = ThreadingHTTPServer((host, port), HCMSHandler)
    print(f"HCMS Python API listening on http://{host}:{port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    run_server()
