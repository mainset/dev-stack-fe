import { isPlainObject } from './is-plain-object.mjs';

interface MergeOptions {
  /** Write into the first object, instead of a copy. Default: `false` */
  isSourceObjMutated: boolean;
}

const mergeValues = (
  value1: unknown,
  value2: unknown,
  options: MergeOptions,
): unknown => {
  if (Array.isArray(value1) && Array.isArray(value2)) {
    return [...value1, ...value2];
  }

  return isPlainObject(value1) && isPlainObject(value2)
    ? merge(value1, value2, options)
    : value2;
};

/**
 * {obj1} with everything in {obj2}, nested objects included. Arrays are joined.
 * Of any other two values the second wins, `undefined` too: a RegExp, a Date
 * or an instance of a class is never taken apart.
 */
function merge<T extends object>(
  obj1: T,
  obj2: T,
  options: MergeOptions = { isSourceObjMutated: false },
): T {
  const result = options.isSourceObjMutated ? obj1 : { ...obj1 };

  (Object.keys(obj2) as (keyof T)[])
    // NOTE: a key of parsed JSON; writing to it would change the prototype of
    // {result}, or merge into the one every object shares
    .filter((key) => key !== '__proto__')
    .forEach((key) => {
      // NOTE: its own value only, not `result.constructor` of every object
      const ownValue = Object.hasOwn(result, key) ? result[key] : undefined;

      result[key] = mergeValues(ownValue, obj2[key], options) as T[keyof T];
    });

  return result;
}

export { merge };
