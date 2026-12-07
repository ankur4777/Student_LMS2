from django.db import transaction
from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import RecordedModule, RecordedModuleQuiz, RecordedCourse, RecordedFinalExam


class QuizQuestionSerializer(serializers.Serializer):
    prompt = serializers.CharField(max_length=2000)
    options = serializers.ListField(
        child=serializers.CharField(max_length=1000),
        min_length=4, max_length=4,
    )
    correct_index = serializers.IntegerField(min_value=0, max_value=3)

    def validate_options(self, options):
        if len({option.casefold() for option in options}) != 4:
            raise serializers.ValidationError("Provide four distinct options.")
        return options


class ModuleQuizSerializer(serializers.ModelSerializer):
    questions = QuizQuestionSerializer(many=True, max_length=100)

    class Meta:
        model = RecordedModuleQuiz
        fields = (
            "id", "title", "passing_percent", "duration_minutes",
            "max_attempts", "questions", "is_published", "updated_at",
        )
        read_only_fields = ("id", "updated_at")
        extra_kwargs = {
            "passing_percent": {"required": True},
            "duration_minutes": {"required": True},
            "max_attempts": {"required": True},
            "is_published": {"required": True},
        }

    def validate(self, data):
        if data.get("is_published") and not data.get("questions"):
            raise serializers.ValidationError({"questions": "Add at least one question before publishing."})
        return data


class CollegeAdminModuleQuizAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def find_module(self, request, course_id, module_id, lock=False):
        from .views import college_admin_organization

        organization = college_admin_organization(request.user)
        if not organization:
            return None, Response({"detail": "Only college admins can manage quizzes."}, status=403)
        modules = RecordedModule.objects.filter(
            pk=module_id, course_id=course_id, course__organization=organization,
        )
        if lock:
            modules = modules.select_for_update()
        module = modules.first()
        if not module:
            return None, Response({"detail": "Module not found."}, status=404)
        return module, None

    def get(self, request, course_id, module_id):
        module, error = self.find_module(request, course_id, module_id)
        if error is not None:
            return error
        quiz = RecordedModuleQuiz.objects.filter(module=module).first()
        return Response({"quiz": ModuleQuizSerializer(quiz).data if quiz else None})

    @transaction.atomic
    def put(self, request, course_id, module_id):
        module, error = self.find_module(request, course_id, module_id, lock=True)
        if error is not None:
            return error
        quiz = RecordedModuleQuiz.objects.filter(module=module).first()
        serializer = ModuleQuizSerializer(quiz, data=request.data)
        serializer.is_valid(raise_exception=True)
        if serializer.validated_data["is_published"] and not module.lessons.filter(course=module.course, is_active=True).exists():
            return Response({"detail": "Add an active lesson to this module before publishing its quiz."}, status=400)
        serializer.save(module=module)
        return Response({"quiz": serializer.data}, status=200 if quiz else 201)

    @transaction.atomic
    def delete(self, request, course_id, module_id):
        module, error = self.find_module(request, course_id, module_id, lock=True)
        if error is not None:
            return error
        quiz = RecordedModuleQuiz.objects.filter(module=module).first()
        if not quiz:
            return Response(status=204)
        if quiz.is_published:
            return Response({"detail": "Unpublish this quiz before deleting it."}, status=400)
        if quiz.attempts.exists():
            return Response({"detail": "A quiz with student attempts cannot be deleted."}, status=400)
        quiz.delete()
        return Response(status=204)


class FinalExamSerializer(ModuleQuizSerializer):
    class Meta(ModuleQuizSerializer.Meta):
        model = RecordedFinalExam


class CollegeAdminFinalExamAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def find_course(self, request, course_id, lock=False):
        from .views import college_admin_organization

        organization = college_admin_organization(request.user)
        if not organization:
            return None, Response({"detail": "Only college admins can manage final exams."}, status=403)
        courses = RecordedCourse.objects.filter(pk=course_id, organization=organization)
        course = (courses.select_for_update() if lock else courses).first()
        if not course:
            return None, Response({"detail": "Course not found."}, status=404)
        return course, None

    def get(self, request, course_id):
        course, error = self.find_course(request, course_id)
        if error is not None:
            return error
        exam = RecordedFinalExam.objects.filter(course=course).first()
        return Response({"quiz": FinalExamSerializer(exam).data if exam else None})

    @transaction.atomic
    def put(self, request, course_id):
        course, error = self.find_course(request, course_id, lock=True)
        if error is not None:
            return error
        exam = RecordedFinalExam.objects.select_for_update().filter(course=course).first()
        serializer = FinalExamSerializer(exam, data=request.data)
        serializer.is_valid(raise_exception=True)
        if serializer.validated_data["is_published"] and not course.lessons.filter(is_active=True).exists():
            return Response({"detail": "Add an active lesson before publishing the final exam."}, status=400)
        serializer.save(course=course)
        return Response({"quiz": serializer.data}, status=200 if exam else 201)

    @transaction.atomic
    def delete(self, request, course_id):
        course, error = self.find_course(request, course_id, lock=True)
        if error is not None:
            return error
        exam = RecordedFinalExam.objects.select_for_update().filter(course=course).first()
        if not exam:
            return Response(status=204)
        if exam.is_published or exam.attempts.exists():
            return Response({"detail": "Only unpublished exams without attempts can be deleted."}, status=400)
        exam.delete()
        return Response(status=204)
