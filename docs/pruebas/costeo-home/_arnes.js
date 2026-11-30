// Arnés común: contexto con emuladores + SDK local
const path = require('path');
const SDK = path.join(__dirname, 'node_modules/firebase');
async function contexto(b){
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route('**/*', r => { const u = r.request().url(); const m = u.match(/gstatic\.com\/firebasejs\/[\d.]+\/(firebase-[\w-]+\.js)/);
    if (m) return r.fulfill({ path: path.join(SDK, m[1]), contentType: 'application/javascript' });
    if (/^(file|data|blob):/.test(u) || /^http:\/\/(127\.0\.0\.1|localhost):(9099|8085)\//.test(u)) return r.continue(); return r.abort(); });
  await ctx.addInitScript(() => {
    let real; Object.defineProperty(window, 'firebase', { configurable: true, get(){ return real; }, set(v){ real = v; const init = v.initializeApp.bind(v);
      v.initializeApp = (...a) => { const app = init(...a); try{ v.auth().useEmulator('http://127.0.0.1:9099', { disableWarnings: true }); }catch(e){} try{ v.firestore().useEmulator('127.0.0.1', 8085); }catch(e){} return app; }; } });
    window.open = () => ({ closed: false, document: { open(){}, write(){}, close(){} }, close(){}, focus(){}, print(){}, addEventListener(){}, location: {} });
  });
  return ctx;
}
async function pagina(ctx, html, email){
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(String(e)));
  p.dialogos = []; p.rechazar = null;
  p.on('dialog', d => { p.dialogos.push(d.message()); if (p.rechazar && p.rechazar.test(d.message())) d.dismiss(); else d.accept(); });
  await p.goto('file://' + html); await p.waitForTimeout(700);
  await p.evaluate(async (email) => { await firebase.auth().createUserWithEmailAndPassword(email, 'secreta123').catch(() => {}); await firebase.auth().signInWithEmailAndPassword(email, 'secreta123'); }, email);
  await p.waitForFunction(() => typeof window._costeoAcceso === 'boolean' && getComputedStyle(document.getElementById('login-screen')).display === 'none', null, { timeout: 25000 }).catch(() => {});
  await p.waitForTimeout(1500);
  return p;
}
module.exports = { contexto, pagina };
