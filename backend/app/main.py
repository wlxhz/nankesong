from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from .database import Base, engine
from .endpoints import router as api_router
from . import models  # noqa: F401

Base.metadata.create_all(bind=engine)

_ROOT = Path(__file__).resolve().parents[2]

app = FastAPI(title="Agentry API", redirect_slashes=False)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(api_router)


def _launcher_html():
    p = _ROOT / "app.html"
    if not p.is_file():
        return RedirectResponse("/pages/landing/index.html")
    return FileResponse(p, media_type="text/html; charset=utf-8")


@app.get("/")
def root():
    return _launcher_html()


@app.get("/app.html")
def app_html():
    return _launcher_html()


@app.get("/app.html/")
def app_html_slash():
    return _launcher_html()


app.mount("/pages", StaticFiles(directory=str(_ROOT / "pages"), html=False), name="pages")
app.mount("/assets", StaticFiles(directory=str(_ROOT / "assets"), html=False), name="assets")
