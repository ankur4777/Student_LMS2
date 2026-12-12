"""Video URL validation. Never fetch third-party media on the application server."""
from urllib.parse import urlsplit
import ipaddress
from django.core.exceptions import ValidationError
from django.core.validators import URLValidator
from rest_framework.response import Response

def validate_video_url(value):
    URLValidator(schemes=["https"])(value)
    try:
        parts = urlsplit(value)
        host = (parts.hostname or "").lower().rstrip(".")
        if parts.username or parts.password or parts.fragment or not host or host == "localhost" or host.endswith((".localhost", ".local", ".internal")) or "." not in host:
            raise ValueError()
        try:
            address = ipaddress.ip_address(host)
        except ValueError:
            address = None
        if address is not None and not address.is_global:
            raise ValueError()
        if not parts.path.lower().endswith((".mp4", ".webm", ".mov")):
            raise ValueError()
    except ValueError:
        raise ValidationError("Enter a public HTTPS direct video link ending in .mp4, .webm or .mov (not a share page).")

def external_video_response(url):
    response = Response({"video_url": url})
    response["Cache-Control"] = "private, no-store"
    response["X-Content-Type-Options"] = "nosniff"
    return response
