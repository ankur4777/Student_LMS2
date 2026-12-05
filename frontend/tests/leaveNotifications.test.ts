import { isAdminLeaveNotification, unreadLeaveNotifications } from "../src/utils/leaveNotifications";

const leave = { id: 1, is_read: false, related_url: "/college-admin/leave-requests" };
const other = { id: 2, is_read: false, related_url: "/college-admin/assignments/1" };
const read = { ...leave, id: 3, is_read: true };
if (unreadLeaveNotifications([leave, other, read]).length !== 1) throw new Error("Count only unread leave alerts");
if (unreadLeaveNotifications([{ ...leave, is_read: true }]).length !== 0) throw new Error("Opening an alert clears its unread count");
for (const path of ["/college-admin/leave-requests?status=pending", "/college-admin/leave-requests#request-1"]) {
  if (!isAdminLeaveNotification({ ...leave, related_url: path })) throw new Error("Support leave review links");
}
for (const path of ["/teacher/leave-requests", "//example.com/college-admin/leave-requests", "https://example.com/college-admin/leave-requests", "/college-admin/leave-requests-elsewhere", null]) {
  if (isAdminLeaveNotification({ ...leave, related_url: path })) throw new Error("Do not misclassify another destination as an Admin leave alert");
}
console.log("Leave alert classification and unread count checks passed.");
