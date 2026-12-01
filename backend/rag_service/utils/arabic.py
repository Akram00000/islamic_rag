"""Arabic text normalisation shared by indexing and querying."""
import re

_TASHKEEL = re.compile(r"[ؐ-ًؚ-ٰٟۖ-ۭ࣓-ࣿـ]")
_NON_WORD = re.compile(r"[^ء-ي0-9a-zA-Z\s]")


def normalize_arabic(text: str) -> str:
    """Strip diacritics and tatweel, unify alef/ya/ta-marbuta/hamza-carrier forms, drop punctuation."""
    t = _TASHKEEL.sub("", text or "")
    t = re.sub("[إأآٱ]", "ا", t).replace("ى", "ي").replace("ة", "ه").replace("ؤ", "و").replace("ئ", "ي")
    t = _NON_WORD.sub(" ", t)
    return re.sub(r"\s+", " ", t).strip()
