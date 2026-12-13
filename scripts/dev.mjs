import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const root = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const watchRoot = root.replaceAll('\\', '/');
const generatedWatchPaths = [
  '.runtime/**',
  '.packaging/**',
  '.deps/**',
  'native/**/bin/**',
  'native/**/obj/**',
  'native/**/publish/**',
].map((relative) => `${watchRoot}/${relative}`);
const packageManager = process.env.npm_execpath;
if (!packageManager) throw new Error('Start the desktop development session with pnpm dev.');
const nativeBuild = spawnSync(process.execPath, [packageManager, 'run', 'build:native'], {
  cwd: root,
  stdio: 'inherit',
  windowsHide: true,
});
if (nativeBuild.error) throw nativeBuild.error;
if (nativeBuild.status !== 0) process.exit(nativeBuild.status ?? 1);

const nonce = randomBytes(18).toString('base64');
const server = await createServer({
  html: { cspNonce: nonce },
  root,
  server: { host: '127.0.0.1', port: 0, watch: { ignored: generatedWatchPaths } },
  plugins: [
    {
      name: 'cinna-development-csp',
      transformIndexHtml: {
        order: 'pre',
        handler(html) {
          return html
            .replace("script-src 'self'", `script-src 'self' 'nonce-${nonce}'`)
            .replace("connect-src 'self'", "connect-src 'self' ws://127.0.0.1:*");
        },
      },
    },
  ],
});
await server.listen();
const address = server.httpServer.address();
if (!address || typeof address === 'string')
  throw new Error('The renderer server did not bind a local port.');
const url = `http://127.0.0.1:${address.port}/`;
const environment = { ...process.env, CINNA_DEV_SERVER_URL: url };
delete environment.ELECTRON_RUN_AS_NODE;
const electron = require('electron');
const arguments_ = ['.', ...process.argv.slice(2)];
const desktop = spawn(electron, arguments_, {
  cwd: root,
  env: environment,
  stdio: 'inherit',
  windowsHide: false,
});
let requestingExit = false;
function requestExit() {
  if (requestingExit || desktop.exitCode !== null) return;
  requestingExit = true;
  const request = spawn(electron, [...arguments_, '--request-exit'], {
    cwd: root,
    env: environment,
    stdio: 'inherit',
    windowsHide: true,
  });
  request.on('error', (error) =>
    console.error('Close the application window to finish development.', error),
  );
  request.on('close', () => {
    requestingExit = false;
  });
}
process.on('SIGINT', requestExit);
process.on('SIGTERM', requestExit);
desktop.on('error', async (error) => {
  console.error(error);
  await server.close();
  process.exitCode = 1;
});
desktop.on('close', async (code) => {
  await server.close();
  process.exitCode = code ?? 1;
});
console.log(`Desktop renderer ready at ${url}`);
