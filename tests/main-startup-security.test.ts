import type { BrowserWindowConstructorOptions } from 'electron';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Headers = { responseHeaders: Record<string, string[]> };

const mocks = vi.hoisted(() => {
  const loadFile = vi.fn<(path: string) => void>();
  const loadURL = vi.fn<(url: string) => void>();
  const close = vi.fn();
  return {
    app: {
      isPackaged: false,
      getPath: vi.fn(() => 'perfil-ficticio'),
      getVersion: vi.fn(() => '1.2.0'),
      on: vi.fn(),
      quit: vi.fn(),
      requestSingleInstanceLock: vi.fn(() => true),
      whenReady: vi.fn(() => Promise.resolve()),
    },
    browserWindow: vi.fn(function (options: BrowserWindowConstructorOptions) {
      return { loadFile, loadURL, once: vi.fn(), webContents: { on: vi.fn() }, options };
    }),
    loadFile,
    loadURL,
    close,
    configureProfile: vi.fn(() => 'perfil-ficticio'),
    getDatabasePath: vi.fn(() => 'base-ficticia.sqlite3'),
    acquireWindowsProfileLock: vi.fn(() => Promise.resolve(true)),
    recoverRestore: vi.fn(),
    openDatabase: vi.fn(() => ({ close })),
    setHeaders:
      vi.fn<(listener: (details: Headers, respond: (headers: Headers) => void) => void) => void>(),
    showErrorBox: vi.fn(),
  };
});

vi.mock('electron', () => ({
  app: mocks.app,
  BrowserWindow: mocks.browserWindow,
  dialog: { showErrorBox: mocks.showErrorBox },
  powerMonitor: { on: vi.fn() },
  safeStorage: {},
  session: {
    defaultSession: {
      setPermissionRequestHandler: vi.fn(),
      webRequest: { onHeadersReceived: mocks.setHeaders },
    },
  },
}));
vi.mock('../src/main/database/paths', () => ({
  configureUserDataPath: mocks.configureProfile,
  getDatabaseFilePath: mocks.getDatabasePath,
}));
vi.mock('../src/main/profile-lock', () => ({
  acquireWindowsProfileLock: mocks.acquireWindowsProfileLock,
}));
vi.mock('../src/main/backup/restore-recovery', () => ({
  recoverInterruptedRestore: mocks.recoverRestore,
}));
vi.mock('../src/main/database', () => ({ ApplicationDatabase: { open: mocks.openDatabase } }));
vi.mock('../src/main/ipc/register-handlers', () => ({ registerIpcHandlers: vi.fn() }));
vi.mock('../src/main/security/security-manager', () => ({ SecurityManager: class {} }));
vi.mock('../src/main/backup/backup-service', () => ({
  BackupService: class {
    public setProtectedCredentialState(): void {}
  },
}));
vi.mock('../src/main/backup/backup-credential-store', () => ({
  BackupCredentialStore: class {
    public state(): string {
      return 'MISSING';
    }
  },
}));
vi.mock('../src/main/backup/backup-scheduler', () => ({
  BackupScheduler: class {
    public start(): void {}
  },
}));

describe('arranque seguro de Occhiali', () => {
  const originalResourcesPath = Object.getOwnPropertyDescriptor(process, 'resourcesPath');
  const profileLock =
    process.platform === 'win32'
      ? mocks.acquireWindowsProfileLock
      : mocks.app.requestSingleInstanceLock;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
    mocks.app.isPackaged = false;
    vi.stubEnv('ELECTRON_RENDERER_URL', undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    if (originalResourcesPath)
      Object.defineProperty(process, 'resourcesPath', originalResourcesPath);
    else Reflect.deleteProperty(process, 'resourcesPath');
  });

  it('cierra un segundo arranque antes de recuperar o abrir la base', async () => {
    if (process.platform === 'win32') mocks.acquireWindowsProfileLock.mockResolvedValueOnce(false);
    else mocks.app.requestSingleInstanceLock.mockReturnValueOnce(false);
    await import('../src/main/index');
    await vi.waitFor(() => expect(mocks.app.quit).toHaveBeenCalledOnce());

    expect(mocks.configureProfile).toHaveBeenCalledBefore(profileLock);
    expect(mocks.app.whenReady).not.toHaveBeenCalled();
    expect(mocks.getDatabasePath).not.toHaveBeenCalled();
    expect(mocks.recoverRestore).not.toHaveBeenCalled();
    expect(mocks.openDatabase).not.toHaveBeenCalled();
    expect(mocks.loadFile).not.toHaveBeenCalled();
    expect(mocks.loadURL).not.toHaveBeenCalled();
  });

  it('carga la URL de electron-vite en desarrollo después de bloquear y recuperar el perfil', async () => {
    vi.stubEnv('ELECTRON_RENDERER_URL', 'http://localhost:5173');
    await import('../src/main/index');
    await vi.waitFor(() => expect(mocks.loadURL).toHaveBeenCalledWith('http://localhost:5173'));

    expect(profileLock).toHaveBeenCalledBefore(mocks.recoverRestore);
    expect(mocks.recoverRestore).toHaveBeenCalledBefore(mocks.openDatabase);
    expect(mocks.loadFile).not.toHaveBeenCalled();
  });

  it('empaquetada ignora la URL heredada y conserva el aislamiento de la ventana local', async () => {
    mocks.app.isPackaged = true;
    Object.defineProperty(process, 'resourcesPath', {
      configurable: true,
      value: 'recursos-ficticios',
    });
    vi.stubEnv('ELECTRON_RENDERER_URL', 'https://example.invalid/interfaz');
    await import('../src/main/index');
    await vi.waitFor(() => expect(mocks.loadFile).toHaveBeenCalledOnce());

    expect(mocks.loadFile.mock.calls[0]?.[0]).toMatch(new RegExp('renderer[/\\\\]index\\.html$'));
    expect(mocks.loadURL).not.toHaveBeenCalled();
    const preferences = mocks.browserWindow.mock.calls[0]?.[0].webPreferences;
    expect(preferences?.preload).toContain(join('preload', 'index.cjs'));
    expect(preferences).toMatchObject({
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    });
    const headers = vi.fn<(response: Headers) => void>();
    mocks.setHeaders.mock.calls[0]?.[0]({ responseHeaders: {} }, headers);
    const policy = headers.mock.calls[0]?.[0].responseHeaders['Content-Security-Policy']?.[0];
    expect(policy).toContain("connect-src 'self';");
    expect(policy).not.toContain("script-src 'self' 'unsafe-inline'");
  });
});
