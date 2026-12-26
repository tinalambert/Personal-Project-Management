FROM node:22-bookworm-slim AS frontend-build

WORKDIR /frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./
RUN npm run build

FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim AS runtime

WORKDIR /app

COPY pyproject.toml uv.lock* ./
RUN uv sync --frozen --no-dev

COPY backend ./backend
COPY --from=frontend-build /frontend/out ./frontend/out

ENV PATH="/app/.venv/bin:$PATH"
ENV PM_DATABASE_PATH="/data/kanban.sqlite3"
EXPOSE 8000

RUN useradd --system --create-home app && mkdir /data && chown app:app /data
USER app

CMD ["uvicorn", "backend.app.main:app", "--host", "0.0.0.0", "--port", "8000"]
