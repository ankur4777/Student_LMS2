import { creationMessage } from "../src/utils/formFeedback";
import { flattenFormErrors } from "../src/utils/formValidation";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
const student = creationMessage("https://mysls.au/api/accounts/college-admin/students/", {
  student: { name: "Asha Verma", profile: { admission_number: "KPUA0102" }, email: "private@example.com" },
}, JSON.stringify({ password: "do-not-display", phone: "9999999999", first_name: "Asha", last_name: "Verma" }));
assert(student?.name === "Asha Verma" && student.admissionNumber === "KPUA0102", "Student popup needs the actual created name and admission number");
assert(!JSON.stringify(student).includes("do-not-display") && !JSON.stringify(student).includes("private@example.com"), "Popup must not disclose credentials or contact details");
assert(creationMessage("/api/accounts/student/login/", {}) === null, "Login must not produce a creation popup");
assert(creationMessage("/api/results/student/online-exams/2/start/", {}) === null, "Exam attempts must not produce creation popups");
assert(creationMessage("/api/accounts/college-admin/students/1/", {}) === null, "Updating a student is not creating a student");
assert(creationMessage("/api/live-classes/college-admin/classes/", {}, JSON.stringify({title:"Physics"}))?.title === "Live Class Created Successfully", "Live classes need their correct entity label");
assert(creationMessage("/api/fees/college-admin/structures/", {}, JSON.stringify({name:"Annual Fee"}))?.name === "Annual Fee", "Fee structure names must appear in the popup");
const nested = flattenFormErrors({errors:{parents:[{email:["Invalid email."]}], admission_number:["Already in use."]}});
assert(nested.some(item => item.key === "parents.0.email" && item.message === "Invalid email."), "Nested parent errors must keep their field path");
assert(nested.some(item => item.key === "admission_number" && item.message === "Already in use."), "Specific server messages must be retained");
console.log("Creation popup and nested server error checks passed.");
