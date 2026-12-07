from pathlib import Path
from zipfile import BadZipFile, ZipFile

from django.db import transaction
from django.http import FileResponse
from rest_framework import serializers
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from academics.feature_access import StudentClassFeaturePermission
from .models import RecordedModule, RecordedModuleMaterial
from .progression import module_is_unlocked

MAX_FILE_SIZE = 25 * 1024 * 1024
CONTENT_TYPES = {
    ".pdf": "application/pdf",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
}


def validate_material_file(file):
    suffix = Path(file.name).suffix.lower()
    if suffix not in CONTENT_TYPES:
        raise serializers.ValidationError("Only PDF, DOCX and PPTX files are supported.")
    if not file.size or file.size > MAX_FILE_SIZE:
        raise serializers.ValidationError("Choose a non-empty document of at most 25 MB.")
    try:
        if suffix == ".pdf":
            if not file.read(8).startswith(b"%PDF-"):
                raise serializers.ValidationError("Invalid PDF file.")
        else:
            with ZipFile(file) as archive:
                names = set(archive.namelist())
                expected = "word/document.xml" if suffix == ".docx" else "ppt/presentation.xml"
                if "[Content_Types].xml" not in names or expected not in names:
                    raise serializers.ValidationError("Invalid Office document.")
                if any(name.lower().endswith("vbaproject.bin") for name in names):
                    raise serializers.ValidationError("Macro-enabled files are not allowed.")
    except (BadZipFile, OSError, ValueError):
        raise serializers.ValidationError("Invalid or unreadable document.")
    finally:
        file.seek(0)
    return file


class MaterialSerializer(serializers.ModelSerializer):
    file = serializers.FileField(write_only=True, required=False)

    class Meta:
        model = RecordedModuleMaterial
        fields = ("id", "title", "description", "file", "original_filename", "size_bytes",
                  "is_published", "created_at", "updated_at")
        read_only_fields = ("id", "original_filename", "size_bytes", "created_at", "updated_at")

    def validate_file(self, file):
        return validate_material_file(file)

    def validate(self, data):
        if self.instance is None and not data.get("file"):
            raise serializers.ValidationError({"file": "Select a document to upload."})
        if data.get("file"):
            file = data["file"]
            data["original_filename"] = Path(file.name).name[:255]
            data["size_bytes"] = file.size
        return data


def material_response(material):
    suffix = Path(material.file.name).suffix.lower()
    if suffix not in CONTENT_TYPES:
        return Response({"detail": "Unsupported document."}, status=404)
    try:
        stream = material.file.open("rb")
    except OSError:
        return Response({"detail": "Document unavailable."}, status=404)
    response = FileResponse(stream, as_attachment=True,
                            filename=material.original_filename or "study-material" + suffix,
                            content_type=CONTENT_TYPES[suffix])
    response["Cache-Control"] = "private, no-store"
    response["X-Content-Type-Options"] = "nosniff"
    response["Content-Security-Policy"] = "sandbox; default-src 'none'"
    return response


def remove_file_after_commit(field):
    if field and field.name:
        storage, name = field.storage, field.name
        transaction.on_commit(lambda: storage.delete(name), robust=True)


class AdminModuleMaterialsAPIView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def module(self, request, course_id, module_id, lock=False):
        from .views import college_admin_organization
        organization = college_admin_organization(request.user)
        if not organization:
            return None, Response({"detail": "College Admin access required."}, status=403)
        rows = RecordedModule.objects.filter(pk=module_id, course_id=course_id, course__organization=organization)
        module = (rows.select_for_update() if lock else rows).first()
        return (module, None) if module else (None, Response({"detail": "Module not found."}, status=404))

    def get(self, request, course_id, module_id):
        module, error = self.module(request, course_id, module_id)
        if error is not None:
            return error
        return Response({"materials": MaterialSerializer(module.materials.all(), many=True).data})

    @transaction.atomic
    def post(self, request, course_id, module_id):
        module, error = self.module(request, course_id, module_id, lock=True)
        if error is not None:
            return error
        serializer = MaterialSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save(module=module)
        return Response({"material": serializer.data}, status=201)


class AdminModuleMaterialDetailAPIView(AdminModuleMaterialsAPIView):
    def get(self, request, course_id, module_id, material_id):
        module, error = self.module(request, course_id, module_id)
        if error is not None:
            return error
        material = module.materials.filter(pk=material_id).first()
        return material_response(material) if material else Response({"detail": "Material not found."}, status=404)

    @transaction.atomic
    def patch(self, request, course_id, module_id, material_id):
        module, error = self.module(request, course_id, module_id, lock=True)
        if error is not None:
            return error
        material = module.materials.filter(pk=material_id).first()
        if not material:
            return Response({"detail": "Material not found."}, status=404)
        previous = material.file
        serializer = MaterialSerializer(material, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        replacement = "file" in serializer.validated_data
        serializer.save()
        if replacement and previous.name != material.file.name:
            remove_file_after_commit(previous)
        return Response({"material": serializer.data})

    @transaction.atomic
    def delete(self, request, course_id, module_id, material_id):
        module, error = self.module(request, course_id, module_id, lock=True)
        if error is not None:
            return error
        material = module.materials.filter(pk=material_id).first()
        if not material:
            return Response({"detail": "Material not found."}, status=404)
        previous = material.file
        material.delete()
        remove_file_after_commit(previous)
        return Response(status=204)


class StudentModuleMaterialsAPIView(APIView):
    permission_classes = [IsAuthenticated, StudentClassFeaturePermission]
    student_feature_key = "recorded_courses"

    def get(self, request, course_id, module_id, material_id=None):
        from .views import active_recorded_course_access
        _, access = active_recorded_course_access(request.user, course_id)
        if not access:
            return Response({"detail": "Active course access is required."}, status=403)
        module = RecordedModule.objects.filter(pk=module_id, course_id=course_id,
                                               course__organization=request.user.organization).first()
        if not module:
            return Response({"detail": "Module not found."}, status=404)
        if not module_is_unlocked(access, module.id):
            return Response({"detail": "This module is locked."}, status=403)
        materials = module.materials.filter(is_published=True)
        if material_id is None:
            return Response({"materials": MaterialSerializer(materials, many=True).data})
        material = materials.filter(pk=material_id).first()
        return material_response(material) if material else Response({"detail": "Material not found."}, status=404)
