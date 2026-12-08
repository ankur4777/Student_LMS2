import { attendanceTone, collectedTone } from "../src/utils/metricTone";
function check(actual: string, expected: string) { if (actual !== expected) throw new Error(`Expected ${expected}, got ${actual}`); }
check(attendanceTone(80), "success");
check(attendanceTone(75), "success");
check(attendanceTone(74.9), "warning");
check(attendanceTone(49.9), "danger");
check(attendanceTone(0), "danger");
check(attendanceTone(null), "neutral");
check(attendanceTone(NaN), "neutral");
check(attendanceTone(101), "neutral");
check(collectedTone("20600.00"), "success");
check(collectedTone(0), "neutral");
check(collectedTone(null), "neutral");
check(collectedTone("invalid"), "neutral");
console.log("Metric colours passed: positive attendance, 75% boundary, low/missing data and collected fees.");
