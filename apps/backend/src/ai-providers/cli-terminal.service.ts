import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  MessageEvent,
  NotFoundException,
  OnModuleDestroy,
} from '@nestjs/common';
import { ChildProcessWithoutNullStreams, spawn } from 'child_process';
import { randomUUID } from 'crypto';
import { Observable, Subject } from 'rxjs';
import { CliCommandSpec } from './ai-provider.interface';
import { findCliBinary, getRuntimeEnv, getRuntimeHome } from './cli-runtime.util';

export type CliTerminalAction = 'install' | 'update' | 'login';

export interface CliTerminalEventPayload {
  type: 'init' | 'output' | 'exit' | 'ping';
  data?: string;
  exitCode?: number;
}

interface CliTerminalSession {
  id: string;
  providerSlug: string;
  action: CliTerminalAction;
  ownerUserId: string;
  description: string;
  child: ChildProcessWithoutNullStreams;
  historyBuffers: Buffer[];
  historyBytes: number;
  subject: Subject<CliTerminalEventPayload>;
  exited: boolean;
  exitCode: number | null;
  timeoutHandle: NodeJS.Timeout;
  cleanupHandle?: NodeJS.Timeout;
}

const MAX_HISTORY_BYTES = 256 * 1024;
const SESSION_TIMEOUT_MS = 10 * 60 * 1000;

const PYTHON_PTY_BRIDGE = `
import base64, errno, fcntl, json, os, pty, select, signal, struct, sys, termios

def set_winsize(fd, rows, cols):
    try:
        fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", max(1, rows), max(1, cols), 0, 0))
    except OSError:
        pass

cols = int(sys.argv[1])
rows = int(sys.argv[2])
cmd = sys.argv[3:]

master_fd, slave_fd = pty.openpty()
set_winsize(master_fd, rows, cols)

pid = os.fork()
if pid == 0:
    os.setsid()
    os.close(master_fd)
    fcntl.ioctl(slave_fd, termios.TIOCSCTTY, 0)
    os.dup2(slave_fd, 0)
    os.dup2(slave_fd, 1)
    os.dup2(slave_fd, 2)
    if slave_fd > 2:
        os.close(slave_fd)
    os.environ["TERM"] = "xterm-256color"
    os.environ["COLORTERM"] = "truecolor"
    try:
        os.execvpe(cmd[0], cmd, os.environ)
    except Exception as exc:
        sys.stderr.write(f"Falha ao iniciar processo '{cmd[0]}': {exc}\\r\\n")
        os._exit(127)

os.close(slave_fd)

def forward_term(signum, _frame):
    try:
        os.killpg(pid, signal.SIGTERM)
    except OSError:
        pass

signal.signal(signal.SIGTERM, forward_term)
signal.signal(signal.SIGINT, forward_term)

stdin_open = True
stdin_buf = b""
master_open = True

while master_open:
    watch_fds = [master_fd]
    if stdin_open:
        watch_fds.append(0)
    try:
        rlist, _, _ = select.select(watch_fds, [], [], 0.25)
    except InterruptedError:
        continue

    if master_fd in rlist:
        try:
            chunk = os.read(master_fd, 8192)
            if not chunk:
                master_open = False
            else:
                os.write(1, chunk)
        except OSError as exc:
            if exc.errno == errno.EIO:
                master_open = False
            else:
                raise

    if stdin_open and 0 in rlist:
        try:
            in_chunk = os.read(0, 8192)
        except OSError:
            in_chunk = b""
        if not in_chunk:
            stdin_open = False
        else:
            stdin_buf += in_chunk
            while b"\\n" in stdin_buf:
                raw_line, stdin_buf = stdin_buf.split(b"\\n", 1)
                if not raw_line.strip():
                    continue
                try:
                    msg = json.loads(raw_line.decode("utf-8"))
                    mtype = msg.get("type")
                    if mtype == "input":
                        payload = base64.b64decode(msg.get("data", ""))
                        view = memoryview(payload)
                        while view:
                            written = os.write(master_fd, view)
                            view = view[written:]
                    elif mtype == "resize":
                        c = int(msg.get("cols", cols))
                        r = int(msg.get("rows", rows))
                        set_winsize(master_fd, r, c)
                        try:
                            os.killpg(pid, signal.SIGWINCH)
                        except OSError:
                            pass
                except Exception:
                    pass

try:
    os.close(master_fd)
except OSError:
    pass

_, status = os.waitpid(pid, 0)
if os.WIFEXITED(status):
    sys.exit(os.WEXITSTATUS(status))
elif os.WIFSIGNALED(status):
    sys.exit(128 + os.WTERMSIG(status))
sys.exit(1)
`;

