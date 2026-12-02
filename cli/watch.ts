/**
 * Watch mode: run the CLI again under `bun --watch`.
 *
 * Bun restarts the process whenever a file it imported changes, which covers
 * the solution, everything the solution imports from lib/, and the day's txt
 * files (run.ts loads those with text imports for exactly this reason).
 */

/** Set in the watched process so it knows not to start another watcher. */
export const WATCH_ENV = "AOC_WATCH";

/**
 * The command line for the watched process.
 * --no-clear-screen: by default bun --watch wipes the terminal *and* its
 * scrollback on every restart; we print a separator line instead.
 */
export function watchCommand(
  bun: string,
  script: string,
  args: string[],
): string[] {
  return [bun, "--watch", "--no-clear-screen", script, ...args];
}

type Execve = (
  file: string,
  args: string[],
  env: Record<string, string>,
) => never;

/** Replace this process with a watching one (or, failing that, supervise one). */
export async function startWatching(
  script: string,
  args: string[],
): Promise<void> {
  const command = watchCommand(process.execPath, script, args);
  const env: Record<string, string> = { [WATCH_ENV]: "1" };
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && key !== WATCH_ENV) env[key] = value;
  }

  // Preferred: become the watcher. With no parent process in between, Ctrl-C
  // and other signals reach it directly and nothing can be left running.
  const execve: Execve | undefined = (process as { execve?: Execve }).execve;
  if (typeof execve === "function") {
    try {
      execve.call(process, command[0], command, env);
    } catch {
      // Not supported on this platform: fall through to spawning a child.
    }
  }

  // Fallback: run the watcher as a child and pass signals on to it.
  const child = Bun.spawn(command, {
    env,
    stdio: ["inherit", "inherit", "inherit"],
  });
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.on(signal, () => child.kill(signal));
  }
  process.exitCode = await child.exited;
}
