import { fileURLToPath } from 'url';

/**
 * The file of a loader or a preset this package depends on, found from here.
 * NOTE: by its name alone, webpack and Babel look for it from the app's folder.
 * The app doesn't have it: only this package does, unless the package manager
 * happened to put it higher up.
 */
const resolveDependencyPath = (packageName: string) =>
  fileURLToPath(import.meta.resolve(packageName));

export { resolveDependencyPath };
