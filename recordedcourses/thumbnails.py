"""Validate and normalize public course cover images before saving."""
from io import BytesIO
from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from PIL import Image, ImageOps, UnidentifiedImageError

MAX_UPLOAD_BYTES = 5 * 1024 * 1024
MAX_PIXELS = 20_000_000


def prepare_course_thumbnail(upload):
    if not upload or upload.size > MAX_UPLOAD_BYTES:
        raise ValidationError("Choose an image no larger than 5 MB.")
    try:
        with Image.open(upload) as image:
            if image.format not in ("JPEG", "PNG", "WEBP"):
                raise ValidationError("Choose a JPG, PNG or WebP image.")
            if image.width * image.height > MAX_PIXELS:
                raise ValidationError("Image dimensions are too large (maximum 20 megapixels).")
            image = ImageOps.exif_transpose(image)
            image.thumbnail((1600, 1600))
            if "A" in image.getbands() or "transparency" in image.info:
                rgba = image.convert("RGBA")
                background = Image.new("RGB", rgba.size, "white")
                background.paste(rgba, mask=rgba.getchannel("A"))
                image = background
            else:
                image = image.convert("RGB")
            output = BytesIO()
            image.save(output, format="JPEG", quality=88, optimize=True)
            return ContentFile(output.getvalue(), name="thumbnail.jpg")
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        raise ValidationError("The uploaded file is not a valid JPG, PNG or WebP image.")
