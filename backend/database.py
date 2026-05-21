
from sqlalchemy import create_engine, Column, Integer, String, Float, JSON, DateTime
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker
from datetime import datetime

import os
db_path = os.path.join(os.path.dirname(__file__), "cad.db")
SQLALCHEMY_DATABASE_URL = f"sqlite:///{db_path}"

engine = create_engine(
    SQLALCHEMY_DATABASE_URL, connect_args={"check_same_thread": False}
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()

class Site(Base):
    __tablename__ = "sites"

    id = Column(String, primary_key=True, index=True)
    name = Column(String, index=True)
    points = Column(JSON)  # List of {lat, lng}
    center = Column(JSON)  # {lat, lng}
    area = Column(Float)
    perimeter = Column(Float)
    
    # Analysis Data stored as a large JSON blob
    # This includes roads, transportHotspots, siteContext, etc.
    analysis_data = Column(JSON, default={})
    folder_id = Column(Integer, index=True, nullable=True)  # Project association
    workspace = Column(String, default='urban-lab')  # Tracking source workspace
    
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class Search(Base):
    __tablename__ = "searches"

    id = Column(Integer, primary_key=True, index=True)
    query = Column(String)
    lat = Column(Float)
    lng = Column(Float)
    timestamp = Column(DateTime, default=datetime.utcnow)

class Bookmark(Base):
    __tablename__ = "bookmarks"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String)
    address = Column(String)
    lat = Column(Float)
    lng = Column(Float)
    folder_id = Column(Integer, index=True, nullable=True)
    site_id = Column(String, index=True, nullable=True) # Reference to associated site boundary
    preview_url = Column(String, nullable=True)
    timestamp = Column(DateTime, default=datetime.utcnow)

class Folder(Base):
    __tablename__ = "folders"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String)
    phase = Column(Integer, default=1) # 1 or 2
    tool_ids = Column(JSON, default=[]) # List of active module/tool IDs
    workspace = Column(String, default='analyze') # Tracking source workspace
    created_at = Column(DateTime, default=datetime.utcnow)

class QueryLog(Base):
    __tablename__ = "query_logs"

    id = Column(Integer, primary_key=True, index=True)
    query_text = Column(String, index=True)
    location_context = Column(JSON, nullable=True) # {lat, lng, city}
    tags = Column(JSON, nullable=True) # Extracted layers / tags
    response_payload = Column(JSON, nullable=True)
    confidence = Column(Float, nullable=True) 
    cluster_id = Column(String, index=True, nullable=True)
    timestamp = Column(DateTime, default=datetime.utcnow)

