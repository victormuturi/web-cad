import os
import shutil
import sqlite3

def cleanup():
    # Detect current directory
    cwd = os.getcwd()
    print(f"Starting cleanup in {cwd}...")

    # Files/Dirs to remove
    to_delete = [
        "backend/cad.db",
        "backend/cad_data.json",
        "backend/cache",
        "cache",
        "backend/data/streetview_images",
        "backend/backend.log",
        "backend/backend_debug.log",
        "backend.log",
        "backend_debug.log",
        "backend.pid",
        "frontend.pid"
    ]
    
    for path in to_delete:
        full_path = os.path.join(cwd, path)
        if os.path.exists(full_path):
            print(f"Removing {path}...")
            try:
                if os.path.isdir(full_path):
                    shutil.rmtree(full_path)
                else:
                    os.remove(full_path)
            except Exception as e:
                print(f"Error removing {path}: {e}")
    
    print("\nCleanup complete.")
    print("Database, caches, and session data have been wiped.")
    print("Please restart your backend and frontend servers.")

if __name__ == "__main__":
    cleanup()
