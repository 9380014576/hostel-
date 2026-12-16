"""End-to-end Python API verification tests mapped to SRS Chapter 8 Acceptance Criteria."""

from __future__ import annotations

import io
import json
import os
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
import zipfile
import xml.etree.ElementTree as ET
from http.server import ThreadingHTTPServer

# Point DB to a temporary isolated file before importing backend modules
_TMP_DB = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_TMP_DB.close()
os.environ["HCMS_DB_PATH"] = _TMP_DB.name

from backend.app import HCMSHandler
from backend.db import db_session, init_db


class HCMSTestSuite(unittest.TestCase):
    server: ThreadingHTTPServer
    thread: threading.Thread
    base_url: str

    @classmethod
    def setUpClass(cls) -> None:
        init_db()
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), HCMSHandler)
        port = cls.server.server_address[1]
        cls.base_url = f"http://127.0.0.1:{port}"
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()
        if os.path.exists(_TMP_DB.name):
            os.unlink(_TMP_DB.name)

    def request(
        self,
        method: str,
        path: str,
        body: dict | None = None,
        token: str | None = None,
    ) -> tuple[int, dict]:
        data = json.dumps(body).encode("utf-8") if body is not None else None
        headers = {}
        if data is not None:
            headers["Content-Type"] = "application/json"
        if token:
            headers["Authorization"] = f"Bearer {token}"
        req = urllib.request.Request(f"{self.base_url}{path}", data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req) as resp:
                return resp.status, json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as err:
            return err.code, json.loads(err.read().decode("utf-8"))

    def request_raw(
        self,
        method: str,
        path: str,
        token: str | None = None,
    ) -> tuple[int, dict[str, str], bytes]:
        headers = {}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        req = urllib.request.Request(f"{self.base_url}{path}", headers=headers, method=method)
        try:
            with urllib.request.urlopen(req) as resp:
                return resp.status, dict(resp.headers.items()), resp.read()
        except urllib.error.HTTPError as err:
            return err.code, dict(err.headers.items()), err.read()

    def test_full_srs_workflow(self) -> None:
        # 1. Setup first Admin account (first-run claim)
        status, res = self.request(
            "POST",
            "/api/auth/setup-admin",
            {
                "name": "Warden Admin",
                "email": "warden@pesitm.edu",
                "phone": "9845099887",
                "password": "AdminPassword123",
            },
        )
        self.assertEqual(status, 201)
        admin_token = res["token"]

        # Claiming a second time must fail
        status, _ = self.request(
            "POST",
            "/api/auth/setup-admin",
            {
                "name": "Second Admin",
                "email": "admin2@pesitm.edu",
                "phone": "9845099888",
                "password": "AdminPassword123",
            },
        )
        self.assertEqual(status, 403)

        # 2. FR-01: Student Registration & duplicate checks
        status, res = self.request(
            "POST",
            "/api/auth/register",
            {
                "name": "Prajwal S S",
                "usn": "4PM24CS099",
                "email": "prajwal@student.edu",
                "phone": "9876543210",
                "password": "StudentPass99",
            },
        )
        self.assertEqual(status, 201)
        self.assertEqual(res["message"], "Registration successful")
        student_token = res["token"]

        # Duplicate USN / email fails
        status, _ = self.request(
            "POST",
            "/api/auth/register",
            {
                "name": "Duplicate",
                "usn": "4PM24CS099",
                "email": "other@student.edu",
                "phone": "9876543211",
                "password": "StudentPass99",
            },
        )
        self.assertEqual(status, 409)

        # NFR-03: Password stored encrypted, not plaintext
        with db_session() as conn:
            row = conn.execute(
                "SELECT password FROM USER WHERE email = ?", ("prajwal@student.edu",)
            ).fetchone()
            self.assertTrue(row["password"].startswith("scrypt$"))
            self.assertNotIn("StudentPass99", row["password"])

        # 3. FR-02: Wrong login shows "Invalid email or password"
        status, res = self.request(
            "POST",
            "/api/auth/login",
            {"email": "prajwal@student.edu", "password": "wrongpassword"},
        )
        self.assertEqual(status, 401)
        self.assertEqual(res["error"], "Invalid email or password")

        # NFR-02: Non-admin cannot open user management
        status, _ = self.request("GET", "/api/admin/users", token=student_token)
        self.assertEqual(status, 403)

        # 4. FR-10: Admin adds Maintenance Staff
        status, res = self.request(
            "POST",
            "/api/admin/users",
            {
                "name": "Ramesh Electrician",
                "email": "ramesh@staff.edu",
                "phone": "9900112233",
                "role": "Staff",
                "password": "StaffPassword1",
            },
            token=admin_token,
        )
        self.assertEqual(status, 201)
        staff_id = res["user"]["user_id"]

        # Staff logs in
        status, res = self.request(
            "POST",
            "/api/auth/login",
            {"email": "ramesh@staff.edu", "password": "StaffPassword1"},
        )
        self.assertEqual(status, 200)
        staff_token = res["token"]

        # 5. FR-06 & FR-03: Student views blocks & submits two complaints
        status, blocks_res = self.request("GET", "/api/blocks", token=student_token)
        self.assertEqual(status, 200)
        self.assertGreaterEqual(len(blocks_res["blocks"]), 1)
        block_id = blocks_res["blocks"][0]["block_id"]

        status, cats_res = self.request("GET", "/api/categories", token=student_token)
        self.assertEqual(status, 200)
        cat_id = cats_res["categories"][0]["category_id"]

        # Complaint 1 (will be assigned & resolved)
        status, c1_res = self.request(
            "POST",
            "/api/complaints",
            {
                "category_id": cat_id,
                "block_id": block_id,
                "room_no": "104",
                "priority": "High",
                "description": "Ceiling fan is not working",
            },
            token=student_token,
        )
        self.assertEqual(status, 201)
        c1_id = c1_res["complaint"]["complaint_id"]
        self.assertEqual(c1_res["complaint"]["status"], "Pending")

        # Complaint 2 (will be withdrawn)
        status, c2_res = self.request(
            "POST",
            "/api/complaints",
            {
                "category_id": cat_id,
                "block_id": block_id,
                "room_no": "104",
                "priority": "Low",
                "description": "Switch cover loose",
            },
            token=student_token,
        )
        self.assertEqual(status, 201)
        c2_id = c2_res["complaint"]["complaint_id"]

        # FR-05: Pending complaint can be withdrawn
        status, w_res = self.request(
            "POST", f"/api/complaints/{c2_id}/withdraw", {}, token=student_token
        )
        self.assertEqual(status, 200)
        self.assertEqual(w_res["complaint"]["status"], "Withdrawn")

        # 6. FR-07: Admin assigns Complaint 1 to staff
        status, a_res = self.request(
            "POST",
            f"/api/complaints/{c1_id}/assign",
            {"staff_id": staff_id},
            token=admin_token,
        )
        self.assertEqual(status, 200)
        self.assertEqual(a_res["complaint"]["status"], "Assigned")

        # FR-05: Assigned complaint cannot be withdrawn
        status, _ = self.request(
            "POST", f"/api/complaints/{c1_id}/withdraw", {}, token=student_token
        )
        self.assertEqual(status, 400)

        # 7. FR-08 & FR-09: Staff views assigned complaints & updates status
        status, staff_list = self.request("GET", "/api/complaints", token=staff_token)
        self.assertEqual(status, 200)
        self.assertEqual(len(staff_list["complaints"]), 1)

        # Not Resolved without remarks must fail
        status, _ = self.request(
            "PATCH",
            f"/api/complaints/{c1_id}/status",
            {"status": "Not Resolved", "remarks": ""},
            token=staff_token,
        )
        self.assertEqual(status, 400)

        # Mark Resolved
        status, r_res = self.request(
            "PATCH",
            f"/api/complaints/{c1_id}/status",
            {"status": "Resolved", "remarks": "Replaced fan capacitor"},
            token=staff_token,
        )
        self.assertEqual(status, 200)
        self.assertEqual(r_res["complaint"]["status"], "Resolved")

        # 8. FR-13: Student submits feedback once
        status, fb_res = self.request(
            "POST",
            f"/api/complaints/{c1_id}/feedback",
            {"rating": 5, "comments": "Fixed promptly"},
            token=student_token,
        )
        self.assertEqual(status, 201)
        self.assertEqual(fb_res["complaint"]["feedback"]["rating"], 5)

        # Second feedback attempt must fail
        status, _ = self.request(
            "POST",
            f"/api/complaints/{c1_id}/feedback",
            {"rating": 4, "comments": "Again"},
            token=student_token,
        )
        self.assertEqual(status, 409)

        # 9. FR-12: Admin generates JSON & Excel (.xlsx) reports
        status, rep_res = self.request("GET", "/api/admin/reports", token=admin_token)
        self.assertEqual(status, 200)
        self.assertEqual(rep_res["total"], 2)

        # Unauthenticated and non-admin requests to Excel export must be denied
        status, _, _ = self.request_raw("GET", "/api/admin/reports/excel")
        self.assertEqual(status, 401)
        status, _, _ = self.request_raw("GET", "/api/admin/reports/excel", token=student_token)
        self.assertEqual(status, 403)
        status, _, _ = self.request_raw("GET", "/api/admin/reports/excel", token=staff_token)
        self.assertEqual(status, 403)

        # Admin Excel download returns valid multi-sheet .xlsx archive
        status, headers, xlsx_bytes = self.request_raw(
            "GET", "/api/admin/reports/excel", token=admin_token
        )
        self.assertEqual(status, 200)
        self.assertEqual(
            headers.get("Content-Type"),
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        self.assertIn(".xlsx", headers.get("Content-Disposition", ""))

        with zipfile.ZipFile(io.BytesIO(xlsx_bytes), "r") as zf:
            names = set(zf.namelist())
            for required in (
                "[Content_Types].xml",
                "_rels/.rels",
                "xl/workbook.xml",
                "xl/_rels/workbook.xml.rels",
                "xl/styles.xml",
                "xl/worksheets/sheet1.xml",
                "xl/worksheets/sheet2.xml",
                "xl/worksheets/sheet3.xml",
            ):
                self.assertIn(required, names)

            wb_root = ET.fromstring(zf.read("xl/workbook.xml"))
            sheet_names = [
                el.attrib.get("name")
                for el in wb_root.findall(
                    ".//{http://schemas.openxmlformats.org/spreadsheetml/2006/main}sheet"
                )
            ]
            self.assertEqual(sheet_names, ["Summary", "All Complaints", "Student Feedback"])

            sheet1_xml = zf.read("xl/worksheets/sheet1.xml").decode("utf-8")
            sheet2_xml = zf.read("xl/worksheets/sheet2.xml").decode("utf-8")
            sheet3_xml = zf.read("xl/worksheets/sheet3.xml").decode("utf-8")
            self.assertIn("Hostel Complaint Management System", sheet1_xml)
            self.assertIn("Ceiling fan is not working", sheet2_xml)
            self.assertIn("Replaced fan capacitor", sheet2_xml)
            self.assertIn("Fixed promptly", sheet3_xml)


if __name__ == "__main__":
    unittest.main()
