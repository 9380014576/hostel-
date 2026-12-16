"""CLI SQLite backup utility fulfilling NFR-06 (Reliability & Weekly Backup)."""

from __future__ import annotations

import os
import sqlite3
from datetime import datetime

from backend.db import get_db_path


def create_backup(output_dir: str = "backups") -> str:
    os.makedirs(output_dir, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    dest = os.path.join(output_dir, f"hostel_complaints_{stamp}.db")
    src_conn = sqlite3.connect(get_db_path())
    dst_conn = sqlite3.connect(dest)
    try:
        src_conn.backup(dst_conn)
    finally:
        dst_conn.close()
        src_conn.close()
    return dest


if __name__ == "__main__":
    path = create_backup()
    print(f"Database backup written to {path}")
