"""Allow direct media and known video providers without server-side URL fetching."""
from urllib.parse import urlsplit, parse_qs, urlencode
import ipaddress
import re
from django.core.exceptions import ValidationError
from django.core.validators import URLValidator
from rest_framework.response import Response

YOUTUBE_HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "www.youtube-nocookie.com", "youtube-nocookie.com"}

def video_source(value):
    URLValidator(schemes=["https"])(value)
    try:
        parts = urlsplit(value)
        host = (parts.hostname or "").lower().rstrip(".")
        if parts.username or parts.password or not host or host == "localhost" or host.endswith((".localhost", ".local", ".internal")) or "." not in host:
            raise ValueError()
        try:
            address = ipaddress.ip_address(host)
        except ValueError:
            address = None
        if address is not None and not address.is_global:
            raise ValueError()
        if host in YOUTUBE_HOSTS or host == "drive.google.com":
            if parts.port not in (None, 443):
                raise ValueError()
        query = parse_qs(parts.query)
        segments = parts.path.strip("/").split("/")
        if host in YOUTUBE_HOSTS:
            if host == "youtu.be" and len(segments) == 1:
                video_id = segments[0]
            elif parts.path == "/watch":
                video_id = query.get("v", [""])[0]
            elif len(segments) == 2 and segments[0] in ("embed", "shorts", "live"):
                video_id = segments[1]
            else:
                raise ValueError()
            if not re.fullmatch(r"[A-Za-z0-9_-]{11}", video_id):
                raise ValueError()
            return {"provider": "youtube", "video_id": video_id, "video_url": "https://www.youtube.com/embed/" + video_id}
        if host == "drive.google.com":
            if len(segments) in (3, 4) and segments[:2] == ["file", "d"] and (len(segments) == 3 or segments[3] in ("view", "preview")):
                video_id = segments[2]
            elif parts.path in ("/open", "/uc"):
                video_id = query.get("id", [""])[0]
            else:
                raise ValueError()
            if not re.fullmatch(r"[A-Za-z0-9_-]{10,200}", video_id):
                raise ValueError()
            resourcekey = query.get("resourcekey", [""])[0]
            if resourcekey and not re.fullmatch(r"[A-Za-z0-9_-]{1,200}", resourcekey):
                raise ValueError()
            suffix = "?" + urlencode({"resourcekey": resourcekey}) if resourcekey else ""
            return {"provider": "drive", "video_url": "https://drive.google.com/file/d/" + video_id + "/preview" + suffix}
        if parts.fragment or not parts.path.lower().endswith((".mp4", ".webm", ".mov")):
            raise ValueError()
        return {"provider": "direct", "video_url": value}
    except ValueError:
        raise ValidationError("Enter a valid HTTPS YouTube video, Google Drive file, or direct MP4, WEBM or MOV link.")

def validate_video_url(value):
    video_source(value)

def video_provider(value):
    return video_source(value)["provider"] if value else "file"

def external_video_response(url):
    response = Response(video_source(url))
    response["Cache-Control"] = "private, no-store"
    response["X-Content-Type-Options"] = "nosniff"
    return response
