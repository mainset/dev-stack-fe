/** {value}, or the end of the range it is outside of. */
const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

export { clamp };
