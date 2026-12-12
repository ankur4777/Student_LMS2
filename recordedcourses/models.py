import uuid
from datetime import timedelta
from decimal import Decimal
from pathlib import Path

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.files.storage import FileSystemStorage
from django.core.validators import FileExtensionValidator, MinValueValidator, MaxValueValidator
from django.utils.deconstruct import deconstructible
from django.db import models
from django.utils import timezone
from liveclasses.video_sources import validate_video_url


@deconstructible
class PrivateRecordedCourseStorage(FileSystemStorage):
    def __init__(self):
        super().__init__(location=settings.PRIVATE_MEDIA_ROOT)


private_recorded_course_storage = PrivateRecordedCourseStorage()


def recorded_lesson_upload_path(instance, filename):
    filename = Path(filename).name
    return f"purchased_recorded_courses/{instance.course.organization_id}/{instance.course_id}/{uuid.uuid4()}_{filename}"


def recorded_purchase_proof_path(instance, filename):
    suffix = Path(filename).suffix.lower()
    return f"recorded_purchase_proofs/{instance.organization_id}/{instance._meta.model_name}/{uuid.uuid4().hex}{suffix}"


def recorded_course_thumbnail_path(instance, filename):
    return f"recorded_course_thumbnails/{instance.organization_id}/{uuid.uuid4().hex}.jpg"


class RecordedCourse(models.Model):
    organization = models.ForeignKey("institutions.Organization", on_delete=models.CASCADE, related_name="recorded_courses")
    title = models.CharField(max_length=180)
    description = models.TextField(blank=True)
    instructor_name = models.CharField(max_length=160, blank=True)
    thumbnail_url = models.URLField(max_length=500, blank=True)
    thumbnail_image = models.ImageField(upload_to=recorded_course_thumbnail_path, max_length=500, blank=True)
    price = models.DecimalField(max_digits=10, decimal_places=2, validators=[MinValueValidator(Decimal("0.00"))])
    access_duration_days = models.PositiveIntegerField(default=180)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [models.UniqueConstraint(fields=["organization", "title"], name="unique_recorded_course_title_per_org")]

    def __str__(self):
        return self.title


class RecordedModule(models.Model):
    course = models.ForeignKey(RecordedCourse, on_delete=models.CASCADE, related_name="modules")
    title = models.CharField(max_length=180)
    description = models.TextField(blank=True)
    position = models.PositiveIntegerField(validators=[MinValueValidator(1)])

    class Meta:
        ordering = ["position", "id"]
        constraints = [models.UniqueConstraint(fields=["course", "position"], name="unique_recorded_module_position")]

    def __str__(self):
        return self.title


