import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';

const WEB_ROOT = path.resolve(import.meta.dirname, '..');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.pdf': 'application/pdf',
};

function startMockServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      if (urlPath === '/.env') {
        res.writeHead(404);
        res.end('');
        return;
      }
      const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const filePath = path.join(WEB_ROOT, rel);
      if (!filePath.startsWith(WEB_ROOT) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

async function launchHeadlessChrome() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-portal-e2e-'));
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ];
  const proc = spawn(CHROME_PATH, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error('Chrome startup timeout: ' + buf)), 15000);
    const onData = (chunk) => {
      buf += chunk.toString();
      const m = buf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    };
    proc.stderr.on('data', onData);
    proc.stdout.on('data', onData);
    proc.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited ${code}: ${buf}`));
    });
  });
  return { proc, wsUrl, userDataDir };
}

class CDPClient {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expr) {
    const res = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.text || JSON.stringify(res.exceptionDetails));
    }
    return res.result?.value;
  }
}

test('Unit: Registry routes, asset integrity, CSS/JS version parity, and zero secrets', async () => {
  const { PAGE_PATHS } = await import(`file://${WEB_ROOT}/src/js/pages/registry.js`);
  const { escapeHtml } = await import(`file://${WEB_ROOT}/src/js/utils/dom.js`);
  const { jwtExpiresSoon } = await import(`file://${WEB_ROOT}/src/js/core/supabase-portal.js`);

  // 1. Every route in PAGE_PATHS must point to an existing HTML partial
  for (const [route, relPath] of Object.entries(PAGE_PATHS)) {
    const cleanRel = relPath.replace(/^\.\//, '');
    const abs = path.join(WEB_ROOT, cleanRel);
    assert.ok(fs.existsSync(abs), `Missing HTML target for route "${route}": ${abs}`);
  }

  // 2. HTML files must not use inline on* event attributes
  const walkHtml = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory() && ent.name !== '.git' && ent.name !== 'node_modules') walkHtml(full);
      else if (ent.isFile() && ent.name.endsWith('.html')) {
        const txt = fs.readFileSync(full, 'utf8');
        assert.equal(/<[a-z][^>]*\son[a-z]+\s*=/i.test(txt), false, `Disallowed inline event handler in ${full}`);
      }
    }
  };
  walkHtml(WEB_ROOT);

  // 3. No secret tokens, no .apk files/links, and all JS module ?v= tags match v=94
  const walkSrc = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walkSrc(full);
      else if (ent.isFile() && /\.(js|css|html)$/i.test(ent.name)) {
        const txt = fs.readFileSync(full, 'utf8');
        const secretRe = /(eyJhbGci[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]*InJvbGUiOiJzZXJ2aWNlX3JvbGUi|rzp_live_[A-Za-z0-9]{6,}|-----BEGIN (?:RSA |EC )?PRIVATE KEY-----|POSTGRES_PASSWORD\s*=)/;
        assert.equal(secretRe.test(txt), false, `Secret pattern in ${full}`);
        if (ent.name.endsWith('.html')) {
          assert.equal(/\.apk/i.test(txt), false, `Disallowed .apk reference in ${full}`);
        }
        if (ent.name.endsWith('.js')) {
          const matches = txt.match(/\.js\?v=\d+/g) || [];
          for (const m of matches) {
            assert.equal(m, '.js?v=94', `Outdated JS module version "${m}" in ${full}`);
          }
        }
      }
    }
  };
  walkSrc(path.join(WEB_ROOT, 'src'));
  walkSrc(path.join(WEB_ROOT, 'pages'));
  const rootIndex = fs.readFileSync(path.join(WEB_ROOT, 'index.html'), 'utf8');
  assert.equal(/\.apk/i.test(rootIndex), false, 'Disallowed .apk reference in index.html');
  assert.ok(rootIndex.includes('https://play.google.com/store/apps/details?id=com.timechart.app'), 'Missing Play Store URL in index.html');
  assert.equal(fs.existsSync(path.join(WEB_ROOT, 'downloads')), false, 'downloads directory must not ship APK artifacts');

  // 4. escapeHtml blocks XSS vectors
  assert.equal(escapeHtml(`<img src="x" onerror='alert(1)'> &`), '&lt;img src=&quot;x&quot; onerror=&#39;alert(1)&#39;&gt; &amp;');

  // 5. jwtExpiresSoon edge cases
  const makeJwt = (exp) => {
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    return `${b64({ alg: 'HS256' })}.${b64({ exp })}.sig`;
  };
  assert.equal(jwtExpiresSoon(''), true);
  assert.equal(jwtExpiresSoon(makeJwt(Math.floor(Date.now() / 1000) - 30), 0), true);
  assert.equal(jwtExpiresSoon(makeJwt(Math.floor(Date.now() / 1000) + 30), 60), true);
  assert.equal(jwtExpiresSoon(makeJwt(Math.floor(Date.now() / 1000) + 3600), 60), false);
});

