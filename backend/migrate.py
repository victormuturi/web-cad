import sqlite3
import os

DB_FILE = "backend/cad.db"

def migrate():
    if not os.path.exists(DB_FILE):
        print("No database file found to migrate.")
        return

    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()

    # Check columns in bookmarks
    cursor.execute("PRAGMA table_info(bookmarks)")
    columns = [info[1] for info in cursor.fetchall()]
    
    print(f"Current bookmarks columns: {columns}")

    if 'folder_id' not in columns:
        print("Adding folder_id column...")
        try:
            cursor.execute("ALTER TABLE bookmarks ADD COLUMN folder_id INTEGER")
        except Exception as e:
            print(f"Error adding folder_id: {e}")

    if 'preview_url' not in columns:
        print("Adding preview_url column...")
        try:
            cursor.execute("ALTER TABLE bookmarks ADD COLUMN preview_url VARCHAR")
        except Exception as e:
            print(f"Error adding preview_url: {e}")

    if 'site_id' not in columns:
        print("Adding site_id column...")
        try:
            cursor.execute("ALTER TABLE bookmarks ADD COLUMN site_id VARCHAR")
        except Exception as e:
            print(f"Error adding site_id: {e}")

    # Check folders table columns
    cursor.execute("PRAGMA table_info(folders)")
    f_columns = [info[1] for info in cursor.fetchall()]
    print(f"Current folders columns: {f_columns}")
    if f_columns:
        if 'tool_ids' not in f_columns:
            print("Adding tool_ids column to folders...")
            try:
                cursor.execute("ALTER TABLE folders ADD COLUMN tool_ids JSON DEFAULT '[]'")
            except Exception as e:
                print(f"Error adding tool_ids: {e}")
        if 'workspace' not in f_columns:
            print("Adding workspace column to folders...")
            try:
                cursor.execute("ALTER TABLE folders ADD COLUMN workspace VARCHAR DEFAULT 'analyze'")
            except Exception as e:
                print(f"Error adding workspace: {e}")

    # Check sites table columns
    cursor.execute("PRAGMA table_info(sites)")
    s_columns = [info[1] for info in cursor.fetchall()]
    print(f"Current sites columns: {s_columns}")
    if s_columns and 'workspace' not in s_columns:
        print("Adding workspace column to sites...")
        try:
            cursor.execute("ALTER TABLE sites ADD COLUMN workspace VARCHAR DEFAULT 'urban-lab'")
        except Exception as e:
            print(f"Error adding workspace to sites: {e}")

    conn.commit()
    conn.close()
    print("Migration check complete.")

if __name__ == "__main__":
    migrate()