@Injectable()
export class CliTerminalService implements OnModuleDestroy {
  private readonly sessions = new Map<string, CliTerminalSession>();

  onModuleDestroy() {
    for (const session of this.sessions.values()) {
      this.terminateSession(session);
    }
    this.sessions.clear();
  }

  startSession(params: {
    providerSlug: string;
    action: CliTerminalAction;
    ownerUserId: string;
    spec: CliCommandSpec;
    cols?: number;
    rows?: number;
    onComplete?: (exitCode: number) => Promise<void>;
  }): { sessionId: string; action: CliTerminalAction; description: string } {
    const pythonBin = findCliBinary('python3');
    if (!pythonBin) {
      throw new BadRequestException(
        'Runtime Python 3 não encontrado no container para alocar terminal PTY.',
      );
    }

    // Encerra sessão anterior do mesmo provedor caso esteja ociosa/aberta
    for (const existing of this.sessions.values()) {
      if (existing.providerSlug === params.providerSlug && !existing.exited) {
        this.terminateSession(existing);
        this.sessions.delete(existing.id);
      }
    }

    const cols = Math.min(Math.max(params.cols || 92, 40), 240);
    const rows = Math.min(Math.max(params.rows || 24, 10), 100);
    const sessionId = randomUUID();

    const child = spawn(
      pythonBin,
      ['-u', '-c', PYTHON_PTY_BRIDGE, String(cols), String(rows), params.spec.command, ...params.spec.args],
      {
        cwd: getRuntimeHome(),
        env: getRuntimeEnv(params.spec.env),
        stdio: ['pipe', 'pipe', 'pipe'],
      },
    );

    const subject = new Subject<CliTerminalEventPayload>();

    const timeoutHandle = setTimeout(() => {
      const s = this.sessions.get(sessionId);
      if (s && !s.exited) {
        const msg = Buffer.from('\r\n\x1b[33m[Tempo limite da sessão atingido (10 min).]\x1b[0m\r\n', 'utf8');
        this.appendOutput(s, msg);
        this.terminateSession(s);
      }
    }, SESSION_TIMEOUT_MS);

    const session: CliTerminalSession = {
      id: sessionId,
      providerSlug: params.providerSlug,
      action: params.action,
      ownerUserId: params.ownerUserId,
      description: params.spec.description,
      child,
      historyBuffers: [],
      historyBytes: 0,
      subject,
      exited: false,
      exitCode: null,
      timeoutHandle,
    };

    this.sessions.set(sessionId, session);

    const handleChunk = (chunk: Buffer) => {
      if (!chunk || chunk.length === 0) return;
      this.appendOutput(session, chunk);
    };

    child.stdout.on('data', handleChunk);
    child.stderr.on('data', handleChunk);

    child.on('error', (err) => {
      const errBuf = Buffer.from(`\r\n\x1b[31m[Erro ao executar processo: ${err.message}]\x1b[0m\r\n`, 'utf8');
      this.appendOutput(session, errBuf);
    });

    child.on('close', (code) => {
      clearTimeout(session.timeoutHandle);
      const finalCode = code ?? 1;
      session.exited = true;
      session.exitCode = finalCode;

      void (async () => {
        try {
          await params.onComplete?.(finalCode);
        } catch {
          // ignora erro pós-conclusão no callback
        }
        session.subject.next({ type: 'exit', exitCode: finalCode });
        session.subject.complete();
        session.cleanupHandle = setTimeout(() => {
          this.sessions.delete(sessionId);
        }, 60_000);
      })();
    });

    return {
      sessionId,
      action: params.action,
      description: params.spec.description,
    };
  }