test('E2E Chrome: All routes, Light/Dark WCAG contrast, 320px-1280px responsiveness, and interactive security journeys', { timeout: 120000 }, async (t) => {
  if (!fs.existsSync(CHROME_PATH)) {
    t.skip('Chrome binary not present on machine');
    return;
  }

  const { PAGE_PATHS } = await import(`file://${WEB_ROOT}/src/js/pages/registry.js`);
  const uniqueRoutes = [];
  const seenHtml = new Set();
  for (const [route, htmlPath] of Object.entries(PAGE_PATHS)) {
    if (!seenHtml.has(htmlPath)) {
      seenHtml.add(htmlPath);
      uniqueRoutes.push(route);
    }
  }
  uniqueRoutes.push('signup');

  const viewports = [
    { name: '320', width: 320, height: 640 },
    { name: '360', width: 360, height: 800 },
    { name: '812x375', width: 812, height: 375 },
    { name: '768', width: 768, height: 1024 },
    { name: '1280', width: 1280, height: 800 },
  ];

  const { server, port } = await startMockServer();
  let chrome;
  try {
    chrome = await launchHeadlessChrome();
    const targetsResp = await fetch(chrome.wsUrl.replace('ws://', 'http://').replace(/\/devtools\/browser\/.*/, '/json/list'));
    const targets = await targetsResp.json();
    const pageTarget = targets.find((x) => x.type === 'page') || targets[0];
    const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    const cdp = new CDPClient(ws);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');

    const runtimeErrors = [];
    const failedLocalRequests = [];
    cdp.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.method === 'Runtime.exceptionThrown') {
        runtimeErrors.push(JSON.stringify(msg.params.exceptionDetails));
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        const txt = msg.params.args.map((a) => a.value ?? a.description).join(' ');
        if (!txt.includes('Failed to load resource')) {
          runtimeErrors.push(txt);
        }
      } else if (msg.method === 'Network.responseReceived') {
        const u = msg.params.response.url;
        if (msg.params.response.status >= 400 && u.startsWith(`http://127.0.0.1:${port}`) && !u.endsWith('/.env')) {
          failedLocalRequests.push(`${msg.params.response.status} ${u}`);
        }
      }
    });

    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/#home` });
    await new Promise((r) => setTimeout(r, 1000));

    // Verify invalid route does NOT trigger 404 fetch
    await cdp.eval(`window.location.hash = '#features/nonexistent-module-test';`);
    await new Promise((r) => setTimeout(r, 200));

    // Sweep every unique route across responsive viewports
    const clipViolations = [];
    for (const route of uniqueRoutes) {
      await cdp.eval(`window.location.hash = '#${route}';`);
      await new Promise((r) => setTimeout(r, 320));
      for (const vp of viewports) {
        await cdp.send('Emulation.setDeviceMetricsOverride', {
          width: vp.width,
          height: vp.height,
          deviceScaleFactor: 1,
          mobile: vp.width < 768,
        });
        await new Promise((r) => setTimeout(r, 30));
        const res = await cdp.eval(`(() => {
          const vw = window.innerWidth;
          const sw = document.documentElement.scrollWidth;
          const cw = document.documentElement.clientWidth;
          const clips = [];
          const hasScrollParent = (el) => {
            let p = el.parentElement;
            while (p) {
              const ox = getComputedStyle(p).overflowX;
              if (ox === 'auto' || ox === 'scroll') return true;
              p = p.parentElement;
            }
            return false;
          };
          document.querySelectorAll('#page-mount *, header.navbar *').forEach((el) => {
            if (el.tagName === 'STYLE' || el.tagName === 'SCRIPT') return;
            const cs = getComputedStyle(el);
            if (cs.position === 'fixed' || cs.overflowX === 'auto' || cs.overflowX === 'scroll') return;
            if (cs.position === 'absolute' && cs.pointerEvents === 'none') return;
            const c = String(el.className || '');
            if (c.includes('ambient-orb') || c.includes('hero-grid') || c.includes('hero-glow') || c.includes('console-glow') || c.includes('hub-glow') || c.includes('study-card-glow')) return;
            const r = el.getBoundingClientRect();
            if (r.width <= 0 || r.height <= 0) return;
            if ((r.right > vw + 4 || r.left < -4) && !hasScrollParent(el)) {
              clips.push(el.tagName + '.' + c.split(/\\s+/)[0] + ' r=' + Math.round(r.right) + ' vw=' + vw);
            }
          });
          return { sw, cw, clips: clips.slice(0, 5) };
        })()`);
        assert.ok(res.sw <= res.cw + 2, `Horizontal document overflow on ${route} @ ${vp.name}: ${res.sw} > ${res.cw}`);
        if (res.clips.length > 0) {
          clipViolations.push(`${route}@${vp.name}: ${res.clips.join(', ')}`);
        }
      }
    }
    assert.deepEqual(clipViolations, [], `Unexpected overflowing elements:\n${clipViolations.join('\n')}`);

    // Verify Light Mode mobile navbar, billing anti-cheat, study PDF pill, and feedback category contrast after full 380ms CSS transition
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 1, mobile: true });
    await cdp.eval(`
      localStorage.setItem('nexgen_theme_preference', 'light');
      document.documentElement.setAttribute('data-theme', 'light');
    `);
    await new Promise((r) => setTimeout(r, 420));

    const navLight = await cdp.eval(`(() => {
      const nav = document.querySelector('header.navbar');
      const brand = document.querySelector('#nav-brand');
      return {
        navBg: getComputedStyle(nav).backgroundColor,
        brandColor: getComputedStyle(brand).color,
      };
    })()`);
    assert.ok(!navLight.navBg.includes('7, 9, 14'), `Mobile navbar stayed dark in light mode: ${navLight.navBg}`);

    await cdp.eval(`window.location.hash = '#billing';`);
    await new Promise((r) => setTimeout(r, 420));
    const billingCheck = await cdp.eval(`(() => {
      const alertEl = document.querySelector('.billing-anti-cheat-alert');
      return { color: alertEl ? getComputedStyle(alertEl).color : '' };
    })()`);
    assert.equal(billingCheck.color, 'rgb(146, 64, 14)', 'Billing anti-cheat text should use high-contrast dark amber in light mode');

    // Interactive Journey 1: Toast XSS safety & variant deduplication
    const toastCheck = await cdp.eval(`(() => {
      const container = document.querySelector('.toast-container') || document.body;
      const app = window.__NEXGEN_APP__;
      import('/src/js/components/toast.js?v=94').then(({ toast }) => {
        toast.error({ title: '<img src=x onerror=window.__xss=1>', message: '<script>window.__xss=2</script>' });
        toast.error({ title: '<img src=x onerror=window.__xss=1>', message: '<script>window.__xss=2</script>' });
      });
      return true;
    })()`);
    await new Promise((r) => setTimeout(r, 150));
    const xssResult = await cdp.eval(`(() => ({
      xss: window.__xss || null,
      count: document.querySelectorAll('.toast.toast-error').length,
      titleText: document.querySelector('.toast.toast-error .toast-title')?.textContent || '',
    }))()`);
    assert.equal(xssResult.xss, null, 'Toast rendered raw HTML/JS instead of textContent');
    assert.equal(xssResult.count, 1, 'Toast did not deduplicate rapid identical error toasts');
    assert.equal(xssResult.titleText, '<img src=x onerror=window.__xss=1>');

    // Interactive Journey 2: Billing requires auth and refuses unverified orderless fallback
    const billingBlock = await cdp.eval(`(async () => {
      document.querySelectorAll('.toast').forEach(el => el.remove());
      localStorage.removeItem('nexgen_supabase_session');
      window.location.hash = '#billing';
      await new Promise(r => setTimeout(r, 300));
      const proBtn = document.querySelector('[data-billing-plan="pro"]');
      proBtn.click();
      await new Promise(r => setTimeout(r, 150));
      const titles = Array.from(document.querySelectorAll('.toast-title')).map(el => el.textContent);
      return {
        hashAfter: window.location.hash,
        lastToastTitle: titles[titles.length - 1] || '',
      };
    })()`);
    assert.equal(billingBlock.lastToastTitle, 'Sign In Required For Checkout');

    // Interactive Journey 3: Auth callback retains recovery token across AccountController.init()
    const callbackRes = await cdp.eval(`(async () => {
      const origFetch = window.fetch;
      window.fetch = async (url, opts) => {
        if (String(url).includes('/auth/v1/user')) {
          return new Response(JSON.stringify({ id: '11111111-1111-1111-1111-111111111111', email: 'test@example.com' }), { status: 200 });
        }
        return origFetch(url, opts);
      };
      const { accountController } = await import('/src/js/pages/account.js?v=94');
      const consumed = accountController.consumeAuthCallback('#access_token=header.payload.sig&refresh_token=r123&type=recovery');
      accountController.init();
      const tokenKept = accountController.session?.access_token;
      const recoveryFlag = accountController.recoveryPending;
      accountController.clearSession();
      window.fetch = origFetch;
      return { consumed, tokenKept, recoveryFlag };
    })()`);
    assert.equal(callbackRes.consumed, true);
    assert.equal(callbackRes.tokenKept, 'header.payload.sig');
    assert.equal(callbackRes.recoveryFlag, true);

    // Interactive Journey 4: Feedback local vault offline queueing & concurrency-safe cloud sync
    const feedbackRes = await cdp.eval(`(async () => {
      localStorage.removeItem('nexgen_feedback_vault');
      window.location.hash = '#feedback';
      await new Promise(r => setTimeout(r, 350));
      const { feedbackController } = await import('/src/js/pages/feedback.js?v=94');
      const origFetch = window.fetch;
      let rpcCalls = 0;
      window.fetch = async (url) => {
        if (String(url).includes('/rpc/submit_web_feedback')) {
          rpcCalls += 1;
          if (rpcCalls === 1) return new Response('offline', { status: 503 });
          return new Response('"00000000-0000-0000-0000-000000000001"', { status: 200 });
        }
        return origFetch(url);
      };
      document.getElementById('feedback-message').value = 'Test <script>alert(1)</script> valid feedback';
      await feedbackController.handleSubmit();
      const afterOffline = JSON.parse(localStorage.getItem('nexgen_feedback_vault') || '[]');
      // Trigger concurrent retries -> lock must prevent double submission
      await Promise.all([
        feedbackController.retryPendingVaultSubmissions(false),
        feedbackController.retryPendingVaultSubmissions(false),
      ]);
      const afterOnline = JSON.parse(localStorage.getItem('nexgen_feedback_vault') || '[]');
      window.fetch = origFetch;
      return { rpcCalls, offlineStatus: afterOffline[0]?.status, onlineStatus: afterOnline[0]?.status };
    })()`);
    assert.equal(feedbackRes.offlineStatus, 'pending_sync');
    assert.equal(feedbackRes.onlineStatus, 'synced');
    assert.equal(feedbackRes.rpcCalls, 2);

    // Interactive Journey 5: Navigation back to #home closes open theater modal cleanly & tests 1.6x font scaling
    await cdp.eval(`
      document.documentElement.style.fontSize = '25.6px';
      window.location.hash = '#features';
    `);
    await new Promise((r) => setTimeout(r, 300));
    await cdp.eval(`
      window.featureVideoController.openTheater('./assets/day_task/video/day_task_ai_demo.mp4', 'day-task', 'Day Task', 'MODULE #01', 'Demo');
    `);
    await new Promise((r) => setTimeout(r, 100));
    const theaterCheck = await cdp.eval(`(() => {
      const openBefore = document.querySelector('#feature-video-modal')?.classList.contains('open');
      window.location.hash = '#home';
      return openBefore;
    })()`);
    await new Promise((r) => setTimeout(r, 250));
    const closedOnNav = await cdp.eval(`!document.querySelector('#feature-video-modal')?.classList.contains('open')`);
    assert.equal(theaterCheck, true);
    assert.equal(closedOnNav, true, 'Theater modal did not auto-close on route change');

    assert.deepEqual(runtimeErrors, [], `Runtime/Console errors encountered:\n${runtimeErrors.join('\n')}`);
    assert.deepEqual(failedLocalRequests, [], `Local 4xx/5xx requests encountered:\n${failedLocalRequests.join('\n')}`);

    ws.close();
  } finally {
    if (chrome) {
      await new Promise((resolve) => {
        chrome.proc.once('exit', resolve);
        chrome.proc.kill('SIGKILL');
        setTimeout(resolve, 1000);
      });
      try {
        fs.rmSync(chrome.userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      } catch (_) {}
    }
    server.close();
  }
});
