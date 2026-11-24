import re
import uuid

_ID_RE = re.compile(r"^[a-f0-9]{32}$")


def new_id() -> str:
    return uuid.uuid4().hex


def is_valid_id(value: str) -> bool:
    """IDs are used to build file paths, so only accept our own hex format."""
    return bool(_ID_RE.match(value))
