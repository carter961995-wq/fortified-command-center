'use strict';
// Local browser host for the Next.js standalone build. No installer, hosted data,
// administrator access or system configuration changes are required.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const http = require('node:http');
const { createRequire } = require('node:module');
const { randomBytes, createHash } = require('node:crypto');
const { spawn } = require('node:child_process');
const { once } = require('node:events');

const host = '127.0.0.1';
const app = path.join(__dirname, 'app');
const local = process.env.LOCALAPPDATA || process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
const home = path.resolve(local, 'Fortified Command Center Browser');
const data = path.join(home, 'data');
const manual = process.argv.includes('--no-open') || process.platform !== 'win32';
const key = createHash('sha256').update(home.toLowerCase()).digest('hex').slice(0, 24);
const pipeName = '\\\\.\\pipe\\fortified-browser-' + key;
const token = () => randomBytes(32).toString('hex');
const session = token();
let origin, port, next, launchPath, launchExpiry, stopping = false;
const server = http.createServer(handle);
const singleton = net.createServer(socket => {
  // Never return credentials through IPC. Reopen in the first user's browser.
  socket.on('error', () => {});
  socket.setTimeout(3000, () => socket.destroy());
  socket.once('data', msg => {
    socket.end();
    if (msg.toString() === 'open' && origin && next && !stopping && !manual) launch();
  });
});

async function takeLock() {
  if (process.platform !== 'win32') {
    fs.mkdirSync(home, {recursive:true,mode:0o700});
    const lock = path.join(home,'browser.pid');
    for (let attempt=0; attempt<2; attempt++) {
      try {
        fs.writeFileSync(lock, String(process.pid), {flag:'wx',mode:0o600});
        process.on('exit', () => {
          try { if (fs.readFileSync(lock,'utf8') === String(process.pid)) fs.unlinkSync(lock); } catch {}
        });
        return true;
      } catch (err) {
        if (err.code !== 'EEXIST') throw err;
        const pid = Number(fs.readFileSync(lock,'utf8'));
        if (Number.isInteger(pid) && pid > 0) {
          try { process.kill(pid,0); } catch (e) {
            if (e.code === 'ESRCH' && !attempt) { fs.unlinkSync(lock); continue; }
          }
        }
        console.log('Fortified is already running. Use the original window to stop or reopen it.');
        return false;
      }
    }
  }
  try {
    singleton.listen(pipeName);
    await once(singleton, 'listening');
    return true;
  } catch (err) {
    if (err.code !== 'EADDRINUSE') throw err;
    const client = net.createConnection(pipeName);
    client.setTimeout(3000, () => client.destroy());
    client.on('error', () => {});
    client.once('connect', () => client.end(manual ? 'status' : 'open'));
    console.log('Fortified is already running. Use the original window to stop or reopen it.');
    return false;
  }
}

function prepare() {
  if (!fs.existsSync(path.join(app, 'server.js'))) throw Error('Extract the complete download including the app folder.');
  const keep = new Set(('APPDATA LOCALAPPDATA USERPROFILE SYSTEMDRIVE SYSTEMROOT WINDIR TEMP TMP ' +
      'HOMEDRIVE HOMEPATH PATH PATHEXT COMSPEC PROGRAMDATA PROGRAMFILES PROGRAMFILES(X86) ' +
      'LANG LC_ALL TZ HOME TMPDIR XDG_DATA_HOME').split(' '));
  for (const name of Object.keys(process.env)) if (!keep.has(name.toUpperCase())) delete process.env[name];
  if (fs.readdirSync(app).some(name => /^\.env(?:$|\.)/i.test(name))) {
    throw Error('Unexpected environment file in the application folder. Use a fresh extraction.');
  }
  fs.mkdirSync(data, {recursive:true, mode:0o700});
  const seeds = ['black-book.json', 'local-records.json'];
  const pending = [];
  for (const file of seeds) {
    const target = path.join(data, file);
    const source = path.join(__dirname, 'Private', file);
    const exists = fs.existsSync(target);
    if (!exists && !fs.existsSync(source)) continue; // A clean public distribution has no private seeds.
    let raw, value;
    try {
      raw = fs.readFileSync(exists ? target : source);
      value = JSON.parse(raw.toString('utf8').replace(/^\uFEFF/, ''));
      if (!value || typeof value !== 'object') throw Error();
    } catch {
      throw Error('Could not read ' + (exists ? target : source) + '. No data was replaced.');
    }
    if (!exists) pending.push({file,target,raw});
  }
  for (const {file, target, raw} of pending) {
    const tmp = target + '.' + token() + '.tmp';
    try {
      fs.writeFileSync(tmp, raw, {mode:0o600,flag:'wx',flush:true});
      // Link into place atomically only when the target does not exist.
      try { fs.linkSync(tmp, target); }
      catch (err) {
        if (err.code === 'EEXIST') continue;
        if (!['EPERM','ENOSYS','ENOTSUP','EXDEV','EOPNOTSUPP'].includes(err.code)) throw err;
        fs.copyFileSync(tmp, target, fs.constants.COPYFILE_EXCL);
      }
      console.log('Initialized ' + file);
    } finally { fs.rmSync(tmp, {force:true}); }
  }
  Object.assign(process.env, {
    NODE_ENV:'production', NEXT_PUBLIC_DEMO_MODE:'false', NEXT_TELEMETRY_DISABLED:'1',
    NEXT_MANUAL_SIG_HANDLE:'1', FORTIFIED_USER_DATA_DIR:data, FORTIFIED_INTEGRATION_DIR:data,
    FORTIFIED_DISPATCH_MONITOR:'off', HOST:host, HOSTNAME:host
  });
}

