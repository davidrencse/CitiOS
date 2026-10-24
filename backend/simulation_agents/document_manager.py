"""
Document Manager - Single source of truth for all document processing.

This module handles:
1. Uploading documents to Gemini (once)
2. Caching uploaded files
3. Providing access to parser_agent and chat_agent
4. NO DUPLICATION!
"""

import contextlib
import logging
import os
import threading
import time
from . import llm as genai
from pathlib import Path
from dotenv import load_dotenv
from typing import Dict, List

load_dotenv()

# Configure Google GenAI
API_KEY = os.getenv("GOOGLE_API_KEY")
genai.configure(api_key=API_KEY)

# pypdf warns once per embedded font, which is thousands of lines for a big PDF
logging.getLogger("pypdf").setLevel(logging.ERROR)

# Global storage for uploaded files (shared across all agents)
_uploaded_files: Dict[str, any] = {}
_load_lock = threading.Lock()

# Documents are reduced to plain text once, here, instead of shipping the raw
# PDF with every LLM call: the API rejects requests over 50MB and text is far
# faster. Only a small PDF with no usable text layer (a scan) goes as a file.
MAX_INLINE_PDF_BYTES = 10 * 1024 * 1024
MIN_USABLE_TEXT_CHARS = 1000
DOC_TEXT_CHAR_LIMIT = int(os.getenv("DOC_TEXT_CHAR_LIMIT", "200000"))
# Pages of dense vector artwork (maps, charts) take seconds each to parse and
# hold almost no text. They exhaust this per-page budget and are skipped.
PDF_PAGE_PARSE_BUDGET = 400_000


def _extract_pdf_text(file_path: Path) -> str:
    """Extract text from a PDF, capped at DOC_TEXT_CHAR_LIMIT."""
    try:
        import pypdf

        limits = contextlib.nullcontext()
        if hasattr(pypdf, "apply_configuration") and hasattr(
            pypdf.get_configuration(), "stream_parsing_work_maximum_count"
        ):
            limits = pypdf.apply_configuration(stream_parsing_work_maximum_count=PDF_PAGE_PARSE_BUDGET)

        chunks, total, skipped, pages_read, page_count = [], 0, 0, 0, 0
        with limits:
            reader = pypdf.PdfReader(file_path)
            page_count = len(reader.pages)
            for page in reader.pages:
                pages_read += 1
                try:
                    text = page.extract_text() or ""
                except Exception:
                    skipped += 1
                    continue
                chunks.append(text)
                total += len(text)
                if total >= DOC_TEXT_CHAR_LIMIT:
                    break

        if skipped:
            print(f"⚠️  Skipped {skipped} graphics-only/unreadable page(s) in {file_path.name}")

        text = "\n".join(chunks)[:DOC_TEXT_CHAR_LIMIT]
        if pages_read < page_count:
            text += f"\n[Document truncated: text covers pages 1-{pages_read} of {page_count}]"
        return text
    except Exception as e:
        print(f"⚠️  Text extraction failed for {file_path.name}: {e}")
        return ""


class InlineDocument(dict):
    """Document part usable in generate_content; keeps a .name like genai File.

    Carries the extracted text ("text"). A small PDF without a usable text
    layer carries its raw bytes ("data") and is sent as a real file instead.
    """

    def __init__(self, file_path: Path):
        super().__init__()
        file_path = Path(file_path)
        self.name = str(file_path)
        self.mtime = file_path.stat().st_mtime

        if file_path.suffix.lower() != ".pdf":
            self["text"] = file_path.read_text(errors="replace")[:DOC_TEXT_CHAR_LIMIT]
            return

        text = _extract_pdf_text(file_path)
        if len(text.strip()) < MIN_USABLE_TEXT_CHARS and file_path.stat().st_size <= MAX_INLINE_PDF_BYTES:
            self.update(mime_type="application/pdf", data=file_path.read_bytes())
        else:
            self["text"] = text


# file name -> {"mtime": float, "content": str}
_parsed_context: Dict[str, dict] = {}


def get_documents_dir() -> Path:
    """Get the documents directory path."""
    return Path(__file__).parent.parent / "documents"


