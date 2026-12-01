import { adminDonutBackground } from "../src/utils/adminCharts";

const attendance = adminDonutBackground([
  { value: 2, color: "green" }, { value: 2, color: "yellow" },
  { value: 0, color: "red" }, { value: 0, color: "gray" },
]);
if (!attendance.includes("green 0deg 178.5deg") || !attendance.includes("yellow 180deg 358.5deg") || attendance.includes("red")) {
  throw new Error(`Late attendance must have its own half of the ring: ${attendance}`);
}
const fees = adminDonutBackground([{ value: 20600, color: "red" }, { value: 21000, color: "pink" }]);
if (!fees.startsWith("conic-gradient(red 0deg 176.769") || !fees.includes("pink")) throw new Error(fees);
if (adminDonutBackground([{ value: 0, color: "red" }]) !== "#e5e7eb") throw new Error("Empty ring must be neutral");
if (adminDonutBackground([{ value: 100, color: "green" }, { value: 0, color: "red" }]) !== "green") throw new Error("Zero slices must not create segments");
console.log("4 donut rendering checks passed.");
