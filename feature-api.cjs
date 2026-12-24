'use strict';
// Local deterministic feature API for Clarion. Listens on 127.0.0.1 only. No model and no external network.
const { createServer } = require('node:http');
const features = require('./features.js');

const SERVICES = {
  'excess-invoiced': features.excessInvoiced,
  'remaining-after-revision': features.remainingAfterRevision,
  'cheapest-within-deadline': features.cheapestWithinDeadline,
  'cheapest-qualified': features.cheapestQualified,
  'net-credit': features.netCredit,
  'excess-dispatch': features.excessDispatch,
  'net-delivered': features.netDelivered,
  'warranty-price': features.warrantyPrice,
  'duplicate-queued-payment': features.duplicateQueuedPayment
};

function send(response, status, body) {
  const payload = Buffer.from(JSON.stringify(body));
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': payload.length,
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  response.end(payload);
}
function fail(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}
function body(request) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    let rejected = false;
    request.on('data', chunk => {
      if (rejected) return;
      size += chunk.length;
      if (size > 65536) { rejected = true; reject(fail('Request body is larger than 64 KB.', 413)); return; }
      chunks.push(chunk);
    });
    request.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object');
        resolve(parsed);
      } catch { reject(fail('Send a JSON object as the request body.', 400)); }
    });
    request.on('error', reject);
  });
}

const LOOPBACK_ORIGIN = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/;

function createFeatureServer() {
  return createServer(async (request, response) => {
    try {
      const origin = request.headers.origin;
      if (typeof origin === 'string' && LOOPBACK_ORIGIN.test(origin)) {
        response.setHeader('Access-Control-Allow-Origin', origin);
        response.setHeader('Vary', 'Origin');
      }
      if (request.method === 'OPTIONS') {
        if (typeof origin === 'string' && !LOOPBACK_ORIGIN.test(origin)) throw fail('Origin not allowed.', 403);
        response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        response.writeHead(204);
        return response.end();
      }
      const pathname = new URL(request.url, 'http://127.0.0.1').pathname;
      const readOnly = pathname === '/health' || pathname === '/api/features';
      const postOnly = pathname === '/api/ask' || pathname.startsWith('/api/feature/');
      if ((readOnly && request.method !== 'GET') || (postOnly && request.method !== 'POST')) throw fail('Method not allowed.', 405);
      if (request.method === 'GET' && pathname === '/health') {
        return send(response, 200, { ok: true, service: 'clarion-feature-api', features: features.names });
      }
      if (request.method === 'GET' && pathname === '/api/features') {
        return send(response, 200, { features: features.names.map(name => ({ name, description: features.descriptions[name] })) });
      }
      if (request.method === 'POST' && pathname === '/api/ask') {
        const data = await body(request);
        const question = typeof data.question === 'string' ? data.question.trim() : '';
        if (!question) throw fail('Send {"question":"..."}.', 400);
        if (question.length > 600) throw fail('question is limited to 600 characters.', 400);
        const answer = features.solve(question);
        if (!answer) throw fail('This question does not match one of the nine deterministic features.', 422);
        return send(response, 200, answer);
      }
      const match = request.method === 'POST' && /^\/api\/feature\/([a-z-]+)$/.exec(pathname);
      if (match) {
        const name = match[1];
        if (!Object.hasOwn(SERVICES, name)) throw fail(`Unknown feature. Available: ${features.names.join(', ')}.`, 404);
        const data = await body(request);
        const input = data.input && typeof data.input === 'object' && !Array.isArray(data.input) ? data.input : data;
        let result;
        try { result = SERVICES[name](input); } catch (error) { throw fail(error.message || 'Invalid input.', error.status ?? 400); }
        return send(response, 200, result);
      }
      throw fail('Not found. Use GET /health, GET /api/features, POST /api/ask or POST /api/feature/<name>.', 404);
    } catch (error) {
      send(response, error.status ?? 500, { error: error.status ? error.message : 'The request could not be processed.' });
    }
  });
}

if (require.main === module) {
  const argPort = process.argv.find(arg => /^\d+$/.test(arg));
  const port = Number(argPort ?? process.env.FEATURE_API_PORT ?? 8787);
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535) throw new Error('Use a port between 1 and 65535.');
  createFeatureServer().listen(port, '127.0.0.1', () => {
    process.stdout.write(`Clarion feature API: http://127.0.0.1:${port}/\n`);
  });
}

module.exports = { createFeatureServer, SERVICES };