  createStream(
    providerSlug: string,
    sessionId: string,
    userId: string,
  ): Observable<MessageEvent> {
    const session = this.getAuthorizedSession(providerSlug, sessionId, userId);

    return new Observable<MessageEvent>((subscriber) => {
      if (session.historyBuffers.length > 0) {
        const snapshot = Buffer.concat(session.historyBuffers).toString('base64');
        subscriber.next({
          data: {
            type: 'init',
            data: snapshot,
          } satisfies CliTerminalEventPayload,
        });
      }

      if (session.exited) {
        subscriber.next({
          data: {
            type: 'exit',
            exitCode: session.exitCode ?? 0,
          } satisfies CliTerminalEventPayload,
        });
        subscriber.complete();
        return;
      }

      const sub = session.subject.subscribe({
        next: (payload) => subscriber.next({ data: payload }),
        complete: () => subscriber.complete(),
        error: (err) => subscriber.error(err),
      });

      const keepAlive = setInterval(() => {
        if (!session.exited) {
          subscriber.next({
            data: { type: 'ping' } satisfies CliTerminalEventPayload,
          });
        }
      }, 15_000);

      return () => {
        clearInterval(keepAlive);
        sub.unsubscribe();
      };
    });
  }

  sendInput(providerSlug: string, sessionId: string, userId: string, data: string): { ok: boolean } {
    const session = this.getAuthorizedSession(providerSlug, sessionId, userId);
    if (session.exited || session.child.stdin.destroyed) {
      return { ok: false };
    }

    const encoded = Buffer.from(data, 'utf8').toString('base64');
    session.child.stdin.write(`${JSON.stringify({ type: 'input', data: encoded })}\n`);
    return { ok: true };
  }

  resize(
    providerSlug: string,
    sessionId: string,
    userId: string,
    cols: number,
    rows: number,
  ): { ok: boolean } {
    const session = this.getAuthorizedSession(providerSlug, sessionId, userId);
    if (session.exited || session.child.stdin.destroyed) {
      return { ok: false };
    }

    const safeCols = Math.min(Math.max(Math.floor(cols || 80), 40), 240);
    const safeRows = Math.min(Math.max(Math.floor(rows || 24), 10), 100);
    session.child.stdin.write(
      `${JSON.stringify({ type: 'resize', cols: safeCols, rows: safeRows })}\n`,
    );
    return { ok: true };
  }

  closeSession(providerSlug: string, sessionId: string, userId: string): { closed: boolean } {
    const session = this.sessions.get(sessionId);
    if (!session || session.providerSlug !== providerSlug) {
      return { closed: true };
    }
    if (session.ownerUserId !== userId) {
      throw new ForbiddenException('Sessão de terminal pertence a outro usuário.');
    }

    this.terminateSession(session);
    this.sessions.delete(sessionId);
    return { closed: true };
  }

  private getAuthorizedSession(
    providerSlug: string,
    sessionId: string,
    userId: string,
  ): CliTerminalSession {
    const session = this.sessions.get(sessionId);
    if (!session || session.providerSlug !== providerSlug) {
      throw new NotFoundException('Sessão de terminal não encontrada ou encerrada.');
    }
    if (session.ownerUserId !== userId) {
      throw new ForbiddenException('Sessão de terminal pertence a outro usuário.');
    }
    return session;
  }

  private appendOutput(session: CliTerminalSession, chunk: Buffer) {
    session.historyBuffers.push(chunk);
    session.historyBytes += chunk.length;
    while (session.historyBytes > MAX_HISTORY_BYTES && session.historyBuffers.length > 1) {
      const removed = session.historyBuffers.shift();
      if (removed) {
        session.historyBytes -= removed.length;
      }
    }

    if (!session.exited) {
      session.subject.next({
        type: 'output',
        data: chunk.toString('base64'),
      });
    }
  }

  private terminateSession(session: CliTerminalSession) {
    clearTimeout(session.timeoutHandle);
    if (session.cleanupHandle) {
      clearTimeout(session.cleanupHandle);
    }
    if (!session.exited) {
      try {
        session.child.stdin.end();
      } catch {
        // ignora
      }
      try {
        session.child.kill('SIGTERM');
      } catch {
        // ignora
      }
    }
  }
}
