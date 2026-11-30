# MySLS College Admin QA — remaining-issues implementation (30 November 2026)

Source: *MySLS_College_Admin_QA_Bug_Report.docx*, audit dated 28 November 2026 (31 issues). This follow-up covers the 19 issues that were partial or pending after the first production hotfix. Earlier 12 implemented fixes are documented in `docs/college-admin-qa-2026-11-28-remediation.md`.

Branch: `fix/college-admin-remaining-qa-2026-11-30` / PR #30. **Statuses mean committed code, not that the change has been deployed or verified on live student data.**

| ID | Status | Implemented and/or still required |
|---|---|---|
| BUG-003 | Partial | Live status included in Reports and totals relabeled; true production data reconciliation still required |
| BUG-004 | Partial | Date-derived expiry indicated for sessions, overdue classes/assignments; actual cascading expiry policy not implemented |
| BUG-007 | Implemented in code | On-time attendance excludes Late; zero denominators return N/A in dashboards/attendance/reports |
| BUG-011 | Partial | Prevents student registration with an email belonging to another portal role; historical person-level duplicates need manual review |
| BUG-012 | Implemented in code | Validates phone formats; active new/edited teacher accounts need phone |
| BUG-014 | Implemented for new/edited data | Name, qualification and admission identifier checks; existing records preserved |
| BUG-015 | Partial | Subject codes, class roll prefixes, and new same-day subject/section exam conflicts validated; historical duplicate students/exams untouched |
| BUG-016 | Partial | New paper exams retain assignment; student postal codes collected/validated with new or changed addresses; legacy missing details remain |
| BUG-017 | Implemented for new/edited data | 30-day academic session minimum and 15-minute live class minimum |
| BUG-021 | Implemented in code | Attendance and Reports filters cascade through session/class/section and show distinguishing context |
| BUG-022 | Partial | Key document/attendance/report dates and export styling improved; entire portal not yet standardized |
| BUG-023 | Partial | Attendance time/date table wrapping improved; live class table visual QA remains |
| BUG-024 | Implemented in code | Permission ON green/OFF gray; report download buttons unified |
| BUG-025 | Implemented in code | Notice file chooser native input visually hidden; custom chooser retained |
| BUG-026 | Partial | Institution color defaults corrected and name/code now editable; duplicate profile cards remain |
| BUG-027 | Partial | Report developer jargon adjusted; notification read-all already disabled at zero; other grammar remains |
| BUG-028 | Partial | Unused class/draft exam safe deletion, admin result publish, pending purchase rejection; fee entry/receipts existed; proof-preview and reminders not added |
| BUG-030 | Partial | Attendance date range/reset; parent phone search/reset; notice status/reset. Other screens need audit |
| BUG-031 | Partial | Live/leave/notice permissions wired; docs metadata/direct download; course instructor/thumbnail URL; validated org name/code; new password rule. Further security/UI parity pending |

## Deployment and data safety

- Production VPS checkout remains on `main`; never switch its Git worktree to this feature branch.
- **Back up the MySQL database, environment files and user-uploaded media before merging/deploying.**
- This follow-up introduces additive model fields and migrations:
  - `accounts/0007_studentprofile_postal_code`
  - `academics/0013_add_missing_class_features`
  - `recordedcourses/0005_recordedcourse_instructor_thumbnail`
  - `studentresults/0003_paper_exam_teacher_assignment`
- Run `python manage.py check`, `python manage.py makemigrations --check --dry-run`, then `python manage.py migrate --plan` and `python manage.py migrate` after reviewing production database backups. Always apply migrations **before** restarting the new backend process.
- Rebuild the Next.js frontend (`cd frontend && npm ci && npm run build`) with a correct `NEXT_PUBLIC_API_BASE_URL`. Restart systemd services only after a successful migration and build. Do not delete existing `media/`, `staticfiles/` or `.env` files.
- Stronger input validation is applied to **new or edited inputs**; pre-existing data is not automatically changed or deduplicated. Older student rows can lack postal codes and manual exams can lack a teacher assignment.
- Class/exam DELETE actions deliberately refuse to delete linked histories. Rejected pending purchases retain their payment records. Never automatically delete historical marks/fees, or rewrite archived records without explicit archival requirements.
- **Attendance semantics have changed:** on-time percentage counts Present only; Late is shown separately. Review report wording with institutional stakeholders.
- Duration defaults (30 days for academic session, 15 minutes for live class) are initial policy choices and should be confirmed with each institution before enabling in production.

## Verification

GitHub Actions checks: focused College Admin regressions, Next.js build, and existing LMS Django tests. UI/mobile screenshots, actual data reconciliation, finance receipt proof preview, and production API smoke tests remain separate release checks.

Do **not** label all original 31 bugs fully resolved until the partial items above pass functional QA and data review.