def _mtime(path: Path) -> float:
    try:
        return path.stat().st_mtime
    except OSError:
        return 0.0


def upload_documents_to_gemini(force_refresh: bool = False) -> List[any]:
    """
    Load all documents and cache them. (Name kept from the Gemini File API
    days; nothing is uploaded anywhere, documents are read and cached locally.)

    Args:
        force_refresh: If True, re-read even if cached

    Returns:
        List of document parts, most recently modified first
    """
    documents_dir = get_documents_dir()

    if not documents_dir.exists():
        return []

    files = sorted(
        (f for f in documents_dir.glob("*") if f.is_file()),
        key=_mtime,
        reverse=True,
    )

    # One loader at a time: a second caller waits and then hits the cache
    # instead of extracting the same PDF twice.
    with _load_lock:
        current = {str(f) for f in files}
        for stale in [key for key in _uploaded_files if key not in current]:
            del _uploaded_files[stale]

        loaded = []
        for file_path in files:
            file_key = str(file_path)
            cached = _uploaded_files.get(file_key)

            if cached is not None and not force_refresh and cached.mtime == _mtime(file_path):
                loaded.append(cached)
                continue

            try:
                started = time.time()
                document = InlineDocument(file_path)
                _uploaded_files[file_key] = document
                loaded.append(document)
                print(f"✅ Loaded {file_path.name} in {time.time() - started:.1f}s")
            except Exception as e:
                print(f"❌ Error loading {file_path.name}: {e}")

        return loaded


def get_uploaded_files() -> List[any]:
    """Get all uploaded files (loads any that are not cached yet)."""
    return upload_documents_to_gemini()


def _file_mtime(file_name: str) -> float:
    return _mtime(get_documents_dir() / file_name)


def set_parsed_context(file_name: str, context: str):
    """Store parsed context from parser_agent."""
    _parsed_context[file_name] = {"mtime": _file_mtime(file_name), "content": context}
    print(f"💾 Stored parsed context for: {file_name}")


def is_parsed(file_path) -> bool:
    """True if this file was already parsed and hasn't changed since."""
    name = Path(file_path).name
    entry = _parsed_context.get(name)
    return entry is not None and entry["mtime"] == _file_mtime(name)


def get_parsed_context() -> str:
    """Get all parsed context as a single string."""
    if not _parsed_context:
        return ""

    return "\n\n".join([
        f"=== {name} ===\n{entry['content']}"
        for name, entry in list(_parsed_context.items())
    ])


def get_all_context() -> str:
    """
    Get comprehensive context combining:
    - Parsed structured data from parser_agent
    - Raw uploaded files available for Gemini
    """
    parsed = get_parsed_context()

    if not parsed:
        return "No parsed context available. Upload documents first."

    return parsed


def refresh_all():
    """Pick up new or changed documents; drop parsed context that went stale."""
    for name in list(_parsed_context):
        if _parsed_context[name]["mtime"] != _file_mtime(name):
            del _parsed_context[name]
    return upload_documents_to_gemini()


def clear_documents():
    """Delete all documents on disk and wipe every in-memory cache (session reset)."""
    removed = []
    documents_dir = get_documents_dir()
    if documents_dir.exists():
        for file_path in documents_dir.glob("*"):
            if file_path.is_file():
                file_path.unlink(missing_ok=True)
                removed.append(file_path.name)
    _uploaded_files.clear()
    _parsed_context.clear()
    print(f"🧹 Cleared {len(removed)} document(s) and all document caches")
    return removed


def get_document_stats() -> dict:
    """Get statistics about uploaded documents."""
    return {
        "uploaded_count": len(_uploaded_files),
        "parsed_count": len(_parsed_context),
        "uploaded_files": list(_uploaded_files.keys()),
        "parsed_files": list(_parsed_context.keys())
    }


if __name__ == "__main__":
    # Test the document manager
    print("Testing Document Manager...")

    files = upload_documents_to_gemini()
    print(f"\nUploaded {len(files)} files")

    stats = get_document_stats()
    print(f"\nStats: {stats}")
