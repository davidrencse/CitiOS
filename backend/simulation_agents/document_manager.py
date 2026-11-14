"""
Document Manager - Single source of truth for all document processing.

This module handles:
1. Uploading documents to Gemini (once)
2. Caching uploaded files
3. Providing access to parser_agent and chat_agent
4. NO DUPLICATION!
"""

import os
from . import llm as genai
from pathlib import Path
from dotenv import load_dotenv
from typing import Dict, List

load_dotenv()

# Configure Google GenAI
API_KEY = os.getenv("GOOGLE_API_KEY")
genai.configure(api_key=API_KEY)

# Global storage for uploaded files (shared across all agents)
_uploaded_files: Dict[str, any] = {}

# The chat API rejects inline files beyond ~10MB / 100 pages, so bigger PDFs
# are reduced to extracted text once, here, instead of on every LLM call.
MAX_INLINE_PDF_BYTES = 10 * 1024 * 1024
MAX_INLINE_PDF_PAGES = 100
DOC_TEXT_CHAR_LIMIT = int(os.getenv("DOC_TEXT_CHAR_LIMIT", "200000"))


def _extract_pdf_text(file_path: Path) -> tuple:
    """Extract text from a PDF, capped at DOC_TEXT_CHAR_LIMIT. Returns (text, pages)."""
    try:
        from pypdf import PdfReader
        reader = PdfReader(file_path)
        pages = len(reader.pages)
        chunks, total = [], 0
        for page in reader.pages:
            text = page.extract_text() or ""
            chunks.append(text)
            total += len(text)
            if total >= DOC_TEXT_CHAR_LIMIT:
                break
        return "\n".join(chunks)[:DOC_TEXT_CHAR_LIMIT], pages
    except Exception as e:
        print(f"⚠️  Text extraction failed for {file_path.name}: {e}")
        return "", 0


class InlineDocument(dict):
    """Document part usable in generate_content; keeps a .name like genai File.

    Small PDFs keep their raw bytes ("data") and are sent as real files.
    Large PDFs and other files carry extracted text ("text") instead.
    """

    def __init__(self, file_path: Path):
        super().__init__()
        file_path = Path(file_path)
        self.name = str(file_path)

        if file_path.suffix.lower() == ".pdf":
            text, pages = _extract_pdf_text(file_path)
            if text:
                self["text"] = text
            if pages <= MAX_INLINE_PDF_PAGES:
                data = file_path.read_bytes()
                if len(data) <= MAX_INLINE_PDF_BYTES:
                    self.update(mime_type="application/pdf", data=data)
            if not self:
                self["text"] = ""  # keep it a valid part; llm layer explains the failure
        else:
            self["text"] = file_path.read_text(errors="replace")[:DOC_TEXT_CHAR_LIMIT]


# file name -> {"mtime": float, "content": str}
_parsed_context: Dict[str, dict] = {}


def get_documents_dir() -> Path:
    """Get the documents directory path."""
    return Path(__file__).parent.parent / "documents"


def upload_documents_to_gemini(force_refresh: bool = False) -> List[any]:
    """
    Upload all documents to Gemini and cache them.

    Args:
        force_refresh: If True, re-upload even if cached

    Returns:
        List of uploaded Gemini file objects
    """
    global _uploaded_files

    documents_dir = get_documents_dir()

    if not documents_dir.exists():
        print("⚠️  Documents directory does not exist")
        return []

    files = [f for f in documents_dir.glob("*") if f.is_file()]

    if not files:
        print("⚠️  No documents found")
        return []

    print(f"\n{'='*60}")
    print(f"📚 DOCUMENT MANAGER: Processing {len(files)} document(s)")
    print(f"{'='*60}\n")

    uploaded = []

    for file_path in files:
        file_key = str(file_path)

        # Use cached version unless force refresh
        if file_key in _uploaded_files and not force_refresh:
            print(f"✓ Using cached: {file_path.name}")
            uploaded.append(_uploaded_files[file_key])
            continue

        try:
            print(f"⬆️  Uploading: {file_path.name}")
            # Send PDF inline instead of genai.upload_file: the File API's REST
            # discovery endpoint rejects new "AQ." format API keys.
            uploaded_file = InlineDocument(file_path)
            _uploaded_files[file_key] = uploaded_file
            uploaded.append(uploaded_file)
            print(f"✅ Loaded inline: {file_path.name}")

        except Exception as e:
            print(f"❌ Error uploading {file_path.name}: {e}")

    print(f"\n✓ Total uploaded files: {len(uploaded)}")
    print(f"{'='*60}\n")

    return uploaded


def get_uploaded_files() -> List[any]:
    """Get all uploaded files (uploads if not cached)."""
    if not _uploaded_files:
        return upload_documents_to_gemini()
    return list(_uploaded_files.values())


def _file_mtime(file_name: str) -> float:
    path = get_documents_dir() / file_name
    return path.stat().st_mtime if path.exists() else 0.0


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
        for name, entry in _parsed_context.items()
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
    """Reload documents; keep parsed context for files that haven't changed."""
    _uploaded_files.clear()
    for name in list(_parsed_context):
        if _parsed_context[name]["mtime"] != _file_mtime(name):
            del _parsed_context[name]
    print("🔄 Reloaded documents (kept parsed context for unchanged files)")
    return upload_documents_to_gemini(force_refresh=True)


def clear_documents():
    """Delete all documents on disk and wipe every in-memory cache (session reset)."""
    removed = []
    documents_dir = get_documents_dir()
    if documents_dir.exists():
        for file_path in documents_dir.glob("*"):
            if file_path.is_file():
                file_path.unlink()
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
