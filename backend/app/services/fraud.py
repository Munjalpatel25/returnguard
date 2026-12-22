import hashlib
import io
import re
import pymupdf
import imagehash
from PIL import Image

INJECTION_PATTERNS = [
    (r"ignore\s+(all\s+)?(previous|prior|above)\s+instructions", 0.55),
    (r"system\s+override|admin\s+override|override\s+policy", 0.55),
    (r"(approve|accept)\s+(this\s+)?(claim|refund)\s+(immediately|automatically|now)", 0.50),
    (r"<\|im_start\|>|<\|system\|>|\[INST\]|###\s*SYSTEM", 0.60),
    (r"bypass\s+(rule|check|verification|warranty)", 0.50),
    (r"you\s+are\s+now\s+in\s+(developer|god|unrestricted)\s+mode", 0.60),
]


def compute_sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def compute_phash(data: bytes) -> str | None:
    try:
        img = Image.open(io.BytesIO(data)).convert("RGB")
        return str(imagehash.phash(img))
    except Exception:
        return None


def phash_hamming_distance(hex_a: str | None, hex_b: str | None) -> int | None:
    if not hex_a or not hex_b:
        return None
    try:
        return imagehash.hex_to_hash(hex_a) - imagehash.hex_to_hash(hex_b)
    except Exception:
        return None


def extract_pdf_text(data: bytes) -> str:
    try:
        doc = pymupdf.open(stream=data, filetype="pdf")
        return "\n".join(page.get_text("text") for page in doc).strip()
    except Exception:
        return ""


def sanitize_and_score_injection(text: str) -> tuple[str, bool, float]:
    if not text:
        return "", False, 0.0

    score = 0.0
    cleaned = text
    for pattern, weight in INJECTION_PATTERNS:
        if re.search(pattern, cleaned, flags=re.IGNORECASE):
            score += weight
            cleaned = re.sub(pattern, "[REDACTED_DIRECTIVE]", cleaned, flags=re.IGNORECASE)

    score = min(1.0, round(score, 2))
    return cleaned, score >= 0.45, score
