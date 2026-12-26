from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles

from backend.app.database import init_db
from backend.app.routes.board import router as board_router
from backend.app.routes.chat import router as chat_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(title="Project Management MVP", lifespan=lifespan)
frontend_export = Path(__file__).resolve().parents[2] / "frontend" / "out"


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/example")
def example() -> dict[str, str]:
    return {"message": "Project Management API"}


app.include_router(board_router)
app.include_router(chat_router)


def index() -> str:
    return """
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Project Management MVP</title>
  </head>
  <body>
    <main>
      <h1>Project Management MVP</h1>
      <p>The FastAPI scaffold is running.</p>
    </main>
  </body>
</html>
"""


if frontend_export.is_dir():
    app.mount(
        "/",
        StaticFiles(directory=frontend_export, html=True),
        name="frontend",
    )
else:
    app.get("/", response_class=HTMLResponse)(index)
