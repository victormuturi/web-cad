"""
routers/persistence.py
======================
WebCAD — Site, Bookmark, Folder, and Search CRUD endpoints.
Extracted from main.py (Phase 1 decomposition).

All DB models live in database.py. All schemas (Pydantic) are defined here
alongside the routes that use them so each router is fully self-contained.
"""

from fastapi import APIRouter, Depends, HTTPException, Body
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import List, Optional
from datetime import datetime

from database import SessionLocal, Site as SiteModel, Search as SearchModel, \
    Bookmark as BookmarkModel, Folder as FolderModel

router = APIRouter()


# ── DB Dependency ─────────────────────────────────────────────────────────────

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# ── Pydantic Schemas ──────────────────────────────────────────────────────────

class SiteCreate(BaseModel):
    id: str
    name: str
    points: List[dict]
    center: dict
    area: float
    perimeter: float
    analysis_data: Optional[dict] = {}
    folder_id: Optional[int] = None
    workspace: Optional[str] = 'urban-lab'


class SearchCreate(BaseModel):
    query: str
    lat: float
    lng: float


class BookmarkCreate(BaseModel):
    name: str
    address: str
    lat: float
    lng: float
    folder_id: Optional[int] = None
    site_id: Optional[str] = None
    preview_url: Optional[str] = None


class FolderCreate(BaseModel):
    name: str
    phase: Optional[int] = 1
    tool_ids: Optional[List[str]] = []
    workspace: Optional[str] = 'analyze'


class FolderUpdate(BaseModel):
    name: Optional[str] = None
    phase: Optional[int] = None
    tool_ids: Optional[List[str]] = None


# ── Sites ─────────────────────────────────────────────────────────────────────

@router.get("/analysis/sites")
def get_sites(folder_id: Optional[int] = None, db: Session = Depends(get_db)):
    if folder_id is not None:
        return db.query(SiteModel).filter(SiteModel.folder_id == folder_id).all()
    return db.query(SiteModel).all()


@router.post("/analysis/sites")
def save_site(site: SiteCreate, db: Session = Depends(get_db)):
    db_site = db.query(SiteModel).filter(SiteModel.id == site.id).first()
    if db_site:
        db_site.name = site.name  # type: ignore
        db_site.points = site.points  # type: ignore
        db_site.center = site.center  # type: ignore
        db_site.area = site.area  # type: ignore
        db_site.perimeter = site.perimeter  # type: ignore
        db_site.analysis_data = site.analysis_data  # type: ignore
        if site.folder_id is not None:
            db_site.folder_id = site.folder_id  # type: ignore
        db_site.workspace = site.workspace  # type: ignore
    else:
        db_site = SiteModel(**site.dict())
        db.add(db_site)
    db.commit()
    db.refresh(db_site)
    return db_site


@router.delete("/analysis/sites/{site_id}")
def delete_site(site_id: str, confirm: bool = False, db: Session = Depends(get_db)):
    if not confirm:
        raise HTTPException(status_code=400,
                            detail="Special permission required. Provide 'confirm=true'.")
    db_site = db.query(SiteModel).filter(SiteModel.id == site_id).first()
    if not db_site:
        raise HTTPException(status_code=404, detail="Site not found")
    db.delete(db_site)
    db.commit()
    try:
        from sqlalchemy import text
        db.execute(text("VACUUM"))
    except Exception as e:
        print(f"[Persistence] VACUUM failed (non-fatal): {e}")
    return {"message": "Site and all related analysis data purged"}


# ── Searches ──────────────────────────────────────────────────────────────────

@router.get("/analysis/searches")
def get_searches(db: Session = Depends(get_db)):
    return db.query(SearchModel).order_by(SearchModel.timestamp.desc()).limit(20).all()


@router.post("/analysis/searches")
def log_search(search: SearchCreate, db: Session = Depends(get_db)):
    db_search = SearchModel(**search.dict())
    db.add(db_search)
    db.commit()
    db.refresh(db_search)
    return db_search


# ── Bookmarks ─────────────────────────────────────────────────────────────────

