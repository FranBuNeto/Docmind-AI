import re
import unicodedata
from io import BytesIO
from pathlib import Path

from pypdf import PdfReader
from pypdf.errors import PdfReadError


class DocumentError(ValueError):
    """Raised when an uploaded document cannot be read or contains no text."""


def clean_text(text: str) -> str:
    """Normalize extracted content and remove control characters."""
    normalized = unicodedata.normalize("NFC", text).replace("\x00", "")
    normalized = "".join(
        character
        for character in normalized
        if character in "\n\r\t" or not unicodedata.category(character).startswith("C")
    )
    normalized = normalized.replace("\r\n", "\n").replace("\r", "\n")
    normalized = re.sub(r"[ \t]+", " ", normalized)
    normalized = re.sub(r"\n{3,}", "\n\n", normalized)
    return normalized.strip()


def extract_document_text(filename: str, contents: bytes) -> str:
    """Extract and clean text from a UTF-8 TXT or PDF file."""
    extension = Path(filename).suffix.lower()
    if extension == ".txt":
        try:
            extracted = contents.decode("utf-8-sig")
        except UnicodeDecodeError as error:
            raise DocumentError("O arquivo TXT deve estar codificado em UTF-8.") from error
    elif extension == ".pdf":
        try:
            reader = PdfReader(BytesIO(contents), strict=False)
            if reader.is_encrypted and not reader.decrypt(""):
                raise DocumentError("O PDF está protegido por senha.")
            extracted = "\n\n".join(page.extract_text() or "" for page in reader.pages)
        except (PdfReadError, ValueError, EOFError) as error:
            if isinstance(error, DocumentError):
                raise
            raise DocumentError("Não foi possível ler este PDF.") from error
    else:
        raise DocumentError("Formato não suportado. Envie um arquivo PDF ou TXT.")

    cleaned = clean_text(extracted)
    if not cleaned:
        raise DocumentError("O documento não contém texto legível para análise.")
    return cleaned
