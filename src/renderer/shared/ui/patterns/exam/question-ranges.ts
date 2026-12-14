/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
/**
 * Collapses 1-based question numbers into runs, so a summary can say
 * "15 to 22" instead of reading eight numbers. Input order does not matter.
 */
export function toQuestionRanges(
  numbers: readonly number[],
): [number, number][] {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const ranges: [number, number][] = [];
  for (const number of sorted) {
    const last = ranges[ranges.length - 1];
    if (last && number === last[1] + 1) last[1] = number;
    else ranges.push([number, number]);
  }
  return ranges;
}