class RecordedLesson(models.Model):
    course = models.ForeignKey(RecordedCourse, on_delete=models.CASCADE, related_name="lessons")
    module = models.ForeignKey(RecordedModule, on_delete=models.SET_NULL, null=True, blank=True, related_name="lessons")
    title = models.CharField(max_length=180)
    description = models.TextField(blank=True)
    position = models.PositiveIntegerField(default=1)
    video_url = models.URLField(max_length=2000, blank=True, validators=[validate_video_url])
    video = models.FileField(
        blank=True,
        max_length=500,
        upload_to=recorded_lesson_upload_path,
        storage=private_recorded_course_storage,
        validators=[FileExtensionValidator(allowed_extensions=["mp4", "webm", "mov"])],
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["position", "id"]
        constraints = [
            models.UniqueConstraint(fields=["module", "position"], name="unique_module_lesson_position"),
            models.UniqueConstraint(fields=["course", "position"], condition=models.Q(module__isnull=True), name="unique_unassigned_lesson_position"),
        ]

    def clean(self):
        super().clean()
        if bool(self.video) == bool(self.video_url):
            raise ValidationError({"video": "Choose exactly one video file or direct video link."})
        if self.module_id and self.module.course_id != self.course_id:
            raise ValidationError({"module": "Module must belong to the lesson course."})
        if self.course_id and self.position is not None:
            duplicates = RecordedLesson.objects.filter(
                course_id=self.course_id, module_id=self.module_id, position=self.position
            ).exclude(pk=self.pk)
            if duplicates.exists():
                scope = "this module" if self.module_id else "the unassigned lessons"
                raise ValidationError({"position": f"This position is already in use in {scope}."})

    def __str__(self):
        return f"{self.course.title} - {self.title}"


class RecordedCoursePurchase(models.Model):
    class BuyerType(models.TextChoices):
        STUDENT = "student", "Student"
        PARENT = "parent", "Parent"

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        PAID = "paid", "Paid"
        FAILED = "failed", "Failed"
        REFUNDED = "refunded", "Refunded"
        CANCELLED = "cancelled", "Cancelled"

    organization = models.ForeignKey("institutions.Organization", on_delete=models.CASCADE, related_name="recorded_course_purchases")
    course = models.ForeignKey(RecordedCourse, on_delete=models.PROTECT, related_name="purchases")
    student = models.ForeignKey("accounts.StudentProfile", on_delete=models.PROTECT, related_name="recorded_course_purchases")
    buyer_type = models.CharField(max_length=10, choices=BuyerType.choices)
    purchased_by_student = models.ForeignKey(
        "accounts.StudentProfile", on_delete=models.PROTECT, null=True, blank=True, related_name="self_recorded_course_purchases"
    )
    purchased_by_parent = models.ForeignKey(
        "accounts.ParentProfile", on_delete=models.PROTECT, null=True, blank=True, related_name="recorded_course_purchases"
    )
    amount = models.DecimalField(max_digits=10, decimal_places=2, validators=[MinValueValidator(Decimal("0.00"))])
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING)
    payment_method = models.CharField(max_length=40, blank=True)
    payment_reference = models.CharField(max_length=120, blank=True)
    proof_document = models.FileField(upload_to=recorded_purchase_proof_path, storage=private_recorded_course_storage, max_length=500, blank=True)
    paid_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def clean(self):
        errors = {}
        if self.course_id and self.organization_id and self.course.organization_id != self.organization_id:
            errors["course"] = "Course must belong to the purchase organization."
        if self.student_id and self.organization_id and self.student.user.organization_id != self.organization_id:
            errors["student"] = "Student must belong to the purchase organization."

        if self.buyer_type == self.BuyerType.STUDENT:
            if self.purchased_by_student_id != self.student_id:
                errors["purchased_by_student"] = "A student purchase must be made by the same student."
            if self.purchased_by_parent_id:
                errors["purchased_by_parent"] = "Parent buyer must be empty for a student purchase."
        elif self.buyer_type == self.BuyerType.PARENT:
            if not self.purchased_by_parent_id:
                errors["purchased_by_parent"] = "Parent is required for a parent purchase."
            elif self.purchased_by_parent.user.organization_id != self.organization_id:
                errors["purchased_by_parent"] = "Parent must belong to the purchase organization."
            elif not self.purchased_by_parent.student_links.filter(student_id=self.student_id).exists():
                errors["student"] = "Parent can purchase only for a linked child."
            if self.purchased_by_student_id:
                errors["purchased_by_student"] = "Student buyer must be empty for a parent purchase."

        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        self.full_clean()
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.course.title} - {self.student}"


