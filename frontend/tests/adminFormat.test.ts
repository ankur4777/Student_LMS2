import { formatAdminDate, formatAdminDateTime, formatAdminTime, formatAdminMoney } from "../src/utils/adminFormat";

// Standalone test:
// npx tsc --strict --skipLibCheck --target es2020 --module commonjs --outDir /tmp/mysls-admin-format tests/adminFormat.test.ts
// TZ=Asia/Kolkata node /tmp/mysls-admin-format/tests/adminFormat.test.js
// Repeat with TZ=America/Vancouver and TZ=Australia/Sydney.
function equal(actual: string, expected: string) {
  if (actual !== expected) throw new Error(`Expected ${expected}; got ${actual}`);
}
equal(formatAdminDate("2026-11-30"), "30 Nov 2026");
equal(formatAdminDate("2026-02-30"), "—");
equal(formatAdminDate(null), "—");
equal(formatAdminDateTime("2026-11-30"), "30 Nov 2026");
equal(formatAdminTime("00:00:00"), "12:00 AM");
equal(formatAdminTime("12:00:00"), "12:00 PM");
equal(formatAdminTime("14:30:00"), "2:30 PM");
equal(formatAdminTime("25:30"), "—");
equal(formatAdminMoney("41600"), "₹41,600.00");
equal(formatAdminMoney("41600.25"), "₹41,600.25");
equal(formatAdminMoney(null), "—");
equal(formatAdminMoney(0), "₹0.00");
equal(formatAdminMoney("invalid"), "—");
console.log("13 admin formatting checks passed.");
