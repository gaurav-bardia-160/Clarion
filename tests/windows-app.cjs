// Checks the built Windows executable itself: file details, bundled files, and start-up behaviour.
const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const { once } = require('node:events');
const { readdirSync, readFileSync } = require('node:fs');
const { request } = require('node:http');
const { connect, createServer } = require('node:net');
const { join, relative, resolve, sep } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

if (process.platform !== 'win32') throw new Error('This check runs the built Clarion app and needs Windows.');

const port = 47877;
const busyPort = 47878;
const executable = resolve(process.argv[2] ?? join(__dirname, '../Clarion-Automation-Offline.exe'));
const dist = join(__dirname, '../dist');

const start = selected => spawn(executable, ['--no-browser', '--workspace-port', String(selected)], { windowsHide: true, stdio: 'ignore' });
async function stop(app) {
  if (app.exitCode !== null || app.signalCode !== null) return;
  const exited = once(app, 'exit');
  app.kill();
  await exited;
}
async function exitCode(app) {
  try {
    const [code] = await once(app, 'exit', { signal: AbortSignal.timeout(15000) });
    return code;
  } finally { await stop(app); }
}
function get(path, { method = 'GET', host = `127.0.0.1:${port}` } = {}) {
  return new Promise((done, fail) => {
    const call = request({ host: '127.0.0.1', port, path, method, headers: { Host: host }, agent: false, timeout: 10000 }, response => {
      const parts = [];
      response.on('data', part => parts.push(part));
      response.on('error', fail);
      response.on('end', () => done({ status: response.statusCode, headers: response.headers, body: Buffer.concat(parts) }));
    });
    call.on('timeout', () => call.destroy(new Error(`${path} timed out.`)));
    call.on('error', fail);
    call.end();
  });
}
async function ready(app) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (app.exitCode !== null) throw new Error(`Clarion stopped with code ${app.exitCode}.`);
    try { if ((await get('/')).status === 200) return; } catch { /* Starting. */ }
    await delay(150);
  }
  throw new Error('Clarion did not start.');
}

(async () => {
  const details = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-Command',
    '(Get-Item -LiteralPath $env:CLARION_EXE).VersionInfo | Select-Object ProductName, FileVersion | ConvertTo-Json'],
  { env: { ...process.env, CLARION_EXE: executable }, encoding: 'utf8' }));
  assert.equal(details.ProductName, 'Clarion Operations');
  console.log(`Passed file details: ${details.ProductName} ${details.FileVersion}.`);

  const app = start(port);
  try {
    await ready(app);
    const files = readdirSync(dist, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile())
      .map(entry => join(entry.parentPath ?? entry.path, entry.name));
    assert(files.length > 0);
    for (const file of files) {
      const path = relative(dist, file).split(sep).map(encodeURIComponent).join('/');
      const response = await get(`/${path}`);
      assert.equal(response.status, 200, path);
      assert(response.body.equals(readFileSync(file)), `${path} differs from dist`);
    }
    console.log(`Passed bundled files: all ${files.length} match dist.`);

    const head = await get('/', { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(head.body.length, 0);
    assert.equal((await get('/missing.html')).status, 404);
    await assert.rejects(get('/', { host: 'example.com' }), { code: 'ECONNRESET' });
    console.log('Passed HEAD, missing page and foreign host handling.');

    // Browsers drop connections all the time. None of these may close the app or stop it from answering.
    for (let round = 0; round < 20; round += 1) {
      await Promise.all(Array.from({ length: 50 }, (_, index) => new Promise(done => {
        const socket = connect(port, '127.0.0.1');
        socket.on('error', () => {});
        socket.on('close', done);
        socket.on('connect', () => { if (index % 2) socket.write('GET / HTTP/1.1\r\n'); socket.resetAndDestroy(); });
      })));
    }
    await delay(500);
    assert.equal(app.exitCode, null, 'Dropped connections closed the app.');
    assert.equal((await get('/')).status, 200);
    console.log('Passed 1,000 dropped connections.');

    assert.equal(await exitCode(start(port)), 0);
    assert.equal((await get('/')).status, 200);
    console.log('Passed second copy closing while the first keeps running.');
  } finally { await stop(app); }

  const blocker = createServer().listen(busyPort, '127.0.0.1');
  await once(blocker, 'listening');
  try {
    assert.equal(await exitCode(start(busyPort)), 1);
    console.log('Passed clean exit when the port is already in use.');
  } finally { blocker.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
