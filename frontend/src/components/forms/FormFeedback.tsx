"use client";

import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import { fieldMessage, flattenFormErrors, formControls, FORM_ERRORS_EVENT, isFormControl, matchErrorField, type FormControl } from "../../utils/formValidation";
import { SUCCESS_EVENT, type SuccessMessage } from "../../utils/formFeedback";

type Issue = { field: FormControl; host: HTMLElement; id: string; message: string; server: boolean; previousInvalid: string | null };
type Summary = { form: HTMLElement; message: string };

/** Shared accessible feedback for existing and dynamically opened native forms. */
export default function FormFeedback() {
  const prefix = useId().replace(/:/g, "");
  const [issues, setIssues] = useState<Issue[]>([]);
  const [summaries, setSummaries] = useState<Summary[]>([]);
  const [success, setSuccess] = useState<SuccessMessage | null>(null);

  useEffect(() => {
    const registry = new Map<FormControl, Issue>();
    const formSummaries = new Map<HTMLElement, string>();
    const attempted = new WeakSet<HTMLFormElement>();
    let sequence = 0;
    let frame: number | null = null;
    let firstInvalid: FormControl | null = null;
    let successTimer: ReturnType<typeof setTimeout> | undefined;
    let active = true;

    function publish() {
      if (!active) return;
      setIssues([...registry.values()]);
      setSummaries([...formSummaries].map(([form, message]) => ({ form, message })));
    }
    function clear(field: FormControl) {
      const issue = registry.get(field);
      if (!issue) return;
      field.removeAttribute("data-form-invalid");
      const describedBy = (field.getAttribute("aria-describedby") || "").split(/\s+/).filter(id => id && id !== issue.id).join(" ");
      if (describedBy) field.setAttribute("aria-describedby", describedBy); else field.removeAttribute("aria-describedby");
      if (issue.previousInvalid === null) field.removeAttribute("aria-invalid"); else field.setAttribute("aria-invalid", issue.previousInvalid);
      registry.delete(field);
    }
    function show(field: FormControl, message: string, server = false) {
      if (!message) { clear(field); return; }
      const previous = registry.get(field);
      const group = field.closest<HTMLElement>(".input-group");
      const host = group?.parentElement || field.parentElement;
      if (!host) return;
      const issue: Issue = { field, host, id: previous?.id || `${prefix}-field-error-${sequence++}`, message, server,
        previousInvalid: previous ? previous.previousInvalid : field.getAttribute("aria-invalid") };
      registry.set(field, issue);
      field.setAttribute("data-form-invalid", "true");
      field.setAttribute("aria-invalid", "true");
      const ids = new Set((field.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean));
      ids.add(issue.id); field.setAttribute("aria-describedby", [...ids].join(" "));
    }
    function focus(field: FormControl) {
      if (frame !== null) return;
      firstInvalid = field;
      frame = window.requestAnimationFrame(() => {
        frame = null;
        if (firstInvalid?.isConnected) {
          firstInvalid.focus({ preventScroll: true });
          firstInvalid.scrollIntoView?.({ behavior: "smooth", block: "center" });
        }
        firstInvalid = null;
      });
    }
    function invalid(event: Event) {
      if (!isFormControl(event.target)) return;
      event.preventDefault();
      show(event.target, fieldMessage(event.target) || event.target.validationMessage);
      if (event.target.form) attempted.add(event.target.form); publish(); focus(event.target);
    }
    function blur(event: FocusEvent) {
      if (!isFormControl(event.target) || event.target.disabled) return;
      const prior = registry.get(event.target);
      // A server validation error remains until the value changes or is resubmitted.
      if (!prior?.server) { show(event.target, fieldMessage(event.target)); publish(); }
    }
    function input(event: Event) {
      if (!isFormControl(event.target)) return;
      if (registry.has(event.target) || (event.target.form && attempted.has(event.target.form))) {
        show(event.target, fieldMessage(event.target));
        // Recheck confirmation as the original password is edited.
        (event.target.form ? formControls(event.target.form) : []).filter(field => field !== event.target && registry.has(field)).forEach(field => {
          if (!registry.get(field)?.server) show(field, fieldMessage(field));
        });
        publish();
      }
    }
    function submit(event: SubmitEvent) {
      if (!(event.target instanceof HTMLFormElement)) return;
      const form = event.target;
      attempted.add(form); formSummaries.delete(form);
      let first: FormControl | undefined;
      for (const field of formControls(form)) {
        const message = fieldMessage(field);
        show(field, message);
        if (message && !first) first = field;
      }
      publish();
      if (first) { event.preventDefault(); event.stopPropagation(); focus(first); }
    }
    function serverErrors(event: Event) {
      if (!(event instanceof CustomEvent) || !(event.target instanceof HTMLElement)) return;
      const form = event.target;
      const unmatched: string[] = [];
      let first: FormControl | undefined;
      for (const error of flattenFormErrors(event.detail)) {
        const field = matchErrorField(form, error);
        if (field) {
          const old = registry.get(field);
          show(field, old?.server ? `${old.message} ${error.message}` : error.message, true);
          first ||= field;
        } else unmatched.push(error.message);
      }
      if (unmatched.length) formSummaries.set(form, [...new Set(unmatched)].join(" "));
      else formSummaries.delete(form);
      publish(); if (first) focus(first);
    }
    function reset(event: Event) {
      if (!(event.target instanceof HTMLFormElement)) return;
      const form = event.target;
      for (const field of registry.keys()) if (field.form === form) clear(field);
      formSummaries.delete(form); attempted.delete(form); publish();
    }
    function succeeded(event: Event) {
      if (!(event instanceof CustomEvent)) return;
      const message = event.detail as SuccessMessage;
      if (!message || typeof message.title !== "string") return;
      clearTimeout(successTimer);
      setSuccess(message);
      successTimer = setTimeout(() => setSuccess(null), 10000);
    }
    const observer = new MutationObserver(() => {
      let changed = false;
      for (const field of registry.keys()) if (!field.isConnected) { clear(field); changed = true; }
      for (const form of formSummaries.keys()) if (!form.isConnected) { formSummaries.delete(form); changed = true; }
      if (changed) publish();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener("invalid", invalid, true);
    document.addEventListener("blur", blur, true);
    document.addEventListener("input", input, true);
    document.addEventListener("change", input, true);
    document.addEventListener("submit", submit, true);
    document.addEventListener("reset", reset, true);
    document.addEventListener(FORM_ERRORS_EVENT, serverErrors);
    window.addEventListener(SUCCESS_EVENT, succeeded);
    return () => {
      active = false; observer.disconnect();
      document.removeEventListener("invalid", invalid, true);
      document.removeEventListener("blur", blur, true);
      document.removeEventListener("input", input, true);
      document.removeEventListener("change", input, true);
      document.removeEventListener("submit", submit, true);
      document.removeEventListener("reset", reset, true);
      document.removeEventListener(FORM_ERRORS_EVENT, serverErrors);
      window.removeEventListener(SUCCESS_EVENT, succeeded);
      if (frame !== null) window.cancelAnimationFrame(frame);
      clearTimeout(successTimer);
      for (const field of registry.keys()) clear(field);
    };
  }, [prefix]);

  return <>
    {issues.map(issue => createPortal(
      <div id={issue.id} className="mysls-field-error" role="alert">{issue.message}</div>, issue.host, issue.id
    ))}
    {summaries.map((summary, index) => createPortal(
      <div className="mysls-form-error" role="alert">{summary.message}</div>, summary.form, `summary-${index}`
    ))}
    {success && <div className="mysls-success-popup" role="status" aria-live="polite" aria-atomic="true">
      <span className="mysls-success-check" aria-hidden="true">✓</span>
      <div><strong>{success.title}</strong>{success.name && <p>{success.name}</p>}{success.admissionNumber && <p>Admission Number: <strong>{success.admissionNumber}</strong></p>}</div>
      <button type="button" onClick={() => setSuccess(null)} aria-label="Close success notification">×</button>
    </div>}
  </>;
}
