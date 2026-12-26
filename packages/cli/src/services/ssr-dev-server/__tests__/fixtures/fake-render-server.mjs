// Stands in for ssr-server.mjs in a render process: forked by RenderProcess
// with `--ssrServerConfig <behavior>`, it uses the real ssr-dev-render module
// (the IPC report, the client tag, the inspector), with no app to render.
//
// Behaviors: `listen`, `exit-early`, `crash-after:<ms>`.
import http from 'node:http';

import { ssrDevRender } from '../../../../../dist/esm/services/ssr-server/ssr-dev-render.mjs';

const behavior = process.argv[process.argv.indexOf('--ssrServerConfig') + 1];

if (behavior === 'exit-early') {
  process.exit(3);
}

const server = http.createServer((req, res) => {
  // NOTE: what the tests ask the process about itself
  if (req.url === '/report') {
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        execArgv: process.execArgv,
        nodeOptions: process.env.NODE_OPTIONS ?? null,
        generation: process.env.MS_CLI__SSR_DEV__GENERATION,
      }),
    );

    return;
  }

  res.setHeader('Content-Type', 'text/html');
  res.end(
    ssrDevRender.injectClient(
      '<html><body>fake page</body></html>',
      'text/html',
    ),
  );
});

server.listen(
  ssrDevRender.listenOptions.port,
  ssrDevRender.listenOptions.hostname,
  () => {
    ssrDevRender.reportListening(server.address(), {
      listenPort: 4321,
      listenHost: '127.0.0.1',
    });

    if (behavior.startsWith('crash-after:')) {
      setTimeout(() => process.exit(4), Number(behavior.split(':')[1]));
    }
  },
);
