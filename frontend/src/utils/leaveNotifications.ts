export interface LeaveAlertNotification {
  id: number;
  is_read: boolean;
  related_url?: string | null;
}

export function isAdminLeaveNotification(item: LeaveAlertNotification): boolean {
  return item.related_url?.split(/[?#]/)[0] === "/college-admin/leave-requests";
}

export function unreadLeaveNotifications<T extends LeaveAlertNotification>(items: T[]): T[] {
  return items.filter((item) => !item.is_read && isAdminLeaveNotification(item));
}
