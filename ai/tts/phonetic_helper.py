"""
ReelNex TTS — Phonetic Helper for Tamil Voice Quality

Pre-processes text before sending to F5-TTS to improve pronunciation
accuracy for Tamil, mixed Tamil-English (Tanglish), and brand names.

Features:
  - Maps English brand names/acronyms to phonetic Tamil equivalents
  - Handles Tanglish (mixed Tamil-English) text normalization
  - Expands numbers, abbreviations, and symbols for natural speech
  - Language-aware processing pipeline

Usage:
  from phonetic_helper import preprocess_text
  cleaned = preprocess_text("GTRC Academy-ல join பண்ணுங்க", lang="ta")
  # → "ஜிடிஆர்சி அகாடமி-ல ஜாயின் பண்ணுங்க"
"""

import re
import unicodedata
from typing import Optional


# ═══════════════════════════════════════════════════════════════════════════════
# PHONETIC MAPPINGS: English → Tamil phonetic equivalents
# ═══════════════════════════════════════════════════════════════════════════════

# Brand names and common proper nouns
BRAND_MAP_TAMIL: dict[str, str] = {
    # Education / Institutions
    "GTRC": "ஜிடிஆர்சி",
    "Academy": "அகாடமி",
    "University": "யூனிவர்சிட்டி",
    "College": "காலேஜ்",
    "Institute": "இன்ஸ்டிட்யூட்",
    "School": "ஸ்கூல்",
    "IIT": "ஐஐடி",
    "IIM": "ஐஐஎம்",
    "NEET": "நீட்",
    "JEE": "ஜேஇஇ",
    "UPSC": "யுபிஎஸ்சி",
    "TNPSC": "டிஎன்பிஎஸ்சி",

    # Technology
    "AI": "ஏஐ",
    "ML": "எம்எல்",
    "API": "ஏபிஐ",
    "GPU": "ஜிபியூ",
    "CPU": "சிபியூ",
    "RAM": "ராம்",
    "SSD": "எஸ்எஸ்டி",
    "USB": "யூஎஸ்பி",
    "WiFi": "வைஃபை",
    "Bluetooth": "புளூடூத்",
    "Android": "ஆண்ட்ராய்ட்",
    "iPhone": "ஐஃபோன்",
    "Google": "கூகுள்",
    "YouTube": "யூடியூப்",
    "Instagram": "இன்ஸ்டாகிராம்",
    "WhatsApp": "வாட்ஸ்ஆப்",
    "Facebook": "ஃபேஸ்புக்",
    "Twitter": "ட்விட்டர்",
    "Telegram": "டெலிகிராம்",
    "Microsoft": "மைக்ரோசாஃப்ட்",
    "Amazon": "அமேசான்",
    "Netflix": "நெட்ஃபிளிக்ஸ்",
    "Software": "சாஃப்ட்வேர்",
    "Hardware": "ஹார்ட்வேர்",
    "Website": "வெப்சைட்",
    "Online": "ஆன்லைன்",
    "Offline": "ஆஃப்லைன்",
    "Download": "டவுன்லோட்",
    "Upload": "அப்லோட்",
    "Server": "சர்வர்",
    "Database": "டேட்டாபேஸ்",

    # Business / Finance
    "CEO": "சிஇஓ",
    "CTO": "சிடிஓ",
    "CFO": "சிஎஃப்ஓ",
    "MBA": "எம்பிஏ",
    "EMI": "இஎம்ஐ",
    "GST": "ஜிஎஸ்டி",
    "PAN": "பான்",
    "ATM": "ஏடிஎம்",
    "UPI": "யூபிஐ",
    "SBI": "எஸ்பிஐ",
    "RBI": "ஆர்பிஐ",
    "Bank": "பேங்க்",
    "Insurance": "இன்ஷூரன்ஸ்",
    "Investment": "இன்வெஸ்ட்மென்ட்",

    # Common English words in Tamil context
    "Class": "கிளாஸ்",
    "Course": "கோர்ஸ்",
    "Video": "வீடியோ",
    "Audio": "ஆடியோ",
    "Student": "ஸ்டூடென்ட்",
    "Teacher": "டீச்சர்",
    "Training": "ட்ரெயினிங்",
    "Certificate": "சர்ட்டிஃபிகேட்",
    "Batch": "பேட்ச்",
    "Free": "ஃப்ரீ",
    "Offer": "ஆஃபர்",
    "Discount": "டிஸ்கவுண்ட்",
    "Premium": "பிரீமியம்",
    "Subscribe": "சப்ஸ்கிரைப்",
    "Channel": "சேனல்",
    "Like": "லைக்",
    "Share": "ஷேர்",
    "Comment": "காமென்ட்",
    "Follow": "ஃபாலோ",
    "Join": "ஜாயின்",
    "Link": "லிங்க்",
    "Click": "கிளிக்",
    "Success": "சக்சஸ்",
    "Business": "பிஸினஸ்",
    "Company": "கம்பெனி",
    "Project": "ப்ராஜெக்ட்",
    "Result": "ரிசல்ட்",
    "Percent": "பர்சென்ட்",
    "Exam": "எக்ஸாம்",
    "Test": "டெஸ்ட்",
    "Pass": "பாஸ்",
    "Fail": "ஃபெயில்",
    "Mark": "மார்க்",
    "Score": "ஸ்கோர்",
    "Rank": "ராங்க்",
    "Coaching": "கோச்சிங்",
    "Interview": "இன்டர்வியூ",
    "Resume": "ரெஸ்யூமே",
    "Salary": "சாலரி",
    "Package": "பேக்கேஜ்",
    "Experience": "எக்ஸ்பீரியன்ஸ்",
}