class RecordedCourseAccess(models.Model):
    organization = models.ForeignKey("institutions.Organization", on_delete=models.CASCADE, related_name="recorded_course_accesses")
    course = models.ForeignKey(RecordedCourse, on_delete=models.CASCADE, related_name="student_accesses")
    student = models.ForeignKey("accounts.StudentProfile", on_delete=models.CASCADE, related_name="recorded_course_accesses")
    purchase = models.OneToOneField(
        RecordedCoursePurchase, on_delete=models.SET_NULL, null=True, blank=True, related_name="granted_access"
    )
    starts_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    revoked_at = models.DateTimeField(null=True, blank=True)
    revoke_reason = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [models.UniqueConstraint(fields=["course", "student"], name="unique_recorded_course_access")]

    @property
    def has_access(self):
        now = timezone.now()
        return self.is_active and not self.revoked_at and self.starts_at <= now and (self.expires_at is None or self.expires_at > now)

    def clean(self):
        errors = {}
        if self.course_id and self.organization_id and self.course.organization_id != self.organization_id:
            errors["course"] = "Course must belong to the access organization."
        if self.student_id and self.organization_id and self.student.user.organization_id != self.organization_id:
            errors["student"] = "Student must belong to the access organization."
        if self.purchase_id:
            if self.purchase.status != RecordedCoursePurchase.Status.PAID:
                errors["purchase"] = "Purchase must be paid before access is granted."
            elif (
                self.purchase.organization_id != self.organization_id
                or self.purchase.course_id != self.course_id
                or self.purchase.student_id != self.student_id
            ):
                errors["purchase"] = "Purchase does not match this organization, course, and student."
        if self.expires_at and self.expires_at <= self.starts_at:
            errors["expires_at"] = "Expiry must be later than the access start."
        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        if self.expires_at is None and self.course_id and self.course.access_duration_days:
            self.expires_at = self.starts_at + timedelta(days=self.course.access_duration_days)
        self.full_clean()
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.student} - {self.course.title}"



class RecordedClassPurchase(models.Model):
    class BuyerType(models.TextChoices):
        STUDENT = "student", "Student"
        PARENT = "parent", "Parent"

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        PAID = "paid", "Paid"
        FAILED = "failed", "Failed"
        REFUNDED = "refunded", "Refunded"
        CANCELLED = "cancelled", "Cancelled"

    organization = models.ForeignKey(
        "institutions.Organization",
        on_delete=models.CASCADE,
        related_name="recorded_class_purchases",
    )
    recording = models.ForeignKey(
        "liveclasses.LiveClassRecording",
        on_delete=models.PROTECT,
        related_name="purchases",
    )
    student = models.ForeignKey(
        "accounts.StudentProfile",
        on_delete=models.PROTECT,
        related_name="recorded_class_purchases",
    )
    buyer_type = models.CharField(
        max_length=10,
        choices=BuyerType.choices,
    )
    purchased_by_student = models.ForeignKey(
        "accounts.StudentProfile",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="self_recorded_class_purchases",
    )
    purchased_by_parent = models.ForeignKey(
        "accounts.ParentProfile",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="recorded_class_purchases",
    )
    amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(Decimal("0.00"))],
    )
    status = models.CharField(
        max_length=12,
        choices=Status.choices,
        default=Status.PENDING,
    )
    payment_method = models.CharField(max_length=40, blank=True)
    payment_reference = models.CharField(max_length=120, blank=True)
    proof_document = models.FileField(upload_to=recorded_purchase_proof_path, storage=private_recorded_course_storage, max_length=500, blank=True)
    paid_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def clean(self):
        errors = {}

        if self.recording_id and self.organization_id:
            recording_organization_id = (
                self.recording.live_class.organization_id
            )
            if recording_organization_id != self.organization_id:
                errors["recording"] = (
                    "Recording must belong to the purchase organization."
                )

        if (
            self.student_id
            and self.organization_id
            and self.student.user.organization_id != self.organization_id
        ):
            errors["student"] = (
                "Student must belong to the purchase organization."
            )

        if self.buyer_type == self.BuyerType.STUDENT:
            if self.purchased_by_student_id != self.student_id:
                errors["purchased_by_student"] = (
                    "A student purchase must be made by the same student."
                )
            if self.purchased_by_parent_id:
                errors["purchased_by_parent"] = (
                    "Parent buyer must be empty for a student purchase."
                )
        elif self.buyer_type == self.BuyerType.PARENT:
            if not self.purchased_by_parent_id:
                errors["purchased_by_parent"] = (
                    "Parent is required for a parent purchase."
                )
            elif (
                self.purchased_by_parent.user.organization_id
                != self.organization_id
            ):
                errors["purchased_by_parent"] = (
                    "Parent must belong to the purchase organization."
                )
            elif not self.purchased_by_parent.student_links.filter(
                student_id=self.student_id
            ).exists():
                errors["student"] = (
                    "Parent can purchase only for a linked child."
                )
            if self.purchased_by_student_id:
                errors["purchased_by_student"] = (
                    "Student buyer must be empty for a parent purchase."
                )

        if self.recording_id and self.recording.price is None:
            errors["recording"] = (
                "Recording price must be configured before purchase."
            )

        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        self.full_clean()
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.recording} - {self.student}"


