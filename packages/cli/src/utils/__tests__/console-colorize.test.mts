import { describe, expect, it } from '@mainset/cli/test';

import { consoleColorize } from '../console-colorize.mjs';

describe('consoleColorize', () => {
  it('starts with the emoji of the color', () => {
    expect(consoleColorize('BRIGHT_RED', 'text')).toBe(
      '❌  \x1b[91mtext\x1b[0m',
    );
  });

  it('starts with the text for a color without an emoji', () => {
    expect(consoleColorize('BLUE', 'text')).toBe('\x1b[34mtext\x1b[0m');
  });
});
