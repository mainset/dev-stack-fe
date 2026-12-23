// Run by a test with inspector flags of its own (`node --inspect …`): starts a
// render process, and prints what that process got.
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import {
  RenderProcess,
  hasDroppedInspectorFlags,
} from '../../../../../dist/esm/services/ssr-dev-server/render-process.mjs';

const renderProcess = await RenderProcess.start({
  ssrServerEntryPath: fileURLToPath(
    new URL('./fake-render-server.mjs', import.meta.url),
  ),
  ssrServerConfigPath: 'listen',
});
const report = await (await fetch(`${renderProcess.target}/report`)).json();

renderProcess.retire();
await renderProcess.exited;
// NOTE: lets the child's own output (an inspector error, if any) arrive first
await sleep(50);

console.log(JSON.stringify({ hasDroppedInspectorFlags, ...report }));