# Individual English letters → Tamil phonetic pronunciation
LETTER_MAP_TAMIL: dict[str, str] = {
    "A": "ஏ", "B": "பி", "C": "சி", "D": "டி", "E": "இ",
    "F": "எஃப்", "G": "ஜி", "H": "எச்", "I": "ஐ", "J": "ஜே",
    "K": "கே", "L": "எல்", "M": "எம்", "N": "என்", "O": "ஓ",
    "P": "பி", "Q": "கியூ", "R": "ஆர்", "S": "எஸ்", "T": "டி",
    "U": "யூ", "V": "வி", "W": "டபிள்யூ", "X": "எக்ஸ்", "Y": "வை",
    "Z": "இசட்",
}

# Number words in Tamil
TAMIL_NUMBERS: dict[int, str] = {
    0: "பூஜ்ஜியம்", 1: "ஒன்று", 2: "இரண்டு", 3: "மூன்று",
    4: "நான்கு", 5: "ஐந்து", 6: "ஆறு", 7: "ஏழு",
    8: "எட்டு", 9: "ஒன்பது", 10: "பத்து",
    11: "பதினொன்று", 12: "பன்னிரண்டு", 13: "பதிமூன்று",
    14: "பதினான்கு", 15: "பதினைந்து", 16: "பதினாறு",
    17: "பதினேழு", 18: "பதினெட்டு", 19: "பத்தொன்பது",
    20: "இருபது", 30: "முப்பது", 40: "நாற்பது",
    50: "ஐம்பது", 60: "அறுபது", 70: "எழுபது",
    80: "எண்பது", 90: "தொண்ணூறு", 100: "நூறு",
    1000: "ஆயிரம்", 100000: "லட்சம்", 10000000: "கோடி",
}

# Symbols to spoken Tamil
SYMBOL_MAP_TAMIL: dict[str, str] = {
    "%": " சதவீதம் ",
    "₹": " ரூபாய் ",
    "$": " டாலர் ",
    "&": " மற்றும் ",
    "+": " பிளஸ் ",
    "=": " சமம் ",
    "@": " அட் ",
    "#": " ஹேஷ் ",
    "/": " ஸ்லாஷ் ",
}

