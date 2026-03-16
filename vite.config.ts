import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';

function tonconnectManifestPlugin(): Plugin {
  return {
    name: 'tonconnect-manifest-dynamic',
    enforce: 'pre',
    configureServer(server) {
      const handler = (req: IncomingMessage, res: ServerResponse<IncomingMessage>) => {
        const host = req.headers.host || 'localhost';
        const forwardedProtoRaw = (req.headers['x-forwarded-proto'] as string) || '';
        // Some tunnels / clients omit x-forwarded-proto; in that case infer from host.
        const inferredProto =
          host.includes('localhost') || host.includes('127.0.0.1') ? 'http' : 'https';
        const proto = (forwardedProtoRaw.split(',')[0]?.trim() || inferredProto) as string;
        const origin = `${proto}://${host}`;
        const manifest = {
          url: origin,
          name: 'SafeTON',
          // Use a stable PNG (some wallets dislike SVG); can be replaced with your own hosted PNG later.
          iconUrl: 'https://ton.org/icon.png',
        };
        const manifestJson = JSON.stringify(manifest);

        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.end(manifestJson);
      };

      // Serve BOTH routes so wallets that hardcode `/tonconnect-manifest.json` still get a valid, origin-matching manifest.
      server.middlewares.use('/tonconnect-manifest.dynamic.json', (req, res) => handler(req, res));
      server.middlewares.use('/tonconnect-manifest.json', (req, res) => handler(req, res));
    },
  };
}

function artifactsPlugin(): Plugin {
  const artifacts = [
    {
      route: '/zk2fa-artifacts/otp.wasm',
      files: ['build/otp.wasm', 'dist/zk2fa-artifacts/otp.wasm'],
      type: 'application/wasm',
    },
    {
      route: '/zk2fa-artifacts/otp.zkey',
      files: ['build/otp.zkey', 'dist/zk2fa-artifacts/otp.zkey'],
      type: 'application/octet-stream',
    },
    {
      route: '/zk2fa-artifacts/verification_key_otp.json',
      files: ['build/verification_key_otp.json', 'dist/zk2fa-artifacts/verification_key_otp.json'],
      type: 'application/json',
    },
  ] as const;

  let outDir: string | null = null;

  function resolveExistingFile(rootDir: string, relPaths: readonly string[]): string | null {
    for (const rel of relPaths) {
      const abs = path.resolve(rootDir, rel);
      if (fs.existsSync(abs)) return abs;
    }
    return null;
  }

  return {
    name: 'zk2fa-artifacts',
    enforce: 'pre',
    configResolved(config) {
      outDir = config.build?.outDir ? path.resolve(config.root, config.build.outDir) : null;
    },
    configureServer(server) {
      for (const a of artifacts) {
        const abs = resolveExistingFile(server.config.root, a.files);
        server.middlewares.use(a.route, (_req, res) => {
          if (!abs) {
            res.statusCode = 404;
            res.end('Not found');
            return;
          }
          res.statusCode = 200;
          res.setHeader('Content-Type', a.type);
          res.setHeader('Cache-Control', 'no-store');
          fs.createReadStream(abs).pipe(res);
        });
      }
    },
    closeBundle() {
      if (!outDir) return;
      // Copy artifacts into dist on build so the frontend can fetch them at runtime.
      const base = path.join(outDir, 'zk2fa-artifacts');
      fs.mkdirSync(base, { recursive: true });
      for (const a of artifacts) {
        const src = resolveExistingFile(process.cwd(), a.files);
        const dst = path.join(outDir, a.route.replace(/^\//, ''));
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        if (src && fs.existsSync(src)) {
          fs.copyFileSync(src, dst);
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [tonconnectManifestPlugin(), artifactsPlugin(), react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (
            id.includes('/snarkjs/') ||
            id.includes('/ffjavascript/') ||
            id.includes('/web3-utils/') ||
            id.includes('/circomlib/')
          ) {
            return 'zk-vendor';
          }
          if (
            id.includes('/@ton/') ||
            id.includes('/ton-crypto/') ||
            id.includes('/tweetnacl/')
          ) {
            return 'ton-vendor';
          }
          if (id.includes('/@mui/') || id.includes('/@emotion/')) {
            return 'mui-vendor';
          }
          if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/')) {
            return 'react-vendor';
          }
        },
      },
    },
  },
  server: {
    // When using ngrok (or other tunnels), the Host header is the public tunnel domain.
    // Vite blocks unknown hosts by default; allow all hosts for development.
    allowedHosts: true,
  },
  define: {
    global: 'globalThis',
  },
});
