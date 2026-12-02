import { createHash } from 'node:crypto';
import { createServer } from 'node:net';

export function acquireWindowsProfileLock(profilePath: string): Promise<boolean> {
  // Electron's Windows lock also keys on the executable name. The pipe keeps
  // different Occhiali executables from opening the same physical profile.
  const profileId = createHash('sha256').update(profilePath.toLowerCase()).digest('hex');
  const pipe = '\\\\.\\pipe\\occhiali-desktop-profile-' + profileId;
  return new Promise((resolve, reject) => {
    const lock = createServer((socket) => socket.destroy());
    lock.once('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE') resolve(false);
      else reject(error);
    });
    lock.listen(pipe, () => {
      // Windows releases the pipe when the process exits, including after a crash.
      lock.unref();
      resolve(true);
    });
  });
}
