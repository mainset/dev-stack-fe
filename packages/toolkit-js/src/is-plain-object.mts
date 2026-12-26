/**
 * An object made by `{}`: not an array, a Date, a RegExp, or an instance of a
 * class, whose content copying its keys would lose.
 */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const prototype: unknown = Object.getPrototypeOf(value);

  // NOTE: not `=== Object.prototype`: an object of another realm (an iframe, a
  // Node `vm`) has another one, with nothing above it either
  return prototype === null || Object.getPrototypeOf(prototype) === null;
}

export { isPlainObject };