class RecordedClassAccess(models.Model):
    organization = models.ForeignKey(
        "institutions.Organization",
        on_delete=models.CASCADE,
        related_name="recorded_class_accesses",
    )
    recording = models.ForeignKey(
        "liveclasses.LiveClassRecording",
        on_delete=models.CASCADE,
        related_name="student_accesses",
    )
    student = models.ForeignKey(
        "accounts.StudentProfile",
        on_delete=models.CASCADE,
        related_name="recorded_class_accesses",
    )
    purchase = models.OneToOneField(
        RecordedClassPurchase,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="granted_access",
    )
    starts_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    revoked_at = models.DateTimeField(null=True, blank=True)
    revoke_reason = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["recording", "student"],
                name="unique_recorded_class_access",
            )
        ]

    @property
    def has_access(self):
        now = timezone.now()
        return (
            self.is_active
            and not self.revoked_at
            and self.starts_at <= now
            and (self.expires_at is None or self.expires_at > now)
        )

    def clean(self):
        errors = {}

        if self.recording_id and self.organization_id:
            if (
                self.recording.live_class.organization_id
                != self.organization_id
            ):
                errors["recording"] = (
                    "Recording must belong to the access organization."
                )

        if (
            self.student_id
            and self.organization_id
            and self.student.user.organization_id != self.organization_id
        ):
            errors["student"] = (
                "Student must belong to the access organization."
            )

        if self.purchase_id:
            if self.purchase.status != RecordedClassPurchase.Status.PAID:
                errors["purchase"] = (
                    "Purchase must be paid before access is granted."
                )
            elif (
                self.purchase.organization_id != self.organization_id
                or self.purchase.recording_id != self.recording_id
                or self.purchase.student_id != self.student_id
            ):
                errors["purchase"] = (
                    "Purchase does not match this organization, recording, "
                    "and student."
                )

        if self.expires_at and self.expires_at <= self.starts_at:
            errors["expires_at"] = (
                "Expiry must be later than the access start."
            )

        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        if (
            self.expires_at is None
            and self.recording_id
            and self.recording.access_duration_days
        ):
            self.expires_at = self.starts_at + timedelta(
                days=self.recording.access_duration_days
            )
        self.full_clean()
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.student} - {self.recording}"


class RecordedLessonProgress(models.Model):
    access = models.ForeignKey(RecordedCourseAccess, on_delete=models.CASCADE, related_name="lesson_progress")
    lesson = models.ForeignKey(RecordedLesson, on_delete=models.CASCADE, related_name="student_progress")
    duration_seconds = models.FloatField(default=0)
    position_seconds = models.FloatField(default=0)
    watched_ranges = models.JSONField(default=list, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["access", "lesson"], name="unique_recorded_lesson_progress")]

    def clean(self):
        super().clean()
        if self.access_id and self.lesson_id and self.access.course_id != self.lesson.course_id:
            raise ValidationError({"lesson": "Lesson must belong to the accessed course."})


class RecordedModuleQuiz(models.Model):
    module = models.OneToOneField(RecordedModule, on_delete=models.CASCADE, related_name="quiz")
    title = models.CharField(max_length=180)
    passing_percent = models.PositiveSmallIntegerField(default=70, validators=[MinValueValidator(1), MaxValueValidator(100)])
    duration_minutes = models.PositiveSmallIntegerField(default=15, validators=[MinValueValidator(1), MaxValueValidator(240)])
    max_attempts = models.PositiveSmallIntegerField(default=3, validators=[MinValueValidator(1), MaxValueValidator(100)])
    questions = models.JSONField(default=list, blank=True)
    is_published = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)


