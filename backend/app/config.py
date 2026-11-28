"""Settings for the pictures-to-3D service (D-014), read once from the repo-root .env and the environment."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Mapping

from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_CORS = ("http://localhost:5173", "http://127.0.0.1:5173")


class ConfigError(RuntimeError):
    pass


def _get(env: Mapping[str, str], name: str) -> str:
    # An empty line in .env must mean "not set", or mock mode never switches on
    return (env.get(name) or "").strip()


@dataclass(frozen=True)
class Settings:
    espresso_api_key: str = ""
    gemini_api_key: str = ""
    gemini_model: str = ""
    out_dir: Path = REPO_ROOT / "out"
    cache_dir: Path = REPO_ROOT / ".cache" / "f13"
    f13_log_path: Path = REPO_ROOT / "logs" / "f13_calls.jsonl"
    cors_origins: tuple[str, ...] = field(default=DEFAULT_CORS)
    # Off by default: in the live ACL run the side view cost about 13 s of waiting and could not be
    # measured, because F13 named its parts differently from the front view (D-016)
    plan_side_views: bool = False

    @property
    def mock_f13(self) -> bool:
        return not self.espresso_api_key

    @property
    def mock_planner(self) -> bool:
        return not self.gemini_api_key

    def require_gemini_model(self) -> str:
        # Checked at first use, not import, so the server still starts in mock mode without it
        if not self.gemini_model:
            raise ConfigError("GEMINI_MODEL is not set: add it to .env next to GEMINI_API_KEY")
        return self.gemini_model

    def __repr__(self) -> str:
        # Keys must never reach a log or a traceback
        return (f"Settings(mock_f13={self.mock_f13}, mock_planner={self.mock_planner}, "
                f"gemini_model={self.gemini_model!r}, out_dir={str(self.out_dir)!r})")


def load_settings(env: Mapping[str, str] | None = None, *, dotenv_path: Path | None = None) -> Settings:
    if env is None:
        # Real environment variables win over .env, so the gate's empty keys force mock mode
        load_dotenv(dotenv_path or REPO_ROOT / ".env", override=False)
        env = os.environ
    origins = tuple(o.strip() for o in _get(env, "CORS_ORIGINS").split(",") if o.strip())
    return Settings(
        espresso_api_key=_get(env, "ESPRESSO_API_KEY") or _get(env, "F13_API_KEY"),  # (D-015)
        gemini_api_key=_get(env, "GEMINI_API_KEY"),
        gemini_model=_get(env, "GEMINI_MODEL"),
        out_dir=Path(_get(env, "OUT_DIR") or REPO_ROOT / "out"),
        cache_dir=Path(_get(env, "F13_CACHE_DIR") or REPO_ROOT / ".cache" / "f13"),
        f13_log_path=Path(_get(env, "F13_LOG_PATH") or REPO_ROOT / "logs" / "f13_calls.jsonl"),
        cors_origins=origins or DEFAULT_CORS,
        plan_side_views=_get(env, "PLAN_SIDE_VIEWS").lower() in ("1", "true", "yes"),
    )


settings = load_settings()
