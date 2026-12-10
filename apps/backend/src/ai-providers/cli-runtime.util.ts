import { accessSync, constants } from 'fs';
import * as os from 'os';
import * as path from 'path';

export function getRuntimeHome(): string {
  return process.env.HOME || os.homedir();
}

export function getLocalPrefixDir(): string {
  return process.env.NPM_CONFIG_PREFIX || path.join(getRuntimeHome(), '.local');
}

export function getLocalBinDir(): string {
  return path.join(getLocalPrefixDir(), 'bin');
}

export function getRuntimeSearchPaths(): string[] {
  const candidates: string[] = [
    getLocalBinDir(),
    path.join(getRuntimeHome(), '.local', 'bin'),
    '/usr/local/bin',
    '/usr/bin',
    '/bin',
  ];

  const existingPath = (process.env.PATH || '').split(':').filter(Boolean);
  return Array.from(new Set([...candidates, ...existingPath]));
}

export function getRuntimeEnv(extraEnv?: Record<string, string>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    HOME: getRuntimeHome(),
    NPM_CONFIG_PREFIX: getLocalPrefixDir(),
    PATH: getRuntimeSearchPaths().join(':'),
    NO_UPDATE_NOTIFIER: '1',
    npm_config_update_notifier: 'false',
    ...(extraEnv || {}),
  };
  return env;
}

export function findCliBinary(binaryName: string): string | null {
  for (const dir of getRuntimeSearchPaths()) {
    const fullPath = path.join(dir, binaryName);
    try {
      accessSync(fullPath, constants.X_OK);
      return fullPath;
    } catch {
      // continua busca nos próximos diretórios
    }
  }
  return null;
}
