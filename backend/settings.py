"""Local connection settings. Secret values never leave the backend API."""
import os
import tempfile
import threading
from pathlib import Path

from dotenv import load_dotenv, set_key
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, SecretStr

ENV_PATH = Path(__file__).parent / ".env"
load_dotenv(ENV_PATH)
router = APIRouter(prefix="/settings", tags=["Local setup"])
_write_lock = threading.Lock()
LOCAL_ORIGINS = {"http://localhost:3000", "http://127.0.0.1:3000"}


class ConnectionSettings(BaseModel):
    openai_api_key: SecretStr | None = None
    mapbox_token: SecretStr | None = None
    parallel_api_key: SecretStr | None = None


def connection_status():
    token = os.getenv("MAPBOX_ACCESS_TOKEN", "")
    # Only public Mapbox tokens are intended for the browser.
    public_token = token if token.startswith("pk.") else ""
    return {
        "openai_configured": bool(os.getenv("OPENAI_API_KEY")),
        "mapbox_configured": bool(public_token),
        "parallel_configured": bool(os.getenv("PARALLEL_API_KEY")),
        "mapbox_token": public_token,
    }


@router.get("")
def get_settings(response: Response):
    response.headers["Cache-Control"] = "no-store"
    return connection_status()


@router.post("")
def save_settings(settings: ConnectionSettings, request: Request, response: Response):
    origin = request.headers.get("origin")
    if origin and origin not in LOCAL_ORIGINS:
        raise HTTPException(403, "Connection settings can only be changed from the local workspace.")

    updates = {}
    for field, variable, prefix, label in (
        (settings.openai_api_key, "OPENAI_API_KEY", "sk-", "OpenAI API key"),
        (settings.mapbox_token, "MAPBOX_ACCESS_TOKEN", "pk.", "public Mapbox token"),
        (settings.parallel_api_key, "PARALLEL_API_KEY", "", "Parallel API key"),
    ):
        value = field.get_secret_value().strip() if field else ""
        if not value:
            continue  # Blank fields retain saved values.
        if len(value) > 4096 or any(char.isspace() for char in value) or not value.startswith(prefix):
            raise HTTPException(400, f"Enter a valid {label}" + (f" beginning with {prefix}." if prefix else "."))
        updates[variable] = value

    if updates:
        with _write_lock:
            temporary = None
            try:
                # Atomic replacement preserves other settings and avoids a half-written file.
                with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=ENV_PATH.parent, delete=False) as handle:
                    temporary = Path(handle.name)
                    if ENV_PATH.exists():
                        handle.write(ENV_PATH.read_text(encoding="utf-8"))
                os.chmod(temporary, 0o600)
                for key, value in updates.items():
                    set_key(str(temporary), key, value)
                os.replace(temporary, ENV_PATH)
            except OSError:
                raise HTTPException(500, "Could not save settings. Check that backend/.env is writable.") from None
            finally:
                if temporary and temporary.exists():
                    temporary.unlink()

            os.environ.update(updates)
            # Apply new credentials immediately; no app restart or frontend rebuild.
            from simulation_agents import llm, city_data_agent
            from tools import mapbox_mcp
            if "OPENAI_API_KEY" in updates:
                llm._client = None
            if "MAPBOX_ACCESS_TOKEN" in updates:
                mapbox_mcp.MAPBOX_ACCESS_TOKEN = updates["MAPBOX_ACCESS_TOKEN"]
            if "PARALLEL_API_KEY" in updates:
                city_data_agent.PARALLEL_API_KEY = updates["PARALLEL_API_KEY"]

    response.headers["Cache-Control"] = "no-store"
    return connection_status()
