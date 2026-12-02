import { app, BrowserWindow, dialog, powerMonitor, safeStorage, session } from 'electron';
import { join } from 'node:path';
import { ApplicationDatabase } from './database';
import { configureUserDataPath, getDatabaseFilePath } from './database/paths';
import { registerIpcHandlers } from './ipc/register-handlers';
import { SecurityManager } from './security/security-manager';
import { BackupService } from './backup/backup-service';
import { recoverInterruptedRestore } from './backup/restore-recovery';
import { BackupCredentialStore } from './backup/backup-credential-store';
import { BackupScheduler } from './backup/backup-scheduler';
import { acquireWindowsProfileLock } from './profile-lock';

const developmentRendererUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL;
const useMinimumQaWindow = process.env.OPTICA_QA_WINDOW_SIZE === 'minimum';
let applicationDatabase: ApplicationDatabase | null = null;
let backupService: BackupService | null = null;
let backupScheduler: BackupScheduler | null = null;
let waitingToQuit = false;
let quitAfterCriticalOperation = false;

function windowIconPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'branding', 'occhiali-windows.ico')
    : join(__dirname, '../../resources/branding/occhiali-windows.ico');
}

function contentSecurityPolicy(): string {
  const connectSource = developmentRendererUrl ? "'self' ws: http://localhost:*" : "'self'";
  const scriptSource = developmentRendererUrl ? "'self' 'unsafe-inline'" : "'self'";

  return [
    "default-src 'self'",
    "base-uri 'self'",
    `connect-src ${connectSource}`,
    "font-src 'self'",
    "form-action 'none'",
    "frame-ancestors 'none'",
    "img-src 'self' data:",
    "object-src 'none'",
    `script-src ${scriptSource}`,
    "style-src 'self' 'unsafe-inline'",
  ].join('; ');
}

function configureSecurity(): void {
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [contentSecurityPolicy()],
      },
    });
  });

  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (event) => event.preventDefault());
  });
}

function createMainWindow(): BrowserWindow {
  const mainWindow = new BrowserWindow({
    width: useMinimumQaWindow ? 820 : 1180,
    height: useMinimumQaWindow ? 600 : 760,
    minWidth: 820,
    minHeight: 600,
    show: false,
    title: 'OCCHIALI — Sistema de Gestión Óptica',
    backgroundColor: '#f8fafc',
    autoHideMenuBar: true,
    icon: windowIconPath(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow.show());

  mainWindow.webContents.on('did-fail-load', (_event, code, description) => {
    console.error(`No se pudo cargar la interfaz (${code}): ${description}`);
  });

  if (developmentRendererUrl) {
    void mainWindow.loadURL(developmentRendererUrl);
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
  }

  return mainWindow;
}

async function startApplication(): Promise<void> {
  const profile = configureUserDataPath();
  const hasProfileLock =
    process.platform === 'win32'
      ? await acquireWindowsProfileLock(profile)
      : app.requestSingleInstanceLock();
  if (!hasProfileLock) {
    app.quit();
    return;
  }

  await app.whenReady();
  const databasePath = getDatabaseFilePath();
  recoverInterruptedRestore(databasePath);
  applicationDatabase = ApplicationDatabase.open(databasePath);
  const securityManager = new SecurityManager(join(app.getPath('userData'), 'security.json'));
  backupService = new BackupService(
    join(app.getPath('userData'), 'backup-settings.json'),
    app.getVersion(),
  );
  const backupCredentials = new BackupCredentialStore(
    join(app.getPath('userData'), 'backup-credential.json'),
    safeStorage,
  );
  backupService.setProtectedCredentialState(backupCredentials.state());
  backupScheduler = new BackupScheduler(backupService, backupCredentials, applicationDatabase);
  configureSecurity();
  registerIpcHandlers(
    applicationDatabase,
    securityManager,
    backupService,
    databasePath,
    backupCredentials,
    () => backupScheduler!.refreshCredentialAndCheck('CONFIGURATION'),
  );
  createMainWindow();
  backupScheduler.start();
  powerMonitor.on('resume', () => void backupScheduler?.checkNow('RESUME'));

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
}

app.on('before-quit', (event) => {
  backupScheduler?.stop();
  if (backupService?.isCriticalOperation() && !quitAfterCriticalOperation) {
    event.preventDefault();
    if (!waitingToQuit) {
      waitingToQuit = true;
      void backupService.waitUntilIdle().then(() => {
        quitAfterCriticalOperation = true;
        app.quit();
      });
    }
    return;
  }
  applicationDatabase?.close();
  applicationDatabase = null;
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

void startApplication().catch(async () => {
  await app.whenReady();
  dialog.showErrorBox(
    'No se pudo iniciar la aplicación',
    'No fue posible abrir el almacenamiento local. Cerrá la aplicación y volvé a intentarlo.',
  );
  app.quit();
});
