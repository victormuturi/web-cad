"""
package_store.py — SQLite-backed registry for installed WebCAD store packages.

Schema:  packages(id TEXT PRIMARY KEY, installed_at TEXT)

Usage:
    from package_store import PackageStore
    store = PackageStore()
    store.install("sam-retail-streets")
    store.is_installed("sam-retail-streets")  # True
    store.uninstall("sam-retail-streets")
"""

import sqlite3
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional, List, Dict

_DB_PATH = Path(__file__).parent / "data" / "package_store.db"


class PackageStore:
    def __init__(self, db_path: Optional[str] = None):
        self._db = Path(db_path) if db_path else _DB_PATH
        self._db.parent.mkdir(parents=True, exist_ok=True)
        self._init_db()

    # ── Internal ──────────────────────────────────────────────────────────────

    def _conn(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self._db))
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self) -> None:
        with self._conn() as conn:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS packages (
                    id           TEXT PRIMARY KEY,
                    installed_at TEXT NOT NULL
                )
            """)
            conn.commit()

    # ── Public API ────────────────────────────────────────────────────────────

    def install(self, pkg_id: str) -> None:
        with self._conn() as conn:
            conn.execute(
                "INSERT OR REPLACE INTO packages (id, installed_at) VALUES (?, ?)",
                (pkg_id, datetime.now(timezone.utc).isoformat()),
            )
            conn.commit()

    def uninstall(self, pkg_id: str) -> None:
        with self._conn() as conn:
            conn.execute("DELETE FROM packages WHERE id = ?", (pkg_id,))
            conn.commit()

    def is_installed(self, pkg_id: str) -> bool:
        with self._conn() as conn:
            row = conn.execute(
                "SELECT 1 FROM packages WHERE id = ?", (pkg_id,)
            ).fetchone()
            return row is not None

    def list_installed(self) -> List[Dict]:
        with self._conn() as conn:
            rows = conn.execute(
                "SELECT id, installed_at FROM packages ORDER BY installed_at DESC"
            ).fetchall()
            return [dict(r) for r in rows]


# Module-level singleton
_store = PackageStore()


def get_store() -> PackageStore:
    return _store
