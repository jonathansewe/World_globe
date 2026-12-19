// Ask the OS for an unused port. A stale process on a fixed port can silently
// serve a different checkout, even if the test's own server fails to start.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

export async function startServer() {
  const child = spawn('python3', ['-u', '-m', 'http.server', '0', '--bind', '127.0.0.1', '-d', 'public'],
    { stdio: ['ignore', 'pipe', 'ignore'] });
  const stop = () => child.kill();
  process.once('exit', stop);
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', () => reject(Error('Test HTTP server failed to start')));
    const output = createInterface({ input: child.stdout });
    output.once('line', (line) => {
      const port = / port (\d+) /.exec(line)?.[1];
      if (!port) { stop(); reject(Error('Missing test server port')); return; }
      const url = 'http://127.0.0.1:' + port + '/';
      console.log('Testing public/ in', process.cwd(), 'at', url);
      resolve({ url, stop });
    });
  });
}
