import { spawn } from 'node:child_process';
const children = [
  spawn(process.execPath, ['--env-file=.env', '--import', 'tsx', 'apps/api/src/server.ts'], { stdio: 'inherit' }),
  spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--config', 'apps/web/vite.config.ts', 'apps/web'], { stdio: 'inherit' }),
];
function stop() { for (const child of children) child.kill(); }
for (const child of children) child.on('exit', stop);
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
