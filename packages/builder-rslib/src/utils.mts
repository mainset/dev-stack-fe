import { runtimePathById } from '@mainset/cli/runtime';
import { merge } from '@mainset/toolkit-js';
import type { LibConfig, RslibConfig } from '@rslib/core';
import path from 'path';

/** A preset, and the config generated from it: its {lib} (the formats it builds) is always set */
type RslibPresetConfig = RslibConfig & { lib: LibConfig[] };

interface GenerateRslibConfigOptions {
  /** The formats to build. Default: every one of the preset, `esm` and `cjs` */
  formats?: ('esm' | 'cjs')[];
  /**
   * Files of {src} that don't ship, besides the tests: globs from {src}, e.g.
   * `['**\/*.html']`. For `--bundless`: a bundle has only what is imported
   */
  exclude?: string[];
}

/** The files in {src} that match {pattern}, for a list of entries. */
const toSourceGlob = (pattern: string) =>
  // NOTE: the {.replace} is required to make the path work on Windows OS
  path.join(runtimePathById.src, pattern).replace(/\\/gu, '/');

function initRslibConfigGenerator(dynamicConfigRslib: RslibPresetConfig) {
  const { lib, ...presetOptions } = dynamicConfigRslib;

  // NOTE: the formats are the preset's: an extension has no {lib}, {merge} would add its libs
  // to the preset's instead of replacing them
  return (
    extendedConfig: Omit<RslibConfig, 'lib'> = {},
    { formats, exclude = [] }: GenerateRslibConfigOptions = {},
  ): RslibPresetConfig => {
    // NOTE: the same for an entry the extension has too: {merge} would add its files to the
    // preset's list, which is every file of {src}
    const extendedEntryNames = Object.keys(extendedConfig.source?.entry ?? {});
    const presetEntry = Object.fromEntries(
      Object.entries(presetOptions.source?.entry ?? {}).filter(
        ([entryName]) => !extendedEntryNames.includes(entryName),
      ),
    );
    // NOTE: ... and for the browsers: those of both would be compiled for
    const { overrideBrowserslist, ...presetOutput } =
      presetOptions.output ?? {};

    const config = merge<Omit<RslibConfig, 'lib'>>(
      {
        ...presetOptions,
        source: { ...presetOptions.source, entry: presetEntry },
        output: {
          ...presetOutput,
          ...(overrideBrowserslist &&
            !extendedConfig.output?.overrideBrowserslist && {
              overrideBrowserslist,
            }),
        },
      },
      extendedConfig,
    );

    const excludedGlobs = exclude.map((pattern) => `!${toSourceGlob(pattern)}`);

    return {
      ...config,
      source: {
        ...config.source,
        entry: Object.fromEntries(
          Object.entries(config.source?.entry ?? {}).map(([name, files]) => [
            name,
            // NOTE: a list is of globs: a bundle's entry is one file
            Array.isArray(files) ? [...files, ...excludedGlobs] : files,
          ]),
        ),
      },
      lib: formats
        ? lib.filter(({ format }) =>
            (formats as (string | undefined)[]).includes(format),
          )
        : lib,
    };
  };
}

export { initRslibConfigGenerator, merge, toSourceGlob };
export type { GenerateRslibConfigOptions, RslibPresetConfig };
