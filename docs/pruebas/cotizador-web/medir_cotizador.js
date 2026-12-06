// Mide las fases del cotizador web en un "celular" (CPU 4x más lenta, red 4G).
// Uso: firebase emulators:exec --config firebase_cotizador.json --project romsa-industrial "node medir_cotizador.js <raíz> [segundos llenando]"
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const path = require('path');
const RAIZ = process.argv[2], LLENADO = parseFloat(process.argv[3] || '8');
const SDK = path.join(__dirname, 'node_modules/firebase');
const LIBS = { 'html2canvas.min.js': 'node_modules/html2canvas/dist/html2canvas.min.js', 'jspdf.umd.min.js': 'node_modules/jspdf/dist/jspdf.umd.min.js' };
(async () => {
  const srv = require('child_process').spawn('python3', ['-m', 'http.server', '8765', '--bind', '127.0.0.1'], { cwd: RAIZ, stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 1000));
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ctx.route('**/*', r => { const u = r.request().url(); const m = u.match(/gstatic\.com\/firebasejs\/[\d.]+\/(firebase-[\w-]+\.js)/);
    if (m) return r.fulfill({ path: path.join(SDK, m[1]), contentType: 'application/javascript' });
    const lib = Object.keys(LIBS).find(k => u.includes('cdnjs.cloudflare.com') && u.endsWith(k));
    if (lib) return r.fulfill({ path: path.join(__dirname, LIBS[lib]), contentType: 'application/javascript' });
    if (/^(data|blob):/.test(u) || /^http:\/\/127\.0\.0\.1:(9099|8085|9199|8765|5001)\//.test(u)) return r.continue(); return r.abort(); });
  await ctx.addInitScript(() => {
    let real; Object.defineProperty(window, 'firebase', { configurable: true, get(){ return real; }, set(v){ real = v; const init = v.initializeApp.bind(v);
      v.initializeApp = (...a) => { const app = init(...a);
        try{ if(v.auth) app.auth().useEmulator('http://127.0.0.1:9099', { disableWarnings: true }); }catch(e){}
        try{ if(v.firestore) app.firestore().useEmulator('127.0.0.1', 8085); }catch(e){}
        try{ if(v.storage) app.storage().useEmulator('127.0.0.1', 9199); }catch(e){}
        try{ if(v.functions) app.functions('us-central1').useEmulator('127.0.0.1', 5001); }catch(e){}
        return app; }; } });
    // Marcas de tiempo de lo que ve el cliente
    window.__t = [];
    document.addEventListener('DOMContentLoaded', () => {
      const e = document.getElementById('espera-txt');
      if (e) new MutationObserver(() => { const t = JSON.parse(sessionStorage.__t || '[]'); t.push([e.textContent, Date.now()]); sessionStorage.__t = JSON.stringify(t); }).observe(e, { childList: true, characterData: true, subtree: true });
      if (location.pathname === '/c/') { const marcar = () => { const t = JSON.parse(sessionStorage.__t || '[]'); t.push(['/c/ ' + (document.querySelector('#ok:not(.oculto)') ? 'tarjeta' : '') + (document.querySelector('#hojas-img img') ? ' + hojas' : ''), Date.now()]); sessionStorage.__t = JSON.stringify(t); };
        new MutationObserver(marcar).observe(document.body, { attributes: true, subtree: true, attributeFilter: ['class'] }); }
    });
  });
  const p = await ctx.newPage();
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 70, downloadThroughput: 10e6 / 8, uploadThroughput: 3e6 / 8 });
  // calentar las funciones (en producción la primera llamada tiene arranque en frío aparte)
  await p.goto('http://127.0.0.1:8765/cotiza/'); await p.waitForSelector('.op', { timeout: 30000 });
  const t0 = Date.now();
  await p.click('.op >> nth=1');
  await p.waitForTimeout(LLENADO * 1000);   // el cliente escribe sus datos
  await p.fill('#nombre', 'Medición ' + Date.now()); await p.fill('#direccion', 'Calle Prueba 1'); await p.fill('#telefono', '686' + String(Date.now()).slice(-7)); await p.fill('#m2', '45');
  const tc = Date.now(); await p.evaluate(() => { sessionStorage.__t = '[]'; });
  await p.click('#enviar');
  await p.waitForURL(/\/c\/#/, { timeout: 180000 });
  await p.waitForSelector('#ok:not(.oculto)', { timeout: 60000 });
  const tTarjeta = Date.now();
  await p.waitForFunction(() => document.querySelectorAll('#hojas-img img').length > 0 && !document.getElementById('pdf').hasAttribute('aria-disabled'), null, { timeout: 90000 }).catch(() => {});
  let marcas = await p.evaluate(() => JSON.parse(sessionStorage.__t || '[]')).catch(() => []);
  const vistos = {}; marcas = marcas.filter(([t]) => { if (vistos[t]) return false; vistos[t] = 1; return true; });
  const tFin = Date.now();
  console.log('Llenado simulado: ' + LLENADO + ' s');
  marcas.forEach(([t, ms]) => console.log('  +' + ((ms - tc) / 1000).toFixed(1) + ' s  ' + t));
  console.log('  Ve su total y "Quiero continuar": ' + ((tTarjeta - tc) / 1000).toFixed(1) + ' s');
  console.log('  Hojas y PDF listos: ' + ((tFin - tc) / 1000).toFixed(1) + ' s');
  await b.close(); srv.kill();
})().catch(e => { console.error(e); process.exit(1); });
