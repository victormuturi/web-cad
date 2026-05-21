"""
routers/store.py
================
WebCAD — Package Store / Marketplace endpoints.
Extracted from main.py (Phase 1 decomposition).
"""

from fastapi import APIRouter, HTTPException

router = APIRouter()


@router.get("/store/packages")
async def list_installed_packages():
    """Lists all packages currently installed via the WebCAD Store."""
    from package_store import get_store as get_package_store
    store = get_package_store()
    return {"status": "success", "installed": store.list_installed()}


@router.post("/store/packages/{pkg_id}/install")
async def install_package(pkg_id: str):
    """Installs a WebCAD package and registers its causal node schema."""
    from package_store import get_store as get_package_store
    store = get_package_store()
    store.install(pkg_id)
    return {"status": "success", "package_id": pkg_id, "action": "install"}


@router.post("/store/packages/{pkg_id}/uninstall")
async def uninstall_package(pkg_id: str):
    """Uninstalls a WebCAD package."""
    from package_store import get_store as get_package_store
    store = get_package_store()
    store.uninstall(pkg_id)
    return {"status": "success", "package_id": pkg_id, "action": "uninstall"}
