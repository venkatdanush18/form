import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const envPath = join(projectRoot, '.env');

function readFreesoundKey() {
  if (process.env.FREESOUND_API_KEY?.trim()) return process.env.FREESOUND_API_KEY.trim();
  try {
    const line = readFileSync(envPath, 'utf8')
      .split(/\r?\n/)
      .find((entry) => /^\s*FREESOUND_API_KEY\s*=/.test(entry) && !/^\s*#/.test(entry));
    if (!line) return '';
    return line.replace(/^\s*FREESOUND_API_KEY\s*=\s*/, '').trim().replace(/^(["'])(.*)\1$/, '$2');
  } catch {
    return '';
  }
}

const apiKey = readFreesoundKey();
if (!apiKey) {
  console.error(`Freesound MCP needs FREESOUND_API_KEY in ${envPath}.`);
  process.exit(1);
}

const downloadDir = join(projectRoot, 'public', 'assets', 'sounds', 'freesound');
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const server = spawn(npx, ['--yes', '@mushan_bit/freesound-mcp@1.3.2'], {
  cwd: projectRoot,
  env: {
    ...process.env,
    FREESOUND_API_KEY: apiKey,
    FREESOUND_DOWNLOAD_DIR: process.env.FREESOUND_DOWNLOAD_DIR || downloadDir,
  },
  stdio: 'inherit',
});

server.on('error', (error) => {
  console.error(`Could not start Freesound MCP: ${error.message}`);
  process.exit(1);
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.kill(signal));
}
server.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});
