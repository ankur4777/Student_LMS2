import { reportFormErrors } from "./formValidation";

export const SUCCESS_EVENT = "mysls:success";
export type SuccessMessage = { title: string; name?: string; admissionNumber?: string };
export function notifySuccess(message: SuccessMessage): void {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(SUCCESS_EVENT, { detail: message }));
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function text(value: unknown): string { return typeof value === "string" ? value.trim() : ""; }

export function creationMessage(url: string, payload: unknown, requestBody?: BodyInit | null): SuccessMessage | null {
  const pathname = new URL(url, "https://mysls.au").pathname;
  // Match creation collections, never login, exam attempts, downloads, updates,
  // or student-submitted work. Server success alone determines the popup.
  const collections: [RegExp, string, string][] = [
    [/\/accounts\/contact-inquiries\/$/, "Enquiry", "inquiry"],
    [/\/accounts\/tutor-applications\/$/, "Tutor Application", "application"],
    [/\/leave-requests\/parent\/$/, "Leave Request", "leave_request"],
    [/\/college-admin\/students\/$/, "Student", "student"],
    [/\/college-admin\/teachers\/$/, "Teacher", "teacher"],
    [/\/college-admin\/parents\/$/, "Parent", "parent"],
    [/\/academic-sessions\/$/, "Academic Session", "academic_session"],
    [/\/live-classes\/college-admin\/classes\/$/, "Live Class", "live_class"],
    [/\/classes\/$/, "Class", "classroom"],
    [/\/sections\/$/, "Section", "section"],
    [/\/subjects\/$/, "Subject", "subject"],
    [/\/enrollments\/$/, "Enrollment", "enrollment"],
    [/\/teacher-assignments\/$/, "Teacher Assignment", "teacher_assignment"],
    [/\/parents\/\d+\/student-links\/$/, "Parent–Student Link", "link"],
    [/\/parent-student-links\/$/, "Parent–Student Link", "link"],
    [/\/college-admin\/courses\/$/, "Recorded Course", "course"],
    [/\/modules\/$/, "Module", "module"],
    [/\/lessons\/$/, "Lesson", "lesson"],
    [/\/materials\/$/, "Study Material", "material"],
    [/\/(?:final-exam|quiz)\/$/, "Quiz", "quiz"],
    [/\/notices\/(?:college-admin\/)?$/, "Notice", "notice"],
    [/\/live-classes\/college-admin\/$/, "Live Class", "live_class"],
    [/\/assignments\/teacher\/(?:create\/)?$/, "Assignment", "assignment"],
    [/\/results\/teacher\/exams\/(?:create\/)?$/, "Exam", "exam"],
    [/\/results\/teacher\/online-exams\/$/, "Online Exam", "exam"],
    [/\/fees\/college-admin\/structures\/$/, "Fee Structure", "fee_structure"],
    [/\/fees\/college-admin\/(?:student-fees|assign-class)\/$/, "Fee Assignment", "student_fee"],
    [/\/installments\/$/, "Installment", "installment"],
    [/\/payments\/$/, "Payment", "payment"],
    [/\/documents\/teacher\/(?:upload\/)?$/, "Document", "document"],
    [/\/live-classes\/teacher\/recordings\/upload\/$/, "Recording", "recording"],
  ];
  const match = collections.find(([pattern]) => pattern.test(pathname));
  if (!match) return null;
  const [, label, key] = match;
  const data = record(payload);
  const entity = record(data[key]);
  const user = record(entity.user);
  let body: Record<string, unknown> = {};
  if (typeof requestBody === "string") { try { body = record(JSON.parse(requestBody)); } catch { /* Not JSON. */ } }
  else if (typeof FormData !== "undefined" && requestBody instanceof FormData) {
    // Deliberately read only the public identifying fields. Never show passwords,
    // contact information, answers, file contents or financial details in a popup.
    for (const field of ["title", "name", "full_name", "first_name", "last_name", "admission_number"]) body[field] = requestBody.get(field);
  }
  const profile = record(entity.profile);
  const name = text(entity.name) || text(entity.title) || text(user.name)
    || [text(entity.first_name || user.first_name || body.first_name), text(entity.last_name || user.last_name || body.last_name)].filter(Boolean).join(" ")
    || text(body.full_name) || text(body.name) || text(body.title);
  const action = ["Enquiry", "Tutor Application", "Leave Request"].includes(label) ? "Submitted" : "Created";
  return { title: `${label} ${action} Successfully`, name: name || undefined,
    admissionNumber: label === "Student" ? text(profile.admission_number || entity.admission_number || data.admission_number) || undefined : undefined };
}

/** Drop-in fetch with explicit form scope; never changes the global fetch implementation. */
export async function feedbackFetch(input: RequestInfo | URL, init?: RequestInit, form?: HTMLElement | null): Promise<Response> {
  const response = await globalThis.fetch(input, init);
  const method = (init?.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
  if (!["POST", "PUT", "PATCH"].includes(method)) return response;
  if (response.headers.get("content-type")?.includes("application/json")) {
    const data: unknown = await response.clone().json().catch(() => null);
    if (!response.ok && form && response.status >= 400 && response.status < 500) reportFormErrors(form, data);
    if (response.ok && method === "POST") {
      const message = creationMessage(String(input instanceof Request ? input.url : input), data, init?.body);
      if (message) notifySuccess(message);
    }
  }
  return response;
}
