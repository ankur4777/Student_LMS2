from django.core.management.base import BaseCommand
from fees.models import FeePaymentProof
from recordedcourses.models import RecordedClassPurchase, RecordedCoursePurchase
from notifications.admin_events import notify_fee_proof, notify_recorded_purchase


class Command(BaseCommand):
    help = "Create missing in-app admin notifications for existing pending fee and recording purchases."

    def handle(self, *args, **options):
        count = 0
        for proof in FeePaymentProof.objects.filter(status="pending", organization__is_active=True).select_related(
            "organization", "student_fee__student__user"
        ).iterator():
            count += notify_fee_proof(proof)
        for model, kind in ((RecordedCoursePurchase, "course"), (RecordedClassPurchase, "class")):
            relation = "course" if kind == "course" else "recording"
            for purchase in model.objects.filter(status="pending", organization__is_active=True).select_related(
                "organization", "student__user", relation
            ).iterator():
                count += notify_recorded_purchase(purchase, kind)
                if purchase.proof_document:
                    count += notify_recorded_purchase(purchase, kind, proof=True)
        self.stdout.write(self.style.SUCCESS(f"Created {count} missing College Admin notifications."))