function handle(req, res) {
  const h = req.headers;
  const deny = () => { res.writeHead(403, {'Cache-Control':'no-store'}); res.end('Open Start Fortified to connect to this local session.'); };
  if (!origin || !next) { res.writeHead(503); res.end('Starting'); return; }
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  if (req.socket.remoteAddress !== host || h.host !== host + ':' + port ||
      !req.url.startsWith('/') || /^\/[\/\\]/.test(req.url) ||
      (h.origin !== undefined && h.origin !== origin) ||
      (h['sec-fetch-site'] && !['same-origin', 'none'].includes(h['sec-fetch-site'])) ||
      (!['GET','HEAD'].includes(req.method) && h.origin !== origin)) return deny();
  if (req.method === 'GET' && req.url === launchPath && Date.now() < launchExpiry) {
    launchPath = undefined;
    res.writeHead(303, {Location:'/black-book', 'Cache-Control':'no-store',
      'Set-Cookie':'fcc_' + port + '=' + session + '; Path=/; HttpOnly; SameSite=Strict'});
    res.end();
    return;
  }
  if (!(req.method === 'GET' && req.url === '/api/health') &&
      !(h.cookie || '').split(/;\s*/).includes('fcc_' + port + '=' + session)) return deny();
  for (const name of Object.keys(h)) {
    if (name === 'forwarded' || name.startsWith('x-forwarded-') || name.startsWith('x-middleware-')) delete h[name];
  }
  // The app itself never needs the launch credential.
  if (h.cookie) h.cookie = h.cookie.split(/;\s*/).filter(pair => !pair.startsWith('fcc_')).join('; ');
  Promise.resolve(next.requestHandler(req, res)).catch(() => {
    if (!res.headersSent) res.writeHead(500);
    res.end('Local request failed.');
  });
}

function launch() {
  launchPath = '/open/' + token();
  launchExpiry = Date.now() + 5 * 60_000;
  const address = origin + launchPath;
  const print = () => console.log('Open this one-use link on this computer within five minutes:\n' + address);
  if (manual) return print();
  const cmd = path.join(process.env.SystemRoot || process.env.SYSTEMROOT || 'C:\\Windows','System32','cmd.exe');
  // The URL contains only the fixed loopback host, local port, and hex characters.
  const child = spawn(cmd, ['/d','/s','/c','start "" ' + address],
    {windowsVerbatimArguments:true, windowsHide:true, stdio:'ignore'});
  child.once('error', print);
  child.once('exit', code => { if (code) print(); });
}

async function stop() {
  if (stopping) return;
  stopping = true;
  const timeout = setTimeout(() => process.exit(0), 8000);
  timeout.unref();
  await new Promise(resolve => server.close(resolve));
  try { await next?.server?.close?.(); } finally { if (singleton.listening) singleton.close(); process.exit(0); }
}

async function main() {
  if (!(await takeLock())) return;
  for (const signal of ['SIGINT','SIGTERM','SIGHUP']) process.on(signal, stop);
  console.log('Starting Fortified Command Center...');
  prepare();
  process.chdir(app);
  // Bind before initializing Next. Never trust or reuse an unrelated listener.
  try {
    server.listen(43111, host);
    await once(server, 'listening');
  } catch (err) {
    if (!['EADDRINUSE','EACCES'].includes(err.code)) throw err;
    server.listen(0, host);
    await once(server, 'listening');
  }
  port = server.address().port;
  origin = 'http://' + host + ':' + port;
  process.env.PORT = String(port);
  process.env.__NEXT_PRIVATE_ORIGIN = origin;
  const manifest = JSON.parse(fs.readFileSync(path.join(app,'.next','required-server-files.json'),'utf8'));
  if (!manifest.config) throw Error('The standalone server configuration is missing.');
  process.env.__NEXT_PRIVATE_STANDALONE_CONFIG = JSON.stringify(manifest.config);
  const fromApp = createRequire(path.join(app,'server.js'));
  fromApp('next');
  const { getRequestHandlers } = fromApp('next/dist/server/lib/start-server');
  next = await getRequestHandlers({dir:app,port,hostname:host,server,isDev:false,quiet:true});
  const health = await new Promise((resolve, reject) => {
    const request = http.get({host,port,path:'/api/health',agent:false}, response => {
      let body = '';
      response.setEncoding('utf8');
      response.on('error', reject);
      response.on('data', chunk => { body += chunk; });
      response.on('end', () => {
        try { resolve(response.statusCode === 200 && JSON.parse(body)); }
        catch { reject(Error('Unexpected local health response.')); }
      });
    });
    request.on('error',reject);
    request.setTimeout(60000,() => request.destroy(Error('Local startup timed out.')));
  });
  if (!health.ok || health.service !== 'fortified-command-center') throw Error('Local health check failed.');
  console.log('Fortified is ready. Keep this window open. Press Ctrl+C to stop.');
  console.log('Saved data: ' + data);
  if (process.stdin.isTTY) {
    console.log('Press Enter to open the Black Book again.');
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', chunk => { if (chunk.includes('\n')) launch(); });
  }
  launch();
}

main().catch(err => {
  console.error('Could not start Fortified:', err.message || err.code || 'Startup failed');
  process.exit(1);
});
