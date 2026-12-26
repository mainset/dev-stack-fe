// What changes when this SSR server runs as a render process of the
// development SSR server (../ssr-dev-server): it listens on a free loopback
// port behind that server instead of on the app's port, and every page it
// renders loads the script that reloads it once a newer build is served.
// `null` otherwise: production runs none of this.
import type { AddressInfo } from 'net';

import { escapeHtml } from '../../utils/escape-html.mjs';
import {
  type SSRDevRenderListeningMessage,
  SSR_DEV__GENERATION_ENV,
  createSSRDevClientTag,
  isSSRDevRenderInspectMessage,
} from '../ssr-dev-server/ssr-dev-protocol.mjs';

type ListenAddress = Pick<
  SSRDevRenderListeningMessage,
  'listenPort' | 'listenHost'
>;

interface SSRDevRender {
  /** Where to listen: any free port, loopback only. */
  listenOptions: { port: 0; hostname: '127.0.0.1' };
  /** Tells the dev server the process accepts requests, and where. */
  reportListening: (address: AddressInfo, asked: ListenAddress) => void;
  /** {html} with the reload script, if it is a page. */
  injectClient: (html: string, contentType: string | undefined) => string;
  /** A page for an error the render threw: it reloads once the code changes. */
  renderErrorPage: (error: unknown) => string;
}

function createSSRDevRender(generation: string): SSRDevRender {
  const clientTag = createSSRDevClientTag(generation);

  // NOTE: the IPC channel closes when the dev server exits, however it exits
  // (even killed outright): a render process never outlives it
  process.on('disconnect', () => process.exit(0));

  // NOTE: `ms-cli web-app --exec serve --inspect`: the dev server asks once
  // this process serves and the port is free. A port still taken is reported
  // by Node itself and leaves the process running without the inspector.
  // Imported then only: a Node built without the inspector throws on import.
  process.on('message', (message) => {
    if (isSSRDevRenderInspectMessage(message)) {
      import('inspector').then(({ default: inspector }) => {
        if (!inspector.url()) {
          inspector.open(message.port, message.host);
        }
      });
    }
  });

  return {
    listenOptions: { port: 0, hostname: '127.0.0.1' },

    reportListening({ port }, asked) {
      const message: SSRDevRenderListeningMessage = {
        type: 'listening',
        port,
        ...asked,
      };

      process.send?.(message);
    },

    injectClient(html, contentType) {
      // NOTE: a page only — not robots.txt, a sitemap, JSON. Express sends a
      // string without a content type as HTML.
      if (contentType && !contentType.includes('text/html')) {
        return html;
      }

      const bodyEndIndex = html.lastIndexOf('</body>');

      return bodyEndIndex === -1
        ? `${html}${clientTag}`
        : `${html.slice(0, bodyEndIndex)}${clientTag}${html.slice(bodyEndIndex)}`;
    },

    renderErrorPage: (error) =>
      `<!doctype html><html><head><meta charset="utf-8"><title>500 — Internal Server Error</title></head><body><pre>${escapeHtml(
        error instanceof Error ? (error.stack ?? error.message) : String(error),
      )}</pre>${clientTag}</body></html>`,
  };
}

const generation = process.env[SSR_DEV__GENERATION_ENV];

const ssrDevRender: SSRDevRender | null =
  generation && typeof process.send === 'function'
    ? createSSRDevRender(generation)
    : null;

export { ssrDevRender };
