const http = require('http');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('wasm');

// ---------------------------------------------------------------------------
// Dev-only reverse proxy: forward /api/v1/* and /health from Metro to the local
// backend (Docker, port 3000). Any device that can reach Metro (LAN, Expo
// tunnel, emulator, web) can therefore reach the backend with zero .env setup.
// ---------------------------------------------------------------------------
const BACKEND_HOST = process.env.BACKEND_HOST || '127.0.0.1';
const BACKEND_PORT = Number(process.env.BACKEND_PORT || 3000);

const isBackendUrl = (url = '') =>
  url === '/api/v1' ||
  url.startsWith('/api/v1/') ||
  url.startsWith('/api/v1?') ||
  url === '/health' ||
  url.startsWith('/health?');

const sendUnavailable = (res) => {
  if (res.headersSent) {
    res.end();
    return;
  }
  res.writeHead(503, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(
    JSON.stringify({
      error: {
        code: 'BACKEND_UNAVAILABLE',
        message:
          'Không thể kết nối máy chủ backend (cổng 3000). Vui lòng chạy docker compose up -d hoặc chọn chế độ khách.',
      },
    })
  );
};

const previousEnhanceMiddleware = config.server && config.server.enhanceMiddleware;

config.server = {
  ...config.server,
  enhanceMiddleware: (metroMiddleware, metroServer) => {
    const baseMiddleware = previousEnhanceMiddleware
      ? previousEnhanceMiddleware(metroMiddleware, metroServer)
      : metroMiddleware;

    return (req, res, next) => {
      if (!isBackendUrl(req.url)) {
        return baseMiddleware(req, res, next);
      }

      const headers = { ...req.headers };
      delete headers.connection;
      headers.host = `${BACKEND_HOST}:${BACKEND_PORT}`;

      const proxyReq = http.request(
        {
          host: BACKEND_HOST,
          port: BACKEND_PORT,
          method: req.method,
          path: req.url,
          headers,
          timeout: 10000,
        },
        (proxyRes) => {
          res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
          proxyRes.pipe(res, { end: true });
        }
      );

      proxyReq.on('timeout', () => proxyReq.destroy(new Error('Backend proxy timeout')));
      proxyReq.on('error', () => sendUnavailable(res));

      req.pipe(proxyReq, { end: true });
      return undefined;
    };
  },
};

module.exports = config;
