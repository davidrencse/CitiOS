"""
Small OpenAI-backed stand-in for the parts of google.generativeai the agents use.

Agents import this as `genai`, so GenerativeModel / generate_content / start_chat /
send_message keep working unchanged. The model name passed in is ignored; set
OPENAI_MODEL in .env to change it.
"""

import base64
import os

from dotenv import load_dotenv
from openai import OpenAI

load_dotenv()

DEFAULT_MODEL = os.getenv("OPENAI_MODEL", "gpt-4.1-mini")
_client = None


def _get_client() -> OpenAI:
    global _client
    if _client is None:
        # Default timeout is 600s; fail fast instead so callers don't hang
        _client = OpenAI(timeout=120.0)  # reads OPENAI_API_KEY
    return _client


def configure(**_kwargs):
    """No-op kept so existing genai.configure(...) calls still work."""


def _part(p):
    if isinstance(p, dict) and ("data" in p or "text" in p):  # InlineDocument from document_manager
        name = os.path.basename(getattr(p, "name", "document.pdf"))
        if "data" in p:  # small enough to send as a real file
            b64 = base64.b64encode(p["data"]).decode()
            mime = p.get("mime_type", "application/pdf")
            return {"type": "file", "file": {"filename": name, "file_data": f"data:{mime};base64,{b64}"}}
        text = p.get("text") or f"[No text could be extracted from {name}]"
        return {"type": "text", "text": f"--- Document: {name} ---\n{text}\n--- End of document: {name} ---"}
    return {"type": "text", "text": str(p)}


def _content(parts):
    if not isinstance(parts, (list, tuple)):
        parts = [parts]
    return [_part(p) for p in parts]


class _Response:
    def __init__(self, text):
        self.text = text


class GenerativeModel:
    def __init__(self, model_name=None, generation_config=None, **_kwargs):
        cfg = generation_config or {}
        self.kwargs = {}
        if "temperature" in cfg:
            self.kwargs["temperature"] = cfg["temperature"]
        if cfg.get("response_mime_type") == "application/json":
            self.kwargs["response_format"] = {"type": "json_object"}

    def _run(self, messages, stream):
        resp = _get_client().chat.completions.create(
            model=DEFAULT_MODEL, messages=messages, stream=stream, **self.kwargs
        )
        if not stream:
            return _Response(resp.choices[0].message.content or "")
        return (
            _Response(c.choices[0].delta.content)
            for c in resp
            if c.choices and c.choices[0].delta.content
        )

    def generate_content(self, parts, stream=False):
        return self._run([{"role": "user", "content": _content(parts)}], stream)

    def start_chat(self, history=None):
        return _Chat(self, history or [])


class _Chat:
    def __init__(self, model, history):
        self.model = model
        self.messages = []
        for m in history:
            parts = m.get("parts", [])
            if m.get("role") in ("model", "assistant"):
                text = "\n".join(str(p) for p in parts if isinstance(p, str))
                self.messages.append({"role": "assistant", "content": text})
            else:
                self.messages.append({"role": "user", "content": _content(parts)})

    def send_message(self, parts, stream=False):
        return self.model._run(self.messages + [{"role": "user", "content": _content(parts)}], stream)