# Symbols to spoken English
SYMBOL_MAP_ENGLISH: dict[str, str] = {
    "%": " percent ",
    "₹": " rupees ",
    "$": " dollars ",
    "&": " and ",
    "+": " plus ",
    "=": " equals ",
    "@": " at ",
    "#": " hash ",
}


# ═══════════════════════════════════════════════════════════════════════════════
# CORE PROCESSING FUNCTIONS
# ═══════════════════════════════════════════════════════════════════════════════

def _is_tamil_char(char: str) -> bool:
    """Check if a character is in the Tamil Unicode block (U+0B80–U+0BFF)."""
    return "\u0B80" <= char <= "\u0BFF"


def _detect_language(text: str) -> str:
    """
    Auto-detect primary language of text.

    Returns:
        'ta' for Tamil, 'hi' for Hindi, 'en' for English, 'tanglish' for mixed.
    """
    tamil_chars = sum(1 for c in text if _is_tamil_char(c))
    devanagari_chars = sum(1 for c in text if "\u0900" <= c <= "\u097F")
    latin_chars = sum(1 for c in text if c.isascii() and c.isalpha())
    total_alpha = tamil_chars + devanagari_chars + latin_chars

    if total_alpha == 0:
        return "en"

    tamil_ratio = tamil_chars / total_alpha
    devanagari_ratio = devanagari_chars / total_alpha
    latin_ratio = latin_chars / total_alpha

    if devanagari_ratio > 0.5:
        return "hi"
    if tamil_ratio > 0.7:
        return "ta"
    if latin_ratio > 0.9:
        return "en"
    if tamil_ratio > 0.2 and latin_ratio > 0.2:
        return "tanglish"

    return "ta" if tamil_ratio > latin_ratio else "en"


def _expand_acronym_tamil(acronym: str) -> str:
    """
    Expand an unknown acronym letter-by-letter into Tamil phonetics.

    Example: "ABC" → "ஏபிசி"
    """
    return "".join(LETTER_MAP_TAMIL.get(ch, ch) for ch in acronym.upper())


