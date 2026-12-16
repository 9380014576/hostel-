import { spawn, type ChildProcess } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';
import dotenv from 'dotenv';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PYTHON_HOST = '127.0.0.1';
const PYTHON_PORT = Number(process.env.PYTHON_PORT || 5050);
const PORT = 3000;

let pythonProcess: ChildProcess | null = null;

function startPythonBackend(): ChildProcess {
  const pythonExecutable = process.platform === 'win32' ? 'python' : 'python3';
  const child = spawn(pythonExecutable, ['backend/app.py'], {
    cwd: __dirname,
    env: {
      ...process.env,
      PYTHON_HOST,
      PYTHON_PORT: String(PYTHON_PORT),
    },
    stdio: 'inherit',
  });

  child.on('exit', (code, signal) => {
    if (code !== 0 && signal !== 'SIGTERM' && signal !== 'SIGINT') {
      console.error(`Python backend exited unexpectedly (code=${code}, signal=${signal})`);
    }
  });

  return child;
}

function waitForPythonHealth(timeoutMs = 8000): Promise<void> {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(
        { host: PYTHON_HOST, port: PYTHON_PORT, path: '/api/health', timeout: 1000 },
        (res) => {
          res.resume();
          if (res.statusCode === 200) {
            resolve();
          } else if (Date.now() - start > timeoutMs) {
            reject(new Error(`Python backend health check returned ${res.statusCode}`));
          } else {
            setTimeout(check, 150);
          }
        },
      );
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) {
          reject(new Error('Timed out waiting for Python backend on port ' + PYTHON_PORT));
        } else {
          setTimeout(check, 150);
        }
      });
    };
    check();
  });
}

function proxyToPython(req: Request, res: Response): void {
  const headers: Record<string, string | string[] | undefined> = { ...req.headers };
  delete headers.host;
  headers['x-forwarded-host'] = req.headers.host || `localhost:${PORT}`;

  const proxyReq = http.request(
    {
      host: PYTHON_HOST,
      port: PYTHON_PORT,
      path: req.originalUrl,
      method: req.method,
      headers,
    },
    (proxyRes) => {
      res.status(proxyRes.statusCode || 502);
      for (const [key, value] of Object.entries(proxyRes.headers)) {
        if (value !== undefined) {
          res.setHeader(key, value);
        }
      }
      proxyRes.pipe(res);
    },
  );

  proxyReq.on('error', (err) => {
    if (!res.headersSent) {
      res.status(502).json({ error: `Backend unavailable: ${err.message}` });
    }
  });

  req.pipe(proxyReq);
}

async function main(): Promise<void> {
  pythonProcess = startPythonBackend();
  await waitForPythonHealth();

  const app = express();
  app.set('trust proxy', 1);

  // Forward all /api requests directly to the Python backend
  app.use('/api', (req, res) => {
    proxyToPython(req, res);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`HCMS server listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = () => {
    server.close();
    if (pythonProcess && !pythonProcess.killed) {
      pythonProcess.kill('SIGTERM');
    }
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  if (pythonProcess && !pythonProcess.killed) {
    pythonProcess.kill('SIGTERM');
  }
  process.exit(1);
});
