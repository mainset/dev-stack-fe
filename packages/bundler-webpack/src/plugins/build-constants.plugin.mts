import type { Compiler } from 'webpack';

/** Anything JSON can hold. {undefined}: the constant is `undefined`. */
type BuildConstantValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | BuildConstantValue[]
  | { [key: string]: BuildConstantValue };

/**
 * Constants the app's code reads by name, with the values they have while it is
 * built: `new BuildConstantsPlugin({ API_URL: process.env.API_URL })`.
 *
 * webpack's DefinePlugin takes code, so a plain string has to be quoted first:
 * here a value is a value. It is also webpack's own copy that is used: the app
 * needs no `webpack` dependency.
 *
 * !IMPORTANT: the values end up in the browser's files, for anyone to read:
 * never a secret.
 */
class BuildConstantsPlugin {
  private readonly valueByName: Record<string, BuildConstantValue>;

  constructor(valueByName: Record<string, BuildConstantValue>) {
    this.valueByName = valueByName;
  }

  apply(compiler: Compiler) {
    new compiler.webpack.DefinePlugin(
      Object.fromEntries(
        Object.entries(this.valueByName).map(([name, value]) => [
          name,
          value === undefined ? 'undefined' : JSON.stringify(value),
        ]),
      ),
    ).apply(compiler);
  }
}

export { BuildConstantsPlugin };
export type { BuildConstantValue };
