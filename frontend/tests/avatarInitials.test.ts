import { avatarInitials } from "../src/utils/avatarInitials";

const cases: [string | null | undefined, string][] = [
  ["kooko soko", "KS"],
  ["  kooko   soko  ", "KS"],
  ["Aarav Kumar Singh", "AS"],
  ["kookos01", "KO"],
  ["A", "A"],
  ["Élodie Martin", "ÉM"],
  ["", "S"],
  ["  ", "S"],
  [null, "S"],
  [undefined, "S"],
];

for (const [input, expected] of cases) {
  const actual = avatarInitials(input);
  if (actual !== expected) throw new Error(`Expected ${expected}, got ${actual}`);
}
console.log(`${cases.length} avatar initials tests passed.`);
