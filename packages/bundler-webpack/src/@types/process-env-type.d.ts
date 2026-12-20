import '@mainset/cli/process-env-type';

// webpack replaces `process.env.NODE_ENV` with its mode (`optimization.nodeEnv`)
// in every bundle it builds — in the browser's too, where nothing else of
// `process` exists. Declared in the shape @types/node uses, so the two merge in
// a program that has both (an SSR app's server code); {NODE_ENV} itself comes
// from @mainset/cli's ProcessEnv above.
declare global {
  namespace NodeJS {
    interface Process {
      env: ProcessEnv;
    }
  }
  var process: NodeJS.Process;
}
