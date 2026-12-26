import { runtimePathById } from '@mainset/cli/runtime';
import {
  type SSRConfigParams,
  readHtmlTemplate,
  renderHtmlTemplate,
} from '@mainset/cli/ssr-server';
import path from 'path';
import ReactDOMServer from 'react-dom/server';

import provideServerReactApp from '../src/app.server';
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import proxyConfigByPath from './proxy.config.mjs';

const ssrServerConfig: SSRConfigParams = {
  serveStatics: [
    {
      rootPath: path.join(runtimePathById.dist, 'public'),
    },
  ],
  proxyConfigByPath,
  renderSSRContentByPath: {
    async '/{*any}'({ reqUrl, fullUrl }) {
      // Pass both requestUrl (relative) and fullUrl to provider of React App for server-side rendering
      const appElement = await provideServerReactApp({ reqUrl, fullUrl });

      return {
        html: renderHtmlTemplate(await readHtmlTemplate(), {
          rootId: 'example-react',
          html: ReactDOMServer.renderToString(appElement),
        }),
      };
    },
  },
};

export default ssrServerConfig;
