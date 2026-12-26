// NOTE: they lead out of the object, to a prototype every object shares: a path
// that comes from outside (a form, a URL) could change all of them
const PROTOTYPE_KEYS = ['__proto__', 'constructor', 'prototype'];

/**
 * Sets a nested value in {obj} itself, and returns it. The objects and arrays
 * missing on the way are created. A path through a prototype changes nothing.
 *
 * Example: set({}, 'users[0].name', 'Ada'); // { users: [{ name: 'Ada' }] }
 */
function set<T extends object, V = unknown>(
  obj: T,
  path: string | (string | number)[],
  value: V,
): T {
  if (typeof obj !== 'object' || obj === null) {
    return obj;
  }

  // Parse path like "a.b[0].c" into ["a", "b", "0", "c"]
  const keys: (string | number)[] = Array.isArray(path)
    ? path
    : path.match(/[^.[\]]+/gu) || [];

  if (keys.some((key) => PROTOTYPE_KEYS.includes(String(key)))) {
    return obj;
  }

  let current: Record<string | number, unknown> = obj as Record<
    string | number,
    unknown
  >;

  for (const [i, key] of keys.entries()) {
    if (i === keys.length - 1) {
      current[key] = value;
      break; // Reached the end
    }

    const nextValue = current[key];
    if (
      nextValue === undefined ||
      nextValue === null ||
      typeof nextValue !== 'object'
    ) {
      // If the next key is an integer, initialize as an array, else object
      const nextKey = keys[i + 1];
      const isArrayIndex =
        typeof nextKey === 'number' || /^(0|[1-9]\d*)$/u.test(String(nextKey));

      current[key] = isArrayIndex ? [] : {};
    }

    current = current[key] as Record<string | number, unknown>;
  }

  return obj;
}

export { set };
