# College Admin QA audit remediation tracker — 28 November 2026

Source: *MySLS College Admin Panel — QA Bug Audit Report* (31 issues, College Admin kpu).

Branch: `feature/recorded-learning-certificates`. **This file describes code changes only, not successful production QA or deployment.**

| Bug | Status | Scope / remaining work |
| --- | --- | --- |
| BUG-001 | Implemented | Dashboard fee-percent precision (one decimal) |
| BUG-002 | Implemented | Recent FeePayment API list and dashboard table |
| BUG-003 | Partial | Live status in reports breakdown; full KPI reconciliation needs production data audit |
| BUG-004 | Pending | Expiration transitions need explicit policy and safe historical-data handling |
| BUG-005 | Implemented | Prevent manual result publication with missing enrolled-student marks; tests added |
| BUG-006 | Implemented | Require class-specific roll prefix on new/manual updates; tests added |
| BUG-007 | Pending | Late vs on-time attendance weighting and zero-denominator N/A policy |
| BUG-008 | Implemented | Rename aggregate eligible students to expected submissions |
| BUG-009 | Implemented | Local datetime input for notices; localized document timestamps |
| BUG-010 | Implemented | Recorded courses created inactive; activation requires active lesson; tests added |
| BUG-011 | Pending | Admin/student role conflict and legacy mixed-role data migration |
| BUG-012 | Pending | Phone input constraints require supported-country validation policy |
| BUG-013 | Implemented | Parent email domain validation on creation/update and nested new parents; tests added |
| BUG-014 | Pending | Name/qualification/admission identifier validation criteria need definition |
| BUG-015 | Partial | Duplicate subject codes per class rejected; other duplicate/conflicting records pending |
| BUG-016 | Pending | Exam subject/teacher completeness and address/pincode validation |
| BUG-017 | Pending | Minimum teaching session and live-class duration criteria |
| BUG-018 | Implemented | 12-digit UPI reference for recorded course and class verification; tests added |
| BUG-019 | Implemented | Completed live classes read-only and Edit link removed; tests added |
| BUG-020 | Implemented | Responsive mobile menu and scrollable management tables; visual QA still required |
| BUG-021 | Partial | Attendance cascading filters; reports cascading existed but needs live UI verification |
| BUG-022 | Pending | Full portal date/time/currency display standardization |
| BUG-023 | Pending | Live/attendance date wrapping and stray hyphen cleanup |
| BUG-024 | Pending | Feature toggle and report export color system |
| BUG-025 | Pending verification | Notices file picker already uses visually hidden native input in inspected branch |
| BUG-026 | Pending | Profile/card/theme field redesign |
| BUG-027 | Partial | Removed reports developer jargon; unread Mark All as Read already disabled in inspected branch |
| BUG-028 | Pending | CRUD/financial workflows need authorization, audit trail and data preservation design |
| BUG-029 | Implemented | Approving leave excuses existing absences and future teacher absences; regression tests |
| BUG-030 | Partial | Attendance date range and Clear Filters added; remaining screens pending |
| BUG-031 | Pending | Feature parity, document meta, course info, institution/profile security |

## Release safeguards

1. **Do not switch the live VPS checkout from `main` to this feature branch.** It contains substantial separate recorded-learning work. Prepare a limited set of reviewed changes on an integration branch, inspect the diff, back up the production database and uploaded media, and deploy to staging first.
2. Run Django database tests on a disposable test database before release:
   `python manage.py test studentresults recordedcourses accounts leave_requests attendance liveclasses reports academics`.
3. Run `python manage.py check` and `python manage.py makemigrations --check --dry-run` in the actual deployment environment.
4. Run `cd frontend && npm ci && npm run build`, then mobile/browser QA for College Admin dashboards, fees, recorded courses, notices, and attendance.
5. Compare the dashboard API to Reports and current live data. Registered student count, active enrollments, and course/class counts are **different concepts** and should not be forced to match if the populations genuinely differ.
6. Confirm whether Late should count as attended (current behavior) and what should display on zero attendance before changing BUG-007. Do not silently rewrite historic official attendance or course/exam records.
7. Verify the reverse-proxy API origin for every active MySLS domain before deployment. `NEXT_PUBLIC_API_BASE_URL` is embedded at Next.js build time.

No full test suite or live browser validation has been run through this GitHub-only connector; the statuses above reflect committed source changes or inspection, not verified resolutions.
