export type FormControl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
export const FORM_ERRORS_EVENT = "mysls:form-errors";

export function isFormControl(value: unknown): value is FormControl {
  return value instanceof HTMLInputElement || value instanceof HTMLSelectElement || value instanceof HTMLTextAreaElement;
}

export function fieldLabel(field: FormControl): string {
  const label = field.labels?.[0] || field.parentElement?.querySelector("label") || field.parentElement?.parentElement?.querySelector(".form-label");
  if (label) {
    const copy = label.cloneNode(true) as HTMLElement;
    copy.querySelectorAll("input, select, textarea, button, small, [role=alert]").forEach(node => node.remove());
    const text = copy.textContent?.replace(/\s+/g, " ").replace(/\s*\*|\(optional\)/gi, "").trim();
    if (text) return text;
  }
  return (field.getAttribute("aria-label")?.replace(/^(?:select|search|filter by)\s+/i, "") || field.name || field.id || "This field").replace(/[_-]/g, " ").replace(/\b[a-z]/g, c => c.toUpperCase());
}

export function formControls(form: HTMLElement, includeDisabled = false): FormControl[] {
  const elements = form instanceof HTMLFormElement ? Array.from(form.elements) : Array.from(form.querySelectorAll("input, select, textarea"));
  return elements.filter(isFormControl).filter(field =>
    (includeDisabled || !field.disabled) && !(field instanceof HTMLInputElement && ["hidden", "submit", "button", "reset"].includes(field.type))
    && !field.closest("[hidden], [aria-hidden=true]")
  );
}

function passwordField(field: FormControl): boolean {
  return field instanceof HTMLInputElement && /password/i.test([field.type, field.name, field.id, field.autocomplete, fieldLabel(field)].join(" "));
}

export function fieldMessage(field: FormControl): string {
  if (!field.willValidate) return "";
  const label = fieldLabel(field);
  const input = field instanceof HTMLInputElement ? field : null;
  const value = field.value;
  const validity = field.validity;
  if (validity.valueMissing || (field.required && !value.trim() && input?.type !== "checkbox" && input?.type !== "radio")) {
    if (input?.type === "checkbox" || input?.type === "radio") return "Please select this option to continue.";
    if (field instanceof HTMLSelectElement) return `Please select ${label.toLowerCase()}.`;
    return `${label} is required.`;
  }
  if (validity.badInput) return `Enter a valid ${input?.type === "number" ? "number" : "value"}.`;
  if (input?.type === "file" && input.files?.length && input.accept) {
    const accepted = input.accept.split(",").map(item => item.trim().toLowerCase()).filter(Boolean);
    const invalidFile = Array.from(input.files).some(file => !accepted.some(rule => rule.startsWith(".")
      ? file.name.toLowerCase().endsWith(rule)
      : rule.endsWith("/*") ? file.type.toLowerCase().startsWith(rule.slice(0, -1)) : file.type.toLowerCase() === rule));
    if (invalidFile) return `Choose a supported file: ${input.accept}.`;
  }
  if (!value) return "";
  if (input?.type === "email" && (validity.typeMismatch || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))) return "Enter a valid email address, for example name@example.com.";
  if (input?.type === "url" && validity.typeMismatch) return "Enter a valid URL, for example https://example.com.";
  if (validity.patternMismatch) return input?.title || `Enter a valid ${label.toLowerCase()}.`;
  if (input?.type === "tel" && !input.pattern && (!/^\+?[\d\s().-]+$/.test(value) || value.replace(/\D/g, "").length < 7 || value.replace(/\D/g, "").length > 15)) return "Enter a valid phone number with 7–15 digits; a country code is allowed.";
  if (validity.rangeUnderflow) return `${label} must be at least ${input?.min}.`;
  if (validity.rangeOverflow) return `${label} must be no more than ${input?.max}.`;
  if (validity.stepMismatch) return `Enter a valid ${label.toLowerCase()} using the allowed step (${input?.step || "1"}).`;
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
    if (field.minLength > 0 && value.length < field.minLength) return `${label} must contain at least ${field.minLength} characters.`;
    if (field.maxLength >= 0 && value.length > field.maxLength) return `${label} must contain no more than ${field.maxLength} characters.`;
  }
  if (field.form && passwordField(field) && /confirm/i.test([field.name, field.id, label].join(" "))) {
    const passwords = formControls(field.form).filter(other => other !== field && passwordField(other) && !/confirm|current|old/i.test([other.name, other.id, fieldLabel(other)].join(" ")));
    if (passwords.length === 1 && passwords[0].value !== value) return "Passwords do not match. Enter the same password in both fields.";
  }
  return validity.valid ? "" : field.validationMessage || `Enter a valid ${label.toLowerCase()}.`;
}

export type FieldError = { key: string; message: string };
export function flattenFormErrors(payload: unknown): FieldError[] {
  const result: FieldError[] = [];
  function visit(value: unknown, key: string) {
    if (typeof value === "string") { if (value.trim()) result.push({ key, message: value }); }
    else if (Array.isArray(value)) {
      if (value.every(item => typeof item === "string")) result.push({ key, message: value.join(" ") });
      else value.forEach((item, index) => visit(item, key ? `${key}.${index}` : String(index)));
    } else if (value && typeof value === "object") {
      Object.entries(value).forEach(([name, item]) => visit(item, name === "errors" && !key ? "" : key ? `${key}.${name}` : name));
    }
  }
  visit(payload, "");
  return result.filter(item => !["status", "code", "status_code"].includes(item.key));
}

const normalize = (value: string) => value.toLowerCase().replace(/(?:_id|_errors)$/, "").replace(/[^a-z0-9]/g, "");
export function matchErrorField(form: HTMLElement, error: FieldError): FormControl | undefined {
  const controls = formControls(form, true);
  const general = ["", "detail", "message", "error", "non_field_errors", "__all__"].includes(error.key);
  if (!general) {
    const exact = controls.filter(field => [field.name, field.id].some(key => key && normalize(key) === normalize(error.key)));
    if (exact.length === 1) return exact[0];
    const key = normalize(error.key.split(".").at(-1) || error.key);
    const labelled = controls.filter(field => [field.name, field.id, fieldLabel(field)].some(value => value && normalize(value) === key));
    if (labelled.length === 1) return labelled[0];
  } else {
    // Only infer a field from an unambiguous server message. Form-level errors
    // such as permission/network failures must never be attached to a random box.
    const terms = error.message.match(/\b(?:email|phone|username|postal code|admission number|current password|confirm password|password)\b/gi) || [];
    const keys = [...new Set(terms.map(term => normalize(term)))];
    if (keys.length === 1) {
      const matching = controls.filter(field => normalize(fieldLabel(field)) === keys[0] || normalize(field.name) === keys[0] || normalize(field.id) === keys[0]);
      if (matching.length === 1) return matching[0];
    }
  }
  return undefined;
}

export function reportFormErrors(form: HTMLElement | null, payload: unknown): void {
  form?.dispatchEvent(new CustomEvent(FORM_ERRORS_EVENT, { bubbles: true, detail: payload }));
}
