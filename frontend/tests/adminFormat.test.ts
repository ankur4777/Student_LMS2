import { adminFeePercent, formatAdminPercent, formatAdminName, formatAdminDate, formatAdminDateTime, formatAdminTime, formatAdminMoney } from "../src/utils/adminFormat";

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
equal(formatAdminName("Ankur singh"), "Ankur Singh");
equal(formatAdminName("Mary McDonald"), "Mary McDonald");
equal(formatAdminPercent(adminFeePercent("20600", "41600")), "49.5%");
equal(formatAdminPercent(adminFeePercent("21000", "41600")), "50.5%");
equal(formatAdminPercent(adminFeePercent(0, 100)), "0.0%");
equal(formatAdminPercent(adminFeePercent(100, 100)), "100.0%");
equal(formatAdminPercent(adminFeePercent(0, 0)), "N/A");
equal(formatAdminPercent(adminFeePercent(undefined, 100)), "N/A");
equal(formatAdminPercent(adminFeePercent("invalid", 100)), "N/A");
equal(formatAdminDate("2026-09-16"), "16 Sep 2026");
console.log("23 admin formatting checks passed.");
