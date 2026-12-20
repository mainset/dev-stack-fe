import { merge } from '@mainset/toolkit-js';
import type { LibConfig, RslibConfig } from '@rslib/core';

/** A preset, and the config generated from it: its {lib} (the formats it builds) is always set */
type RslibPresetConfig = RslibConfig & { lib: LibConfig[] };

function initRslibConfigGenerator(dynamicConfigRslib: RslibPresetConfig) {
  const { lib, ...presetOptions } = dynamicConfigRslib;

  // NOTE: the formats are the preset's: an extension has no {lib}, {merge} would add its libs
  // to the preset's instead of replacing them
  return (
    extendedConfig: Omit<RslibConfig, 'lib'> = {},
  ): RslibPresetConfig => ({
    ...merge(presetOptions, extendedConfig),
    lib,
  });
}

export { initRslibConfigGenerator, merge };
export type { RslibPresetConfig };
