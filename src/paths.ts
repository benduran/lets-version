import path from 'node:path';
import appRootPath from 'app-root-path';

export const DEFAULT_CWD = appRootPath.toString();

export function resolvePath(filePath: string): string {
  return path.resolve(filePath);
}

export function isPathInside(parent: string, child: string): boolean {
  const relative = path.relative(resolvePath(parent), resolvePath(child));
  const [firstSegment] = relative.split(path.sep);
  return relative !== '' && firstSegment !== '..' && !path.isAbsolute(relative);
}

export function splitLines(output: string): string[] {
  return output
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean);
}

export function splitNul(output: string): string[] {
  return output.split('\0').filter(Boolean);
}
