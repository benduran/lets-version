import { Buffer } from 'node:buffer';
import { spawn } from 'node:child_process';

export type ExecOpts = {
  cwd: string;
  input?: string | undefined;
  stdio: 'inherit' | 'ignore' | 'pipe';
};

export function exec(
  command: string,
  args: readonly string[],
  opts: ExecOpts,
): Promise<string> {
  if (process.env.LETS_VERSION_VERBOSE === 'true')
    console.info('Executing', [command, ...args].join(' '), 'in', opts.cwd);

  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: opts.cwd, stdio: opts.stdio });

    const stderr: Buffer[] = [];
    const stdout: Buffer[] = [];
    let spawnError: Error | undefined;

    child.on('error', error => {
      spawnError = error;
    });
    child.stderr?.on('data', (chunk: Buffer) => stderr.push(chunk));
    child.stdout?.on('data', (chunk: Buffer) => stdout.push(chunk));
    child.stdin?.end(opts.input);

    child.once('close', (code, signal) => {
      if (spawnError) return reject(spawnError);

      const details = Buffer.concat(stderr).toString('utf8').trim();
      if (code !== 0)
        return reject(
          new Error(
            details ||
              `${command} ${args.join(' ')} ${
                signal
                  ? `was terminated by ${signal}`
                  : `exited with code ${code}`
              }`,
          ),
        );

      return resolve(Buffer.concat(stdout).toString('utf8'));
    });
  });
}
