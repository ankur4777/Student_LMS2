type LinkedChild = { student_profile_id: number | string };

// An explicit selection must match the authenticated parent's current linked children.
export function resolveParentChildSelection(children: readonly LinkedChild[], requested: string | null): string {
  if (requested !== null) {
    if (requested === "") return "";
    if (!children.some(child => String(child.student_profile_id) === requested)) {
      throw new Error("This student is not linked to your account. Select one of your linked children.");
    }
    return requested;
  }
  return children.length === 1 ? String(children[0].student_profile_id) : "";
}

export function parentChildRecordHref(path: string, childId: number | string): string {
  return path + "?" + new URLSearchParams({ child: String(childId) }).toString();
}