@router.get("/analysis/bookmarks")
def get_bookmarks(folder_id: Optional[int] = None, db: Session = Depends(get_db)):
    query = db.query(BookmarkModel)
    if folder_id is not None:
        query = query.filter(BookmarkModel.folder_id == folder_id)
    return query.order_by(BookmarkModel.timestamp.desc()).all()


@router.post("/analysis/bookmarks")
def save_bookmark(bookmark: BookmarkCreate, db: Session = Depends(get_db)):
    existing = db.query(BookmarkModel).filter(
        BookmarkModel.address == bookmark.address).first()
    if existing:
        existing.name = bookmark.name  # type: ignore
        existing.lat = bookmark.lat  # type: ignore
        existing.lng = bookmark.lng  # type: ignore
        existing.folder_id = bookmark.folder_id  # type: ignore
        existing.site_id = bookmark.site_id  # type: ignore
        existing.preview_url = bookmark.preview_url  # type: ignore
        existing.timestamp = datetime.utcnow()  # type: ignore
        db.commit()
        db.refresh(existing)
        return existing
    db_bookmark = BookmarkModel(**bookmark.dict())
    db.add(db_bookmark)
    db.commit()
    db.refresh(db_bookmark)
    return db_bookmark


@router.delete("/analysis/bookmarks/{bookmark_id}")
def delete_bookmark(bookmark_id: int, db: Session = Depends(get_db)):
    db_bookmark = db.query(BookmarkModel).filter(BookmarkModel.id == bookmark_id).first()
    if not db_bookmark:
        raise HTTPException(status_code=404, detail="Bookmark not found")
    db.delete(db_bookmark)
    db.commit()
    return {"message": "Bookmark deleted"}


# ── Folders ───────────────────────────────────────────────────────────────────

@router.get("/analysis/folders")
def get_folders(db: Session = Depends(get_db)):
    return db.query(FolderModel).all()


@router.post("/analysis/folders")
def create_folder(folder: FolderCreate, db: Session = Depends(get_db)):
    db_folder = FolderModel(
        name=folder.name,
        phase=folder.phase,
        tool_ids=folder.tool_ids,
        workspace=folder.workspace,
    )
    db.add(db_folder)
    db.commit()
    db.refresh(db_folder)
    return db_folder


@router.get("/analysis/folders/{folder_id}")
def get_folder(folder_id: int, db: Session = Depends(get_db)):
    db_folder = db.query(FolderModel).filter(FolderModel.id == folder_id).first()
    if not db_folder:
        raise HTTPException(status_code=404, detail="Folder not found")
    bookmarks = db.query(BookmarkModel).filter(
        BookmarkModel.folder_id == folder_id).all()
    return {
        "id": db_folder.id,
        "name": db_folder.name,
        "phase": db_folder.phase,
        "tool_ids": db_folder.tool_ids,
        "created_at": db_folder.created_at,
        "bookmarks": bookmarks,
    }


@router.patch("/analysis/folders/{folder_id}")
def update_folder(folder_id: int, folder: FolderUpdate, db: Session = Depends(get_db)):
    db_folder = db.query(FolderModel).filter(FolderModel.id == folder_id).first()
    if not db_folder:
        raise HTTPException(status_code=404, detail="Folder not found")
    for key, value in folder.dict(exclude_unset=True).items():
        setattr(db_folder, key, value)
    db.commit()
    db.refresh(db_folder)
    return db_folder


@router.delete("/analysis/folders/{folder_id}")
def delete_folder(folder_id: int, db: Session = Depends(get_db)):
    db_folder = db.query(FolderModel).filter(FolderModel.id == folder_id).first()
    if not db_folder:
        raise HTTPException(status_code=404, detail="Folder not found")
    db.query(SiteModel).filter(SiteModel.folder_id == folder_id).delete()
    db.query(BookmarkModel).filter(BookmarkModel.folder_id == folder_id).delete()
    db.delete(db_folder)
    db.commit()
    return {"message": "Folder and all contents deleted"}
