import { spawn } from "node:child_process";

export interface ProcResult {
  readonly code: number | null;
  readonly signal: NodeJS.Signals | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly timedOut: boolean;
  /** true si le processus a été arrêté par `signal` (annulation). */
  readonly aborted: boolean;
}

export interface ProcOptions {
  readonly cwd?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly stdin?: string;
  readonly timeoutMs: number;
  /** Appelé pour chaque ligne de stderr (progression en direct). */
  readonly onStderrLine?: (line: string) => void;
  /** Annulation : arrête le processus et tous ses descendants. */
  readonly signal?: AbortSignal;
}

/**
 * Lance un processus sans shell (arguments passés tels quels) et collecte sa sortie.
 * Il démarre dans son propre groupe de processus : un délai dépassé ou une annulation
 * arrête aussi ses descendants (le moteur lance yt-dlp, gh…).
 */
export function runProcess(cmd: string, args: readonly string[], opts: ProcOptions): Promise<ProcResult> {
  return new Promise((resolve, reject) => {
    if (opts.signal?.aborted) {
      resolve({ code: null, signal: null, stdout: "", stderr: "", timedOut: false, aborted: true });
      return;
    }
    const child = spawn(cmd, args, {
      cwd: opts.cwd,
      env: opts.env ?? process.env,
      stdio: ["pipe", "pipe", "pipe"],
      detached: true,
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let pending = "";
    let timedOut = false;
    let aborted = false;

    const killTree = (sig: NodeJS.Signals) => {
      if (child.pid === undefined) return;
      try {
        process.kill(-child.pid, sig);
      } catch {
        try {
          child.kill(sig);
        } catch {
          /* déjà terminé */
        }
      }
    };
    const stop = () => {
      killTree("SIGTERM");
      setTimeout(() => killTree("SIGKILL"), 5_000).unref();
    };

    const timer = setTimeout(() => {
      timedOut = true;
      stop();
    }, opts.timeoutMs);

    const onAbort = () => {
      aborted = true;
      stop();
    };
    opts.signal?.addEventListener("abort", onAbort, { once: true });

    child.stdout.on("data", (b: Buffer) => out.push(b));
    child.stderr.on("data", (b: Buffer) => {
      err.push(b);
      if (!opts.onStderrLine) return;
      pending += b.toString("utf8");
      const lines = pending.split(/\r?\n/);
      pending = lines.pop() ?? "";
      for (const line of lines) if (line.trim()) opts.onStderrLine(line);
    });
    child.on("error", (e) => {
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", onAbort);
      reject(e);
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", onAbort);
      if (pending.trim() && opts.onStderrLine) opts.onStderrLine(pending);
      resolve({
        code,
        signal,
        stdout: Buffer.concat(out).toString("utf8"),
        stderr: Buffer.concat(err).toString("utf8"),
        timedOut,
        aborted,
      });
    });
    // EPIPE si le processus meurt avant d'avoir lu stdin (annulation) : sans gravité.
    child.stdin.on("error", () => {});
    child.stdin.end(opts.stdin ?? "");
  });
}

/** Retire les séquences ANSI (couleurs) des journaux du moteur. */
export function stripAnsi(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/\u001b\[[0-9;]*[A-Za-z]/g, "");
}