def _number_to_tamil(num: int) -> str:
    """
    Convert an integer to Tamil word form.

    Handles numbers up to crores (10 million).
    """
    if num in TAMIL_NUMBERS:
        return TAMIL_NUMBERS[num]

    if num < 0:
        return "மைனஸ் " + _number_to_tamil(abs(num))

    parts = []

    if num >= 10000000:
        crores = num // 10000000
        parts.append(_number_to_tamil(crores) + " கோடி")
        num %= 10000000

    if num >= 100000:
        lakhs = num // 100000
        parts.append(_number_to_tamil(lakhs) + " லட்சம்")
        num %= 100000

    if num >= 1000:
        thousands = num // 1000
        parts.append(_number_to_tamil(thousands) + " ஆயிரம்")
        num %= 1000

    if num >= 100:
        hundreds = num // 100
        parts.append(_number_to_tamil(hundreds) + " நூறு")
        num %= 100

    if num > 0:
        if num in TAMIL_NUMBERS:
            parts.append(TAMIL_NUMBERS[num])
        else:
            tens = (num // 10) * 10
            ones = num % 10
            if tens in TAMIL_NUMBERS:
                word = TAMIL_NUMBERS[tens]
                if ones > 0:
                    word += " " + TAMIL_NUMBERS[ones]
                parts.append(word)
            else:
                parts.append(str(num))

    return " ".join(parts)


def _replace_brands_tamil(text: str) -> str:
    """
    Replace known English brand names/words with Tamil phonetic equivalents.

    Uses word-boundary aware matching (case-insensitive).
    """
    # Sort by length descending to match longer phrases first
    sorted_brands = sorted(BRAND_MAP_TAMIL.keys(), key=len, reverse=True)

    for brand in sorted_brands:
        # Case-insensitive word boundary match
        pattern = re.compile(r'\b' + re.escape(brand) + r'\b', re.IGNORECASE)
        text = pattern.sub(BRAND_MAP_TAMIL[brand], text)

    return text


def _replace_unknown_acronyms_tamil(text: str) -> str:
    """
    Find remaining all-caps words (2-6 chars) and expand letter-by-letter.

    Skips acronyms already in the brand map (they've been replaced).
    """
    def expand_match(match: re.Match) -> str:
        acronym = match.group(0)
        # Only expand if it looks like an acronym (all caps, 2-6 chars)
        if len(acronym) >= 2:
            return _expand_acronym_tamil(acronym)
        return acronym

    # Match all-caps words that are 2-6 characters
    text = re.sub(r'\b[A-Z]{2,6}\b', expand_match, text)
    return text


def _expand_numbers_tamil(text: str) -> str:
    """Convert digit sequences to Tamil number words."""
    def replace_number(match: re.Match) -> str:
        num_str = match.group(0)
        # Handle phone numbers (10+ digits) — read digit by digit
        if len(num_str) >= 10:
            return " ".join(TAMIL_NUMBERS.get(int(d), d) for d in num_str)
        try:
            num = int(num_str)
            return _number_to_tamil(num)
        except (ValueError, KeyError):
            return num_str

    return re.sub(r'\d+', replace_number, text)


def _expand_numbers_english(text: str) -> str:
    """
    Minimal number expansion for English — F5-TTS handles most cases,
    but we normalize edge cases like ₹ and % placement.
    """
    # Just ensure symbols are spaced properly
    for symbol, word in SYMBOL_MAP_ENGLISH.items():
        text = text.replace(symbol, word)
    return text


def _expand_symbols_tamil(text: str) -> str:
    """Replace symbols with their Tamil spoken equivalents."""
    for symbol, word in SYMBOL_MAP_TAMIL.items():
        text = text.replace(symbol, word)
    return text


def _normalize_punctuation(text: str) -> str:
    """
    Normalize punctuation for TTS — ensure clean pauses.

    - Multiple dots → single pause
    - Normalize quotes and dashes
    - Remove emojis (TTS can't pronounce them)
    """
    # Remove emojis and special unicode symbols
    text = re.sub(
        r'[\U0001F600-\U0001F64F\U0001F300-\U0001F5FF'
        r'\U0001F680-\U0001F6FF\U0001F1E0-\U0001F1FF'
        r'\U00002702-\U000027B0\U000024C2-\U0001F251]+',
        '', text
    )

    # Normalize ellipsis
    text = re.sub(r'\.{2,}', '...', text)

    # Normalize dashes to a pause
    text = re.sub(r'[—–]', ', ', text)

    # Normalize multiple spaces
    text = re.sub(r'\s+', ' ', text)

    return text.strip()


def _handle_tanglish(text: str) -> str:
    """
    Process Tanglish (Tamil + English mixed) text.

    Strategy:
    - Tamil words stay as-is
    - English words get mapped to Tamil phonetics if known
    - Unknown English words are left as-is (F5-TTS multilingual handles them)
    - Acronyms get expanded to Tamil letter-by-letter pronunciation
    """
    # First pass: replace known brands/words
    text = _replace_brands_tamil(text)

    # Second pass: expand remaining acronyms
    text = _replace_unknown_acronyms_tamil(text)

    # Third pass: symbols
    text = _expand_symbols_tamil(text)

    # Fourth pass: numbers
    text = _expand_numbers_tamil(text)

    return text


# ═══════════════════════════════════════════════════════════════════════════════
# PUBLIC API
# ═══════════════════════════════════════════════════════════════════════════════

def preprocess_text(text: str, lang: Optional[str] = "auto") -> str:
    """
    Pre-process text before sending to F5-TTS for improved pronunciation.

    This function cleans and transforms input text to produce more natural
    and accurate TTS output, especially for Tamil and mixed-language content.

    Args:
        text: Input text to process. Can be Tamil, English, Hindi, or mixed.
        lang: Language code — 'ta' (Tamil), 'en' (English), 'hi' (Hindi),
              'tanglish' (mixed Tamil-English), or 'auto' (auto-detect).
              Default: 'auto'.

    Returns:
        Cleaned and phonetically normalized text ready for TTS synthesis.

    Examples:
        >>> preprocess_text("GTRC Academy-ல join பண்ணுங்க", lang="ta")
        'ஜிடிஆர்சி அகாடமி-ல ஜாயின் பண்ணுங்க'

        >>> preprocess_text("50% discount offer!", lang="ta")
        'ஐம்பது சதவீதம்  டிஸ்கவுண்ட் ஆஃபர்!'

        >>> preprocess_text("Call 9876543210 now", lang="en")
        'Call 9876543210 now'
    """
    if not text or not text.strip():
        return ""

    text = text.strip()

    # Auto-detect language if needed
    if lang == "auto" or lang is None:
        lang = _detect_language(text)

    # Normalize Unicode (NFC form for consistent Tamil rendering)
    text = unicodedata.normalize("NFC", text)

    # Language-specific processing
    if lang in ("ta", "tanglish"):
        text = _handle_tanglish(text)
        text = _expand_numbers_tamil(text)
    elif lang == "en":
        text = _expand_numbers_english(text)
    elif lang == "hi":
        # Hindi: expand symbols, leave text mostly intact for F5-TTS
        text = _expand_numbers_english(text)

    # Universal normalization (all languages)
    text = _normalize_punctuation(text)

    return text


def add_brand_mapping(english: str, tamil_phonetic: str) -> None:
    """
    Add a custom brand/word mapping at runtime.

    Args:
        english: English word or brand name (case-insensitive matching).
        tamil_phonetic: Tamil phonetic equivalent string.

    Example:
        >>> add_brand_mapping("ReelNex", "ரீல்நெக்ஸ்")
    """
    BRAND_MAP_TAMIL[english] = tamil_phonetic


def get_supported_brands() -> dict[str, str]:
    """Return a copy of the current brand mapping dictionary."""
    return dict(BRAND_MAP_TAMIL)


def detect_language(text: str) -> str:
    """
    Public wrapper for language detection.

    Args:
        text: Input text to analyze.

    Returns:
        Language code: 'ta', 'en', 'hi', or 'tanglish'.
    """
    return _detect_language(text)


# ═══════════════════════════════════════════════════════════════════════════════
# CLI INTERFACE
# ═══════════════════════════════════════════════════════════════════════════════

if __name__ == "__main__":
    import argparse
    import sys

    sys.stdout.reconfigure(encoding="utf-8")

    parser = argparse.ArgumentParser(
        description="ReelNex Phonetic Helper — Pre-process text for TTS"
    )
    parser.add_argument("--text", required=True, help="Text to process")
    parser.add_argument(
        "--lang", default="auto",
        choices=["ta", "en", "hi", "tanglish", "auto"],
        help="Language code (default: auto-detect)"
    )
    parser.add_argument(
        "--detect-only", action="store_true",
        help="Only detect language, don't process"
    )
    parser.add_argument(
        "--list-brands", action="store_true",
        help="List all known brand mappings"
    )
    args = parser.parse_args()

    if args.list_brands:
        print(f"{'English':<20} {'Tamil Phonetic'}")
        print(f"{'─'*20} {'─'*30}")
        for eng, tam in sorted(BRAND_MAP_TAMIL.items()):
            print(f"{eng:<20} {tam}")
        sys.exit(0)

    if args.detect_only:
        detected = detect_language(args.text)
        print(f"Detected language: {detected}")
        sys.exit(0)

    result = preprocess_text(args.text, lang=args.lang)
    print(f"Input:    {args.text}")
    print(f"Language: {args.lang} (detected: {detect_language(args.text)})")
    print(f"Output:   {result}")
