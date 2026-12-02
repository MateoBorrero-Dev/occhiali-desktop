import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RestoreCoordinator } from '../src/main/backup/restore-recovery';
import { ApplicationDatabase } from '../src/main/database';

const probe = [
  "import { realpathSync } from 'node:fs';",
  "import { join } from 'node:path';",
  'import { acquireWindowsProfileLock } from ' +
    JSON.stringify(new URL('../src/main/profile-lock.ts', import.meta.url).href) +
    ';',
  'import { recoverInterruptedRestore } from ' +
    JSON.stringify(new URL('../src/main/backup/restore-recovery.ts', import.meta.url).href) +
    ';',
  'const [path, operation] = process.argv.slice(1);',
  'const profile = realpathSync.native(path);',
  'if (!await acquireWindowsProfileLock(profile)) {',
  "  console.log('busy');",
  "} else if (operation === 'hold') {",
  '  process.stdin.resume();',
  "  console.log('acquired');",
  '} else {',
  "  console.log(recoverInterruptedRestore(join(profile, 'optica.sqlite3')).action);",
  '}',
].join('\n');

describe.skipIf(process.platform !== 'win32')('bloqueo de perfiles Windows entre procesos', () => {
  const directories: string[] = [];
  const children: ChildProcess[] = [];

  function directory(): string {
    const path = mkdtempSync(join(resolve(tmpdir()), 'occhiali-test-profile-lock-'));
    directories.push(path);
    return path;
  }

  function launch(profile: string, operation: 'hold' | 'recover') {
    const child = spawn(
      process.execPath,
      [
        '--disable-warning=ExperimentalWarning',
        '--experimental-strip-types',
        '--input-type=module',
        '-e',
        probe,
        profile,
        operation,
      ],
      { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true },
    );
    children.push(child);
    let output = '';
    let errors = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      output += chunk;
    });
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      errors += chunk;
    });
    child.on('error', (error) => {
      errors += error.message;
    });
    return {
      child,
      result: () =>
        vi.waitFor(
          () => {
            expect(output.trim(), errors).not.toBe('');
            return output.trim();
          },
          { timeout: 4000 },
        ),
    };
  }

  async function stop(child: ChildProcess) {
    if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
    const exit = once(child, 'exit');
    child.kill('SIGKILL');
    await exit;
  }

  function writeFictitiousDatabase(path: string, firstName: string): void {
    const db = ApplicationDatabase.open(path);
    try {
      db.clients.create({ firstName, lastName: 'Prueba ficticia' });
    } finally {
      db.close();
    }
  }

  afterEach(async () => {
    await Promise.all(children.splice(0).map(stop));
    for (const path of directories.splice(0)) {
      const target = resolve(path);
      if (
        dirname(target) !== resolve(tmpdir()) ||
        !basename(target).startsWith('occhiali-test-profile-lock-')
      )
        throw new Error('La ruta no corresponde al QA temporal de exclusión por perfil.');
      rmSync(target, { recursive: true, force: true });
    }
  });

  it('permite solo uno de dos arranques simultáneos sobre el mismo perfil', async () => {
    const profile = directory();
    const first = launch(profile, 'hold');
    const second = launch(profile + '\\.', 'hold');
    expect((await Promise.all([first.result(), second.result()])).sort()).toEqual([
      'acquired',
      'busy',
    ]);
  });

  it('permite dos perfiles independientes y libera el bloqueo al cerrar normalmente', async () => {
    const profile = directory();
    const first = launch(profile, 'hold');
    const second = launch(directory(), 'hold');
    expect(await Promise.all([first.result(), second.result()])).toEqual(['acquired', 'acquired']);
    const closed = once(first.child, 'exit');
    first.child.stdin?.end();
    expect(await closed).toEqual([0, null]);
    expect(await launch(profile, 'recover').result()).toBe('none');
  });

  it('preserva la restauración en curso y permite recuperar SQLite después de un cierre abrupto', async () => {
    const profile = directory();
    const owner = launch(profile, 'hold');
    expect(await owner.result()).toBe('acquired');
    const active = join(profile, 'optica.sqlite3');
    const staging = join(profile, '.restore-staging-0000000000000001.sqlite3');
    writeFictitiousDatabase(active, 'Anterior');
    writeFictitiousDatabase(staging, 'Candidata');
    const restore = new RestoreCoordinator(active);
    restore.begin(staging);
    restore.moveActiveToRollback();
    const files = [restore.statePath, restore.rollbackPath, staging];
    const pending = files.map((path) => readFileSync(path));

    expect(await launch(profile, 'recover').result()).toBe('busy');
    expect(files.map((path) => readFileSync(path))).toEqual(pending);
    expect(existsSync(active)).toBe(false);

    await stop(owner.child);
    expect(await launch(profile, 'recover').result()).toBe('rolled-back');
    const db = ApplicationDatabase.open(active);
    try {
      expect(db.clients.list().map(({ firstName }) => firstName)).toEqual(['Anterior']);
      expect(db.integrityCheck()).toBe('ok');
      expect(db.foreignKeyViolations()).toEqual([]);
    } finally {
      db.close();
    }
  });
});