class RecordedQuizAttempt(models.Model):
    access = models.ForeignKey(RecordedCourseAccess, on_delete=models.CASCADE, related_name="quiz_attempts")
    quiz = models.ForeignKey(RecordedModuleQuiz, on_delete=models.PROTECT, related_name="attempts")
    number = models.PositiveIntegerField()
    title = models.CharField(max_length=180)
    questions = models.JSONField(default=list)
    passing_percent = models.PositiveSmallIntegerField()
    answers = models.JSONField(default=dict, blank=True)
    started_at = models.DateTimeField(default=timezone.now)
    deadline = models.DateTimeField()
    submitted_at = models.DateTimeField(null=True, blank=True)
    correct_count = models.PositiveIntegerField(default=0)
    passed = models.BooleanField(default=False)

    class Meta:
        ordering = ["number"]
        constraints = [models.UniqueConstraint(fields=["access", "quiz", "number"], name="unique_recorded_quiz_attempt")]


def recorded_material_upload_path(instance, filename):
    suffix = Path(filename).suffix.lower()
    return f"recorded_course_materials/{instance.module.course.organization_id}/{instance.module.course_id}/{instance.module_id}/{uuid.uuid4().hex}{suffix}"


class RecordedModuleMaterial(models.Model):
    module = models.ForeignKey(RecordedModule, on_delete=models.CASCADE, related_name="materials")
    title = models.CharField(max_length=180)
    description = models.TextField(blank=True)
    file = models.FileField(max_length=500, upload_to=recorded_material_upload_path,
                            storage=private_recorded_course_storage,
                            validators=[FileExtensionValidator(["pdf", "docx", "pptx"])])
    original_filename = models.CharField(max_length=255)
    size_bytes = models.PositiveBigIntegerField(default=0)
    is_published = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["created_at", "id"]


class RecordedFinalExam(models.Model):
    course = models.OneToOneField(RecordedCourse, on_delete=models.CASCADE, related_name="final_exam")
    title = models.CharField(max_length=180)
    passing_percent = models.PositiveSmallIntegerField(default=70, validators=[MinValueValidator(1), MaxValueValidator(100)])
    duration_minutes = models.PositiveSmallIntegerField(default=60, validators=[MinValueValidator(1), MaxValueValidator(240)])
    max_attempts = models.PositiveSmallIntegerField(default=3, validators=[MinValueValidator(1), MaxValueValidator(100)])
    questions = models.JSONField(default=list, blank=True)
    is_published = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)


class RecordedFinalExamAttempt(models.Model):
    access = models.ForeignKey(RecordedCourseAccess, on_delete=models.CASCADE, related_name="final_exam_attempts")
    quiz = models.ForeignKey(RecordedFinalExam, on_delete=models.PROTECT, related_name="attempts")
    number = models.PositiveIntegerField()
    title = models.CharField(max_length=180)
    questions = models.JSONField(default=list)
    passing_percent = models.PositiveSmallIntegerField()
    answers = models.JSONField(default=dict, blank=True)
    started_at = models.DateTimeField(default=timezone.now)
    deadline = models.DateTimeField()
    submitted_at = models.DateTimeField(null=True, blank=True)
    correct_count = models.PositiveIntegerField(default=0)
    passed = models.BooleanField(default=False)

    class Meta:
        ordering = ["number"]
        constraints = [models.UniqueConstraint(fields=["access", "quiz", "number"], name="unique_recorded_final_attempt")]


class RecordedCourseCertificate(models.Model):
    public_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    access = models.OneToOneField(RecordedCourseAccess, on_delete=models.CASCADE, related_name="certificate")
    exam_attempt = models.OneToOneField(RecordedFinalExamAttempt, on_delete=models.CASCADE, related_name="certificate")
    student_name = models.CharField(max_length=300)
    course_name = models.CharField(max_length=180)
    college_name = models.CharField(max_length=255)
    completion_date = models.DateTimeField()
    score_percent = models.DecimalField(max_digits=5, decimal_places=2)
    issued_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-issued_at"]
