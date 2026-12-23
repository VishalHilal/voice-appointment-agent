# syntax=docker/dockerfile:1

FROM python:3.12-slim AS base

ENV PYTHONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy

WORKDIR /app

COPY --from=ghcr.io/astral-sh/uv:0.10.0 /uv /uvx /bin/

COPY pyproject.toml uv.lock .python-version ./
RUN uv sync --frozen --no-dev --no-install-project

COPY alembic.ini ./
COPY alembic ./alembic
COPY src ./src
COPY app ./app
RUN uv sync --frozen --no-dev

RUN useradd --create-home --uid 1001 appuser && chown -R appuser:appuser /app
USER appuser

CMD ["sh", "-c", "uv run --no-sync alembic upgrade head && uv run --no-sync python -m app.seed && exec uv run --no-sync python -m app.agent start"]
