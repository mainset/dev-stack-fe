import { afterEach, describe, expect, it } from '@mainset/cli/test';

import { set } from '../set.mjs';

type AnyObject = Record<string, unknown>;

afterEach(() => {
  delete (Object.prototype as AnyObject).polluted;
});

describe('set', () => {
  it('sets a nested value in the object itself, and returns it', () => {
    const target = { a: { b: 1 } };

    expect(set(target, 'a.b', 2)).toBe(target);
    expect(target).toEqual({ a: { b: 2 } });
  });

  it.each([
    ['a dotted path', 'list[0].name'],
    ['an array path', ['list', 0, 'name']],
  ])('creates the objects and arrays missing on %s', (_kind, path) => {
    const result: AnyObject = set({}, path, 'x');

    expect(result).toEqual({ list: [{ name: 'x' }] });
    expect(Array.isArray(result.list)).toBe(true);
  });

  it('replaces a value that cannot hold the path', () => {
    expect(set({ a: 1 }, 'a.b', 2)).toEqual({ a: { b: 2 } });
    expect(set({ a: null }, 'a.b', 2)).toEqual({ a: { b: 2 } });
  });

  it('leaves what is not an object, and an empty path', () => {
    expect(set(null as unknown as object, 'a', 1)).toBeNull();
    expect(set({ a: 1 }, '', 2)).toEqual({ a: 1 });
  });

  it.each([
    '__proto__.polluted',
    'a.__proto__.polluted',
    'constructor.prototype.polluted',
  ])('never writes to a prototype: %s', (path) => {
    const target = { a: {} };

    expect(set(target, path, 1)).toBe(target);
    expect(({} as AnyObject).polluted).toBeUndefined();
    expect(target).toEqual({ a: {} });
  });
});
