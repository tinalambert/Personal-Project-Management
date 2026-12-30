from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles

from backend.app.database import init_db
from backend.app.routes import auth, boards, cards, chat, users


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(title="Kanban Studio", lifespan=lifespan)
frontend_export = Path(__file__).resolve().parents[2] / "frontend" / "out"


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


for routes in (auth, users, boards, cards, chat):
    app.include_router(routes.router)


def index() -> str:
    return """
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Kanban Studio</title>
  </head>
  <body>
    <main>
      <h1>Kanban Studio</h1>
      <p>The API is running. Build the frontend to use the app here.</p>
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
