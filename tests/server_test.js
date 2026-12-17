const http = require('http');
const path = require('path');
const { spawn } = require('child_process');

const PORT = Number(process.env.TEST_PORT) || 3123;
const TOKEN = 'TEST_TOKEN_123';

let passed = 0;
let failed = 0;

function assert(cond, label) {
  if (cond) {
    passed++;
    console.log(`  ok   ${label}`);
  } else {
    failed++;
    console.error(`  FAIL ${label}`);
  }
}

function request({ method = 'GET', path: urlPath, headers = {}, body }) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : (typeof body === 'string' ? body : JSON.stringify(body));
    const reqHeaders = { ...headers };
    if (data !== null && !reqHeaders['Content-Type']) reqHeaders['Content-Type'] = 'application/json';
    if (data !== null) reqHeaders['Content-Length'] = Buffer.byteLength(data);

    const req = http.request({ host: '127.0.0.1', port: PORT, path: urlPath, method, headers: reqHeaders }, (res) => {
      let raw = '';
      res.on('data', c => { raw += c; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(raw); } catch (e) { /* not json */ }
        resolve({ status: res.statusCode, headers: res.headers, raw, json });
      });
    });
    req.on('error', reject);
    if (data !== null) req.write(data);
    req.end();
  });
}

function waitForServer(timeoutMs) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get({ host: '127.0.0.1', port: PORT, path: '/status' }, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - started > timeoutMs) {
          reject(new Error('Server did not start in time'));
          return;
        }
        setTimeout(attempt, 100);
      });
    };
    attempt();
  });
}

async function run() {
  const serverPath = path.join(__dirname, '..', 'gsi', 'server.js');
  const child = spawn(process.execPath, [serverPath], {
    env: { ...process.env, GSI_PORT: String(PORT), GSI_AUTH_TOKEN: TOKEN },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let serverOutput = '';
  child.stdout.on('data', c => { serverOutput += c.toString(); });
  child.stderr.on('data', c => { serverOutput += c.toString(); });

  try {
    await waitForServer(5000);

    console.log('1. GET /status');
    let res = await request({ path: '/status' });
    assert(res.status === 200 && res.json && res.json.connected === false, 'status 200 and disconnected initially');

    console.log('2. POST / auth');
    res = await request({ method: 'POST', path: '/', body: { map: { name: 'de_inferno' } } });
    assert(res.status === 403, 'missing token rejected (403)');
    res = await request({ method: 'POST', path: '/', body: { map: { name: 'de_inferno' }, auth: { token: 'WRONG' } } });
    assert(res.status === 403, 'wrong token rejected (403)');
    res = await request({ method: 'POST', path: '/', body: { map: { name: 'de_inferno' }, auth: { token: TOKEN } } });
    assert(res.status === 200 && res.json && res.json.success === true, 'valid token accepted (200)');

    console.log('3. GSI state accumulation');
    res = await request({
      method: 'POST', path: '/',
      body: {
        map: { name: 'de_inferno', mode: 'competitive', phase: 'live', team_ct: { score: 3 }, team_t: { score: 2 } },
        round: { phase: 'freezetime' },
        allplayers: {
          '76561198000000001': { name: 'TestPlayer', team: 'CT', state: { health: 100, armor: 100, helmet: true, money: 3500 }, match_stats: { kills: 5, deaths: 1, assists: 2 } }
        },
        auth: { token: TOKEN }
      }
    });
    assert(res.status === 200, 'match packet accepted');
    res = await request({ path: '/status' });
    assert(res.json && res.json.connected === true, 'connected after packet');
    assert(res.json && res.json.map && res.json.map.name === 'de_inferno', 'map saved');
    assert(res.json && Array.isArray(res.json.players) && res.json.players.length === 1 && res.json.players[0].name === 'TestPlayer', 'player cached');

    console.log('4. CORS / Origin guard');
    res = await request({ path: '/status', headers: { Origin: 'https://evil.example' } });
    assert(res.status === 403, 'foreign Origin rejected (403)');
    res = await request({ path: '/status', headers: { Origin: 'chrome-extension://abcdef' } });
    assert(res.status === 200 && res.headers['access-control-allow-origin'] === 'chrome-extension://abcdef', 'extension Origin allowed with matching ACAO');
    res = await request({ method: 'OPTIONS', path: '/', headers: { Origin: 'chrome-extension://abcdef' } });
    assert(res.status === 204, 'preflight allowed for extension origin');
    res = await request({ path: '/status', headers: { Origin: 'http://127.0.0.1:8081' } });
    assert(res.status === 200, 'loopback mock origin allowed');

    console.log('5. /player-info validation');
    res = await request({ path: '/player-info?steamid=bad' });
    assert(res.status === 400 && res.json && res.json.ok === false, 'invalid steamid rejected (400)');

    console.log('6. Request limits');
    res = await request({ method: 'POST', path: '/', body: '{not-json' });
    assert(res.status === 400, 'invalid JSON rejected (400)');
    const huge = 'x'.repeat(2 * 1024 * 1024 + 64);
    res = await request({ method: 'POST', path: '/', body: huge });
    assert(res.status === 413, 'oversized body rejected (413)');
  } catch (err) {
    failed++;
    console.error('Test run error:', err);
  } finally {
    child.kill();
  }

  if (failed > 0) {
    console.error(`\nTests failed: ${failed}, passed: ${passed}`);
    if (serverOutput) console.error('Server output:\n' + serverOutput);
    process.exit(1);
  }
  console.log(`\nAll tests passed (${passed})`);
}

run();
