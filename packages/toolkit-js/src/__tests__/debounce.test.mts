import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from '@mainset/cli/test';

import { debounce } from '../debounce.mjs';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('debounce', () => {
  it('calls once, with the last arguments, after the delay', () => {
    const fn = vi.fn();
    const debounced = debounce(fn, 100);

    debounced('first');
    vi.advanceTimersByTime(99);
    debounced('last');
    vi.advanceTimersByTime(99);
    expect(fn).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(fn.mock.calls).toEqual([['last']]);
  });

  it('does not call after cancel()', () => {
    const fn = vi.fn();
    const debounced = debounce(fn, 100);

    debounced();
    debounced.cancel();
    vi.advanceTimersByTime(100);

    expect(fn).not.toHaveBeenCalled();
  });

  it('calls at once with flush(), instead of the call that waits', () => {
    const fn = vi.fn();
    const debounced = debounce(fn, 100);

    debounced('waiting');
    debounced.flush('now');
    vi.advanceTimersByTime(100);

    expect(fn.mock.calls).toEqual([['now']]);
  });
});
