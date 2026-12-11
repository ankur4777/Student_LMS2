import { adminDonutBackground, adminDonutSegments } from "../src/utils/adminCharts";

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

const segments = adminDonutSegments([
  {label:"On-time",value:3,color:"green"},
  {label:"Late",value:2,color:"yellow"},
  {label:"Absent",value:1,color:"red"},
  {label:"Excused",value:2,color:"gray"},
  {label:"Empty",value:0,color:"black"},
]);
if (segments.length !== 4 || segments.map(s=>s.percentage).join(",") !== "37.5,25,12.5,25") throw new Error("Incorrect segment percentages");
if (segments[0].start !== 0 || segments[0].end !== 133.5 || segments[1].start !== 135) throw new Error("Hit areas must match visible ring segments");
if (adminDonutSegments([{value:0,color:"red"}]).length !== 0) throw new Error("Empty ring has no hover segments");
const single = adminDonutSegments([{value:10,color:"green"}])[0];
if (single.percentage !== 100 || single.start !== 0 || single.end !== 360) throw new Error("Full ring should have a 100% hover segment");
console.log("4 donut segment checks passed.");
