# Hostel Complaint Management System (Python + SQLite + React)

A complete implementation of the **Hostel Complaint Management System** Software Requirement Specification (SRS) powered by a **Python 3.11** backend (`backend/`), **SQLite** relational database (`USER`, `COMPLAINT_CATEGORY`, `HOSTEL_BLOCK`, `COMPLAINT`, `FEEDBACK`), and a clean web interface.

## Project Structure

- `backend/db.py` — SQLite schema, foreign-key constraints, and default category/block seed data (SRS Chapter 7 & Chapter 9).
- `backend/auth.py` — Salted `hashlib.scrypt` password hashing (NFR-03) and HMAC-SHA256 Bearer session tokens.
- `backend/validators.py` — Server-side validation for email, 10-digit phone, USN, priorities, and mandatory remarks (SRS Chapter 7.2).
- `backend/app.py` — Multi-threaded Python HTTP REST API (`ThreadingHTTPServer`) implementing FR-01 through FR-13 and serving built frontend assets.
- `backend/backup.py` — SQLite online backup CLI utility (NFR-06).
- `backend/test_api.py` — Automated Python `unittest` verification suite covering Chapter 8 Acceptance Criteria.
- `src/` — Role-based React + Tailwind CSS frontend for Students, Maintenance Staff, and Administrators.

## Running Standalone with Python

1. Build the frontend once:
   ```bash
   npm run build
   ```
2. Start the Python server:
   ```bash
   PYTHON_PORT=3000 PYTHON_HOST=0.0.0.0 python3 backend/app.py
   ```
3. Run the Python API test suite:
   ```bash
   python3 -m unittest backend.test_api -v
   ```
4. Create a database backup snapshot:
   ```bash
   python3 -m backend.backup
   ```

## Security & Initial Admin Setup

- Set `ADMIN_PASSCODE` in environment secrets before deploying, or claim the initial Administrator account on first launch via the login screen's **Initial Admin Setup** form.
- All user passwords are stored using salted `scrypt` hashes and never in plaintext.
