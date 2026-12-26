import { afterEach, describe, expect, it } from '@mainset/cli/test';

import { merge } from '../merge.mjs';

type AnyObject = Record<string, unknown>;

afterEach(() => {
  delete (Object.prototype as AnyObject).polluted;
});

describe('merge', () => {
  it('merges nested objects, and the second wins', () => {
    expect(
      merge<AnyObject>(
        { a: 1, nested: { b: 1, c: 1 } },
        { nested: { c: 2, d: 2 }, e: 2 },
      ),
    ).toEqual({ a: 1, nested: { b: 1, c: 2, d: 2 }, e: 2 });
  });

  it('joins arrays', () => {
    expect(merge({ list: [1, 2] }, { list: [2, 3] })).toEqual({
      list: [1, 2, 2, 3],
    });
  });

  it('changes neither object by default', () => {
    const first = { nested: { list: [1] } };
    const second = { nested: { list: [2] } };

    merge(first, second);

    expect(first).toEqual({ nested: { list: [1] } });
    expect(second).toEqual({ nested: { list: [2] } });
  });

  it('changes the first object when asked, and returns it', () => {
    const first: AnyObject = { nested: { a: 1 } };
    const { nested } = first;

    expect(
      merge(first, { nested: { b: 2 } }, { isSourceObjMutated: true }),
    ).toBe(first);
    expect(first.nested).toBe(nested);
    expect(nested).toEqual({ a: 1, b: 2 });
  });

  it('takes what is not a plain object as it is', () => {
    class Plugin {
      name = 'plugin';
    }
    const date = new Date(0);
    const plugin = new Plugin();
    const handler = () => {};

    const result = merge<AnyObject>(
      { test: /a/u, date: new Date(1), plugin: new Plugin(), handler: {} },
      { test: /b/u, date, plugin, handler },
    );

    expect(result.test).toEqual(/b/u);
    expect(result.date).toBe(date);
    expect(result.plugin).toBe(plugin);
    expect(result.handler).toBe(handler);
  });

  it('replaces a value of another kind', () => {
    expect(
      merge<AnyObject>(
        { a: [1], b: { c: 1 }, d: null },
        { a: { x: 1 }, b: [2], d: { y: 1 } },
      ),
    ).toEqual({ a: { x: 1 }, b: [2], d: { y: 1 } });
  });

  it.each([[true], [false]])(
    'never writes to a prototype (isSourceObjMutated: %s)',
    (isSourceObjMutated) => {
      const result = merge<AnyObject>(
        { a: 1 },
        JSON.parse(
          '{ "__proto__": { "polluted": 1 }, "constructor": { "prototype": { "polluted": 1 } }, "b": 2 }',
        ),
        { isSourceObjMutated },
      );

      expect(({} as AnyObject).polluted).toBeUndefined();
      expect(result.polluted).toBeUndefined();
      expect(result).toMatchObject({ a: 1, b: 2 });
    },
  );
});
