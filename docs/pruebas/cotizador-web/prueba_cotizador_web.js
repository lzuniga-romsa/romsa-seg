// Cotizador web HOME (/cotiza/ → Cloud Functions → /c/ → Leads HOME).
// Emuladores de Auth, Firestore, Storage y Functions; nunca producción.
// Uso (con TZ=America/Tijuana: el servidor fecha en hora de Mexicali): firebase emulators:exec --config firebase_cotizador.json --project romsa-industrial "node prueba_cotizador_web.js <raíz del repo>"
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const path = require('path'), fs = require('fs');
const RAIZ = process.argv[2] || '/home/user/romsa-seg';
const SDK = path.join(__dirname, 'node_modules/firebase');
const LIBS = { 'html2canvas.min.js': 'node_modules/html2canvas/dist/html2canvas.min.js', 'jspdf.umd.min.js': 'node_modules/jspdf/dist/jspdf.umd.min.js' };
const OUT = path.join(__dirname, 'capturas'); fs.mkdirSync(OUT, { recursive: true });
const BASE = 'http://127.0.0.1:8765';
const FS = 'http://127.0.0.1:8085/v1/projects/romsa-industrial/databases/(default)/documents';
const R = []; const ok = (c, l) => { R.push((c ? 'PASS' : 'FAIL') + ' - ' + l); if (!c) console.error('FAIL:', l); };
const WA = [];
const FB = [];   // peticiones al Meta Pixel (connect.facebook.net)

async function contexto(b, movil, ua){
  const ctx = await b.newContext(Object.assign(movil ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 900 } }, ua ? { userAgent: ua } : {}));
  await ctx.route('**/*', r => { const u = r.request().url(); const m = u.match(/gstatic\.com\/firebasejs\/[\d.]+\/(firebase-[\w-]+\.js)/);
    if (m) return r.fulfill({ path: path.join(SDK, m[1]), contentType: 'application/javascript' });
    const lib = Object.keys(LIBS).find(k => u.includes('cdnjs.cloudflare.com') && u.endsWith(k));
    if (lib) return r.fulfill({ path: path.join(__dirname, LIBS[lib]), contentType: 'application/javascript' });
    if (/facebook\.(net|com)/.test(u)) FB.push(u);
    if (u.startsWith('https://wa.me/')) { WA.push(u); return r.fulfill({ body: '<html><body>WhatsApp</body></html>', contentType: 'text/html' }); }
    if (/^(file|data|blob):/.test(u) || /^http:\/\/(127\.0\.0\.1|localhost):(9099|8085|9199|8765|5001)\//.test(u)) return r.continue(); return r.abort(); });
  await ctx.addInitScript(() => {
    let real; Object.defineProperty(window, 'firebase', { configurable: true, get(){ return real; }, set(v){ real = v; const init = v.initializeApp.bind(v);
      v.initializeApp = (...a) => { const app = init(...a);
        try{ if(v.auth) app.auth().useEmulator('http://127.0.0.1:9099', { disableWarnings: true }); }catch(e){}
        try{ if(v.firestore) app.firestore().useEmulator('127.0.0.1', 8085); }catch(e){}
        try{ if(v.storage) app.storage().useEmulator('127.0.0.1', 9199); }catch(e){}
        try{ if(v.functions) app.functions('us-central1').useEmulator('127.0.0.1', 5001); }catch(e){}
        return app; }; } });
  });
  return ctx;
}
const pagina = async (ctx) => { const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(String(e))); p.on('dialog', d => d.accept()); return p; };
async function entrar(p, email){
  await p.evaluate(async email => { await firebase.auth().createUserWithEmailAndPassword(email, 'secreta123').catch(() => {}); await firebase.auth().signInWithEmailAndPassword(email, 'secreta123'); }, email);
  await p.waitForFunction(() => typeof window._costeoAcceso === 'boolean' && getComputedStyle(document.getElementById('login-screen')).display === 'none', null, { timeout: 25000 }).catch(() => {});
  await p.waitForTimeout(1500);
}
// Borra los límites por IP (todas las llamadas de la prueba salen de 127.0.0.1)
async function limpiarLimites(){
  const r = await fetch(FS + '/cotizador_web_limites?pageSize=300', { headers: { Authorization: 'Bearer owner' } }).then(x => x.json());
  for (const d of (r.documents || [])) await fetch('http://127.0.0.1:8085/v1/' + d.name, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
}
const leer = (p, col, id) => p.evaluate(async ([col, id]) => { const s = await db.collection(col).doc(id).get(); return s.exists ? s.data() : null; }, [col, id]);

(async () => {
  const srv = require('child_process').spawn('python3', ['-m', 'http.server', '8765', '--bind', '127.0.0.1'], { cwd: RAIZ, stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 1200));
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  try {
    // ═══ CRM (admin): catálogo y una Cotización automática de referencia ═══
    const ctxA = await contexto(b, false);
    const a = await pagina(ctxA);
    await a.goto(BASE + '/index.html'); await a.waitForTimeout(700); await entrar(a, 'lzuniga@romsaindustrial.com');
    await a.evaluate(async () => {
      selectModule('costeo'); await new Promise(r => setTimeout(r, 800));
      await costeoMoRef.doc('mo_pol2').set({ id: 'mo_pol2', nombre: 'POLIURETANO 2 MANOS - PISO ESTAMPADO', costoPorUnidad: 135, unidad: 'm²', utilSug: 100 });
      await costeoMaterialesRef.doc('mat_easy_clear').set({ id: 'mat_easy_clear', nombre: 'EASY CLEAR GALON', precio: 1250, presentacion: 'galón', rendimientos: [] });
      await costeoMaterialesRef.doc('mat_easy_color').set({ id: 'mat_easy_color', nombre: 'EASY COLOR GALON', precio: 1204, presentacion: 'galón', rendimientos: [] });
      await costeoMaterialesRef.doc('mat_dil').set({ id: 'mat_dil', nombre: 'Diluyente estándar galón', precio: 330, presentacion: 'galón', rendimientos: [] });
    });
    await a.waitForFunction(() => _costeoMO.some(m => m.id === 'mo_pol2') && _costeoMateriales.some(m => m.id === 'mat_dil'), null, { timeout: 15000 }).catch(() => {});
    await a.evaluate(() => selectModule('cotizaciones')); await a.waitForTimeout(400);
    await a.click('#cot-subtab-btn-auto'); await a.waitForTimeout(300);
    await a.evaluate(() => cotAutoNueva());
    await a.click('#ca-sistema .ca-op[data-v="Renovación de piso estampado - Brillo"]');
    await a.fill('#ca-m2', '68'); await a.fill('#ca-nombre', 'Cliente CRM'); await a.fill('#ca-direccion', 'Calle Uno 1'); await a.fill('#ca-tel', '6861112233');
    await a.click('#ca-rep .ca-op[data-v="no"]'); await a.click('#ca-prep .ca-op[data-v="baja"]');
    await a.evaluate(() => cotAutoGenerar());
    await a.waitForFunction(() => _cotAutoUltimo && _cotAutoUltimo.cot && document.querySelector('#ca-resultado .ca-res-folio'), null, { timeout: 60000 }).catch(() => {});
    const ref = await a.evaluate(async () => {
      const u = _cotAutoUltimo; const c = (await db.collection('cotizaciones').doc(u.cot.id).get()).data(); const s = (await db.collection('costeos').doc(u.costeo.id).get()).data();
      return { cot: c, costeo: s };
    });
    ok(ref.cot && ref.costeo, 'CRM: Cotización automática de referencia (Brillo 68 m², sin reparaciones, preparación baja) ' + (ref.cot && ref.cot.folio));

    // ═══ Página pública en celular, sin sesión ═══
    await limpiarLimites();
    const ctx = await contexto(b, true);
    const p = await pagina(ctx);
    await p.goto(BASE + '/cotiza/?flujo=actual&origen=anuncio_trafico&utm_campaign=promo_dic'); await p.waitForSelector('.op', { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(500);
    { const q0 = await p.evaluate(() => (window.fbq && window.fbq.queue || []).map(x => Array.from(x).slice(0, 2).join(':')));
      ok(q0.join() === 'init:652726222185289,track:PageView' && FB.some(u => /connect\.facebook\.net\/.+fbevents\.js/.test(u)), 'Meta Pixel 652726222185289: se carga y manda PageView al abrir (' + q0.join() + ')'); }
    ok((await p.$$('.op')).length === 4, 'Página /cotiza/ (sin configuración guardada): 4 opciones');
    { const pa = await pagina(ctx); await pa.goto(BASE + '/HOMEbyROMSA-Cotiza'); await pa.waitForURL(/\/cotiza\/$/, { timeout: 10000 }).catch(() => {});
      const og = await (await fetch(BASE + '/HOMEbyROMSA-Cotiza/')).text();
      ok(/\/cotiza\/$/.test(pa.url()) && /og:title" content="Cotiza tu piso en 1 minuto/.test(og), 'Enlace con nombre romsaindustrial-obras.com/HOMEbyROMSA-Cotiza → abre el cotizador (con vista previa para WhatsApp)'); await pa.close(); }
    const textos = await p.$$eval('.op', els => els.map(e => e.textContent));
    ok(/Solo brillo, mi piso se ve opaco/.test(textos[0]) && /Cambiar el color, se ve deslavado o descascarado/.test(textos[1]) && /Renovar mi piso estampado con brillo/.test(textos[2]) && /Piso de concreto interior o exterior/i.test(textos[3]), 'Textos de las 4 opciones');
    const imgs = await p.$$eval('.op img', els => els.map(e => e.getAttribute('src')));
    const imgsOk = await p.evaluate(async srcs => (await Promise.all(srcs.map(s => fetch(s).then(r => r.ok)))).every(Boolean), imgs);
    ok(imgs.length === 6 && imgsOk && !imgs.some(s => /f0[89]\.jpg/.test(s)), 'Default: la opción "Solo brillo" va sin fotos (sin el piso rojo); las otras 3 con sus 6 fotos (' + imgs.map(s => s.split('/').pop()).join(', ') + ')');
    ok(await p.$eval('.op[data-op="brillo"]', e => !!e.querySelector('.op-fotos.vacia') && !e.querySelector('img')), 'Opción sin fotos: tarjeta con su emoji en lugar de fotos');
    const mosaico = await p.evaluate(() => { const ops = Array.from(document.querySelectorAll('.op')).map(e => e.getBoundingClientRect());
      return { cols: new Set(ops.map(r => Math.round(r.left))).size, filas: new Set(ops.map(r => Math.round(r.top))).size, abajo: Math.max.apply(null, ops.map(r => r.bottom)), alto: window.innerHeight }; });
    ok(mosaico.cols === 2 && mosaico.filas === 2 && mosaico.abajo <= mosaico.alto, 'Mosaico 2 × 2: las 4 opciones caben en la pantalla del celular sin bajar (termina en ' + Math.round(mosaico.abajo) + ' de ' + mosaico.alto + ' px)');
    await p.screenshot({ path: path.join(OUT, 'cotizador-0-mosaico.png') });
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'Celular 390 px: sin desplazamiento horizontal');
    await p.screenshot({ path: path.join(OUT, 'cotizador-1-opciones.png'), fullPage: true });

    // Validación en la página
    await p.click('#enviar'); await p.waitForTimeout(200);
    ok(/Elige primero el cambio/.test(await p.textContent('#error')), 'Sin opción: pide elegir el cambio');
    await p.click('.op[data-op="estampado-brillo"]');
    await p.fill('#nombre', 'Ana López'); await p.fill('#direccion', 'Av. Reforma 123, Col. Centro'); await p.fill('#telefono', '686 555 1234');
    await p.click('#abrir-calc'); await p.fill('#largo', '8,5'); await p.fill('#ancho', '8');
    ok(await p.inputValue('#m2') === '68', 'Largo × ancho: 8.5 × 8 = 68 m²');
    await p.fill('#telefono', '555'); await p.click('#enviar'); await p.waitForTimeout(200);
    ok(/WhatsApp de 10 dígitos/.test(await p.textContent('#error')), 'Teléfono incompleto: lo marca');
    for (const falso of ['686 123 4567', '0000000000']) {
      await p.fill('#telefono', falso); await p.click('#enviar'); await p.waitForTimeout(200);
      ok(/no parece real/.test(await p.textContent('#error')) && /\/cotiza\//.test(p.url()) && !/\/c\//.test(p.url()), 'Cotizador de siempre: WhatsApp inventado (' + falso + ') no pasa');
      const w = await p.evaluate(() => ({ vis: !document.getElementById('tel-falso').hidden && document.getElementById('tel-wa').offsetHeight >= 44, href: document.getElementById('tel-wa').href }));
      const t = decodeURIComponent(w.href.split('text=')[1] || '');
      ok(w.vis && /^https:\/\/wa\.me\/526861754812\?/.test(w.href) && /no aceptó mi número/.test(t) && /Ana López/.test(t) && /68 m²/.test(t), 'Cotizador de siempre: botón "Escribir al 686 175 4812 por WhatsApp" con m² y nombre (' + t.replace(/\n/g, ' / ') + ')'); }
    await p.screenshot({ path: path.join(OUT, 'cotizador-tel-falso.png') });
    await p.fill('#telefono', '555'); await p.click('#enviar'); await p.waitForTimeout(200);
    ok(await p.evaluate(() => document.getElementById('tel-falso').hidden), 'Con otro error, el botón de WhatsApp directo se quita');
    await p.fill('#telefono', '686 555 1234');
    // ¿No tienes las medidas? → tamaños aproximados
    ok((await p.$$('.tam')).length === 4 && /¿No tienes las medidas\?/.test(await p.textContent('.bloque:has(#m2)')), '"¿No tienes las medidas?": 4 tamaños aproximados');
    await p.click('.tam[data-tam="cochera2"]');
    ok(await p.inputValue('#m2') === '30' && await p.isVisible('#tam-nota') && await p.$eval('.tam[data-tam="cochera2"]', b => b.classList.contains('sel')), 'Tamaño "Cochera de 2 autos": llena 30 m² y avisa que la cotización será aproximada');
    await p.screenshot({ path: path.join(OUT, 'cotizador-2c-tamanos.png'), fullPage: true });
    await p.fill('#m2', '33'); await p.dispatchEvent('#m2', 'input');
    ok(!(await p.isVisible('#tam-nota')) && !(await p.$('.tam.sel')), 'Si escribe otra medida, deja de ser aproximada');
    await p.click('.tam[data-tam="cochera1"]'); await p.fill('#largo', '8,5'); await p.fill('#ancho', '8');
    ok(await p.inputValue('#m2') === '68' && !(await p.$('.tam.sel')), 'Largo × ancho quita el tamaño aproximado');
    // Menos de 10 m²: no se cotiza, se va a WhatsApp con un asesor
    await p.fill('#m2', '8'); await p.click('#enviar'); await p.waitForTimeout(400);
    const peq = await p.evaluate(() => ({ vis: !document.getElementById('pequeno').hidden, href: document.getElementById('pequeno-wa').href, url: location.pathname }));
    const peqTxt = decodeURIComponent(peq.href.split('text=')[1] || '');
    ok(peq.vis && /^https:\/\/wa\.me\/526863513988\?/.test(peq.href) && /8 m²/.test(peqTxt) && /Ana López/.test(peqTxt) && peq.url === '/cotiza/', 'Menos de 10 m² (8): no cotiza; "Para áreas menores a 10 m² te cotizamos directo por WhatsApp" con botón a 686 351 3988');
    await p.screenshot({ path: path.join(OUT, 'cotizador-2b-pequeno.png') });
    // El prospecto de menos de 10 m² también queda en Leads HOME
    { const t0p = Date.now(); for (let i = 0; i < 60; i++){ if (await a.evaluate(async () => (await db.collection('home_leads').where('telefono', '==', '6865551234').get()).size) === 1) break; await p.waitForTimeout(500); }
      console.log('   (lead de menos de 10 m² en ' + ((Date.now() - t0p) / 1000).toFixed(1) + ' s)'); }
    const lp = await a.evaluate(async () => { const q = await db.collection('home_leads').where('telefono', '==', '6865551234').get(); return q.docs.map(d => d.data()); });
    ok(lp.length === 1 && lp[0].etapa === 'Nuevo' && lp[0].canal === 'Cotizador web' && lp[0].m2 === 8 && lp[0].direccion === 'Av. Reforma 123, Col. Centro' && /menos de 10 m²/.test(lp[0].notas) && lp[0].promociones === false && lp[0].origenTrafico === 'anuncio_trafico' && lp[0].utm_campaign === 'promo_dic' && lp[0].origen === 'web', 'Menos de 10 m²: el prospecto queda en Leads HOME (Nuevo, 8 m², teléfono y dirección)');
    { const f = path.join(process.env.AVISO_PRUEBA_DIR, 'correo-pequeno-6865551234.json'); ok(fs.existsSync(f) && /Menos de 10 m²/.test(JSON.parse(fs.readFileSync(f, 'utf8')).asunto), 'Menos de 10 m²: llega el aviso a ROMSA'); }
    await p.fill('#m2', '68');
    await p.check('#promociones');
    await p.screenshot({ path: path.join(OUT, 'cotizador-2-datos.png'), fullPage: true });

    // Generar
    const t0 = Date.now();
    await p.click('#enviar');
    await p.waitForURL(/\/c\/#HOME-\d{8}-\d{3}-[A-Z2-9]{4}$/, { timeout: 120000 }).catch(() => {});
    const codigo = decodeURIComponent(p.url().split('#')[1] || '');
    ok(/^HOME-\d{8}-\d{3}-[2-9A-HJ-NP-Z]{4}$/.test(codigo), 'Genera y abre /c/#' + codigo + ' (' + Math.round((Date.now() - t0) / 1000) + ' s)');
    await p.waitForSelector('#ok:not(.oculto)', { timeout: 20000 }).catch(() => {});
    const tTarjeta = Date.now() - t0;
    const mientras = await p.evaluate(() => ({ prep: /Preparando tu PDF/.test(document.getElementById('pdf').textContent) && document.getElementById('pdf').getAttribute('aria-disabled') === 'true',
      cta: !document.getElementById('cta').classList.contains('oculto'), total: document.getElementById('total').textContent }));
    ok(mientras.cta && /\$/.test(mientras.total), 'Se ve la cotización (total y "Quiero continuar") sin esperar el PDF: ' + (tTarjeta / 1000).toFixed(1) + ' s' + (mientras.prep ? ' · el PDF dice "Preparando tu PDF…"' : ''));
    await p.waitForFunction(() => document.querySelectorAll('#hojas-img img').length > 0 && !document.getElementById('pdf').hasAttribute('aria-disabled'), null, { timeout: 90000 }).catch(() => {});
    ok(await p.evaluate(() => document.querySelectorAll('#hojas-img img').length >= 2 && /^http/.test(document.getElementById('pdf').href)), 'Después, en la misma página: las hojas y el botón de descarga (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s en total)');
    ok(await p.evaluate(c => { try{ return !sessionStorage.getItem('cw_pdf_' + c); }catch(e){ return false; } }, codigo), 'El token del PDF se borra de la pestaña al terminar');
    // El PDF sin la dirección de Firebase
    ok(await p.evaluate(() => !Array.from(document.querySelectorAll('a[href]')).some(x => /firebasestorage|:9199\/|\/v0\/b\//.test(x.href))), 'Ningún botón apunta a la dirección de Firebase Storage');
    { const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 20000 }), p.click('#pdf')]);
      const ruta = await dl.path(); const ini = fs.readFileSync(ruta).subarray(0, 5).toString();
      console.log('   DESCARGA:', dl.suggestedFilename(), dl.url().slice(0, 80), ini);
      ok(/^Cotizacion HOME-\d{8}-\d{3} - Ana Lopez\.pdf$/.test(dl.suggestedFilename()) && ini === '%PDF-' && !/firebasestorage|9199/.test(dl.url()), '"Descargar PDF" baja el archivo con su nombre (' + dl.suggestedFilename() + '), sin abrir la dirección de Firebase'); }
    await p.evaluate(() => { window.__compartido = null; navigator.canShare = () => true; navigator.share = d => { window.__compartido = { text: d.text, files: (d.files || []).map(f => f.name + '|' + f.type) }; return Promise.resolve(); }; });
    await p.click('#compartir'); await p.waitForTimeout(300);
    { const c = await p.evaluate(() => window.__compartido);
      ok(c && c.text.includes('/c/#' + codigo) && !/firebasestorage|9199/.test(c.text) && c.files.length === 1 && /\.pdf\|application\/pdf$/.test(c.files[0]), '"📤 Compartir mi cotización": manda el enlace de romsaindustrial-obras.com/c/ y el PDF (' + (c ? c.text : '') + ')'); }
    await p.waitForTimeout(500);

    // ═══ PDF en el celular: el enlace de los anuncios abre dentro de la app de Facebook / Instagram ═══
    {
      const listoPdf = async (q) => { await q.waitForFunction(() => document.querySelectorAll('#hojas-img img').length > 0 && !document.getElementById('pdf').hasAttribute('aria-disabled'), null, { timeout: 60000 }).catch(() => {}); await q.waitForTimeout(3500); };
      const sinFirebase = q => q.evaluate(() => !Array.from(document.querySelectorAll('a[href]')).some(x => /firebasestorage|:9199\/|\/v0\/b\//.test(x.href)));
      // Android, navegador de la app de Facebook
      const UA_FB = 'Mozilla/5.0 (Linux; Android 13; SM-A135M Build/TP1A.220624.014; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.6099.230 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/447.0.0.40.111;]';
      for (const ancho of [360, 390, 430]) {
        const ctxF = await contexto(b, true, UA_FB); const f = await pagina(ctxF); await f.setViewportSize({ width: ancho, height: 800 });
        let bajadas = 0; f.on('download', () => bajadas++);
        await f.goto(BASE + '/c/#' + codigo); await listoPdf(f);
        await f.click('#pdf'); await f.waitForTimeout(1500);
        const st = await f.evaluate(() => ({ vis: !document.getElementById('ayuda-pdf').classList.contains('oculto'), abrir: document.getElementById('abrir-nav').getAttribute('href'), abrirVis: !document.getElementById('abrir-nav').classList.contains('oculto'),
          wa: document.getElementById('pdf-wa').href, txt: document.getElementById('pdf').textContent, desborde: document.documentElement.scrollWidth > window.innerWidth }));
        const waTxt = decodeURIComponent(st.wa.split('text=')[1] || '');
        if (ancho === 390) {
          ok(bajadas === 0 && st.vis && st.txt === '⬇️ Descargar PDF', 'Android en la app de Facebook: "Descargar PDF" muestra el aviso "Para guardar el PDF, ábrelo en tu navegador" (no se queda sin hacer nada)');
          ok(st.abrirVis && st.abrir === 'intent://127.0.0.1:8765/c/?c=' + codigo + '#Intent;scheme=https;package=com.android.chrome;end', '"Abrir en mi navegador" abre la misma cotización en Chrome (' + st.abrir + ')');
          ok(/^https:\/\/wa\.me\/52\d{10}\?/.test(st.wa) && waTxt.includes('PDF de mi cotización HOME-'), '"Recibir el PDF por WhatsApp" con el folio');
          ok(await sinFirebase(f), 'El aviso no muestra la dirección de Firebase');
          await f.screenshot({ path: path.join(OUT, 'pdf-app-facebook-android.png') });
          await f.click('#pdf2'); await f.waitForTimeout(800);
          ok(await f.evaluate(() => document.getElementById('pdf2').nextElementSibling === document.getElementById('ayuda-pdf') && !document.getElementById('ayuda-pdf').classList.contains('oculto')), 'El "Descargar PDF" de abajo muestra el aviso bajo ese mismo botón');
          await f.screenshot({ path: path.join(OUT, 'pdf-app-facebook-android-abajo.png') });
        }
        ok(!st.desborde && st.vis, 'Aviso del PDF en la app a ' + ancho + ' px, sin desbordar');
        ok(!f.errs.length, 'Sin errores de JavaScript (' + ancho + ' px) ' + f.errs.join(' | ').slice(0, 200));
        await ctxF.close();
      }
      // iPhone, navegador de la app de Instagram: la hoja de Compartir con el PDF ("Guardar en Archivos")
      const UA_IG = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 340.0.0.22.109 (iPhone14,5; iOS 17_5; es_MX; es; scale=3.00; 1170x2532; 615478744)';
      const ctxI = await contexto(b, true, UA_IG);
      await ctxI.addInitScript(() => { window.__compartido = []; window.__rechazo = ''; navigator.canShare = d => !!(d && d.files); navigator.share = d => { if (window.__rechazo){ const e = new Error('x'); e.name = window.__rechazo; window.__rechazo = ''; return Promise.reject(e); } window.__compartido.push((d.files || []).map(x => x.name + '|' + x.type).join(',')); return Promise.resolve(); }; });
      const ip = await pagina(ctxI); let bajadasI = 0; ip.on('download', () => bajadasI++);
      await ip.goto(BASE + '/c/#' + codigo); await listoPdf(ip);
      await ip.click('#pdf'); await ip.waitForTimeout(800);
      { const c = await ip.evaluate(() => ({ sh: window.__compartido, ayuda: !document.getElementById('ayuda-pdf').classList.contains('oculto') }));
        ok(bajadasI === 0 && c.sh.length === 1 && /^Cotizacion HOME-\d{8}-\d{3} - Ana Lopez\.pdf\|application\/pdf$/.test(c.sh[0]) && !c.ayuda, 'iPhone en la app de Instagram: "Descargar PDF" abre Compartir con el archivo PDF (' + c.sh[0] + ')'); }
      await ip.evaluate(() => { window.__rechazo = 'NotAllowedError'; }); await ip.click('#pdf2'); await ip.waitForTimeout(500);
      ok(/toca otra vez/.test(await ip.textContent('#pdf2')), 'Si el teléfono pide otro toque: "Listo: toca otra vez para guardar el PDF"');
      await ip.click('#pdf2'); await ip.waitForTimeout(500);
      ok((await ip.evaluate(() => window.__compartido.length)) === 2 && (await ip.textContent('#pdf2')) === '⬇️ Descargar PDF', 'Con el segundo toque se abre Compartir');
      ok(!ip.errs.length, 'Sin errores de JavaScript (iPhone) ' + ip.errs.join(' | ').slice(0, 200));
      await ctxI.close();
      // Chrome en Android (fuera de la app): se baja como siempre
      const ctxC = await contexto(b, true, 'Mozilla/5.0 (Linux; Android 13; SM-A135M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36');
      const cp = await pagina(ctxC);
      // Llega desde "Abrir en mi navegador": /c/?c=CÓDIGO
      await cp.goto(BASE + '/c/?c=' + codigo); await listoPdf(cp);
      ok(await cp.evaluate(c => location.pathname === '/c/' && location.search === '' && location.hash === '#' + c, codigo) && /\$/.test(await cp.textContent('#total')), '/c/?c=CÓDIGO abre la cotización y queda como /c/#CÓDIGO');
      { const [dl] = await Promise.all([cp.waitForEvent('download', { timeout: 20000 }).catch(() => null), cp.click('#pdf')]);
        ok(dl && /^Cotizacion HOME-\d{8}-\d{3} - Ana Lopez\.pdf$/.test(dl.suggestedFilename()) && await cp.evaluate(() => document.getElementById('ayuda-pdf').classList.contains('oculto')), 'Chrome en Android: "Descargar PDF" baja el archivo, sin aviso (' + (dl ? dl.suggestedFilename() : 'sin descarga') + ')'); }
      ok(!cp.errs.length, 'Sin errores de JavaScript (Chrome Android) ' + cp.errs.join(' | ').slice(0, 200));
      await ctxC.close();
    }

    // ═══ Lo que guardó la función vs. la Cotización automática del CRM ═══
    const enl = await leer(a, 'enlaces_cotizacion', codigo);
    const priv = await leer(a, 'cotizador_web', codigo);
    const cot = priv && await leer(a, 'cotizaciones', priv.cotizacionId);
    const cos = priv && await leer(a, 'costeos', priv.costeoId);
    const lead = priv && await leer(a, 'home_leads', priv.leadId);
    ok(enl && priv && cot && cos && lead, 'Se crearon enlace, cotización, costeo, lead y el registro privado');
    ok(lead && lead.origenTrafico === 'anuncio_trafico' && lead.utm_campaign === 'promo_dic' && lead.origen === 'web', 'Lead con el origen del enlace (?origen=anuncio_trafico, utm_campaign=promo_dic); "origen: web" no cambia');
    const lin = s => (s.partidas || []).map(x => ({ tipo: x.tipo, d: x.descripcion, c: x.cantidad, cu: x.costoUnit, pu: x.precioUnit, u: x.utilPct, mo: x.moId || '', mat: /^receta_/.test(x.matId || '') ? 'receta' : (x.matId || ''), pres: x.presentacion || '', rol: x.autoReceta && x.autoReceta.rol }));
    const sA = ref.costeo.sistemas[0], sB = cos.sistemas[0];
    ok(JSON.stringify(lin(sA)) === JSON.stringify(lin(sB)), 'Costeo: las 5 líneas iguales a las del CRM (cantidades, costos, %, precios, catálogo)');
    ['syncPrecioUnit', 'syncPrecioCalcBase', 'syncCantidadBase', 'nombre', 'cantidad', 'unidad', 'id'].forEach(k => ok(sA[k] === sB[k], 'Costeo · sistema.' + k + ': ' + JSON.stringify(sB[k])));
    ['costoTotal', 'precioTotal', 'utilidadTotal', 'modalidad', 'estado', 'proyecto'].forEach(k => ok(k === 'proyecto' ? /^Renovación de Piso Estampado - Brillo — /.test(cos[k]) : Math.abs((ref.costeo[k] - cos[k]) || 0) < 1e-6 || ref.costeo[k] === cos[k], 'Costeo · ' + k + ': ' + JSON.stringify(cos[k])));
    ok(cos.anticipo.pct === 60 && Math.abs(cos.anticipo.monto - ref.costeo.anticipo.monto) < 1e-6, 'Costeo · anticipo 60%');
    const pA = ref.cot.partidas[0], pB = cot.partidas[0];
    ['servicio', 'desc', 'proc', 'qty', 'unit', 'precio', 'sistemaId', 'syncPrecioUnit', 'syncQty'].forEach(k => ok(pA[k] === pB[k], 'Cotización · partida.' + k + ': ' + JSON.stringify(pB[k]).slice(0, 60)));
    ['subtotal', 'iva', 'granTotal', 'modalidad', 'ivaIncluido', 'ivaTasa', 'estado', 'ciudad', 'romsaTel', 'romsaEmail', 'romsaWeb', 'vigencia',
     'condPrecioCond', 'condPago', 'condTiempo', 'condAlcances', 'condResponsabilidad', 'condGarantia', 'condEntrega'].forEach(k => ok(ref.cot[k] === cot[k], 'Cotización · ' + k + ' igual al CRM' + (/total|sub|iva$/i.test(k) ? ' (' + cot[k] + ')' : '')));
    ok(cot.vigencia === '15' && ref.cot.vigencia === '15', 'Cotización · vigencia de 15 días (web y CRM)');
    ok(cot.nota === 'Precio sujeto a confirmación en visita técnica (reparaciones o preparación especial)', 'Cotización · nota: "Precio sujeto a confirmación en visita técnica…"');
    ok(cot.atencion === 'Ana López' && cot.empresa === 'Ana López' && cot.tel === '6865551234' && cot.direccionCliente === 'Av. Reforma 123, Col. Centro', 'Cotización · datos del cliente');
    const nF = f => parseInt(String(f).split('-').pop(), 10);
    ok(nF(cos.folio) === nF(ref.cot.folio) + 1 && nF(cot.folio) === nF(cos.folio) + 1 && cot.folio === enl.folio && codigo.indexOf(cot.folio + '-') === 0, 'Folios HOME seguidos: costeo ' + cos.folio + ', cotización ' + cot.folio + ' (después de ' + ref.cot.folio + ' del CRM)');
    ok(cot.costeoIdOrigen === priv.costeoId && cos.cotizacionIdGenerada === priv.cotizacionId && cos.folioCotizacionGenerada === cot.folio, 'Cotización y costeo vinculados');
    ok(enl.origen === 'web' && enl.total === cot.granTotal && enl.m2 === 68 && enl.cliente === 'Ana López' && /^https?:\/\//.test(enl.url) && Array.isArray(enl.paginas) && enl.paginas.length >= 2, 'Enlace: origen web, total, m², PDF y ' + (enl.paginas || []).length + ' hojas');
    ok(Array.isArray(enl.antesDespues) && enl.antesDespues.length === 7, 'Enlace: Antes / Después del sistema (' + (enl.antesDespues || []).length + ' pares, sin configuración guardada)');
    ok(!('costoTotal' in enl) && !JSON.stringify(enl).includes('costoUnit'), 'Enlace público sin costos');
    ok(lead.interesWeb && lead.interesWeb.clave === 'solo' && !lead.medidaAprox, 'Lead: interés "Solo cotizó" al recibir su cotización (medida exacta)');
    ok(lead.promociones === true && lead.m2 === 68 && lead.totalWeb === cot.granTotal && lead.sistemaWeb === 'Renovación de Piso Estampado - Brillo', 'Lead: m², total, sistema y "acepta promociones" (marcó la casilla)');
    ok(lead.canal === 'Cotizador web' && lead.etapa === 'Cotización enviada' && lead.telefono === '6865551234' && lead.cotizacionId === priv.cotizacionId && lead.cotizacionFolio === cot.folio && lead.servicio === 'Piso estampado' && /68 m²/.test(lead.notas), 'Lead HOME: canal Cotizador web, Cotización enviada, folio ' + lead.cotizacionFolio);

    // PDF: se descarga y es un PDF
    const pdf = await p.evaluate(async u => { const r = await fetch(u); const b = new Uint8Array(await r.arrayBuffer()); return { ok: r.ok, ini: String.fromCharCode.apply(null, b.slice(0, 5)), n: b.length, disp: r.headers.get('content-disposition') }; }, enl.url);
    ok(pdf.ok && pdf.ini === '%PDF-' && pdf.n > 20000, 'El PDF se descarga (' + Math.round(pdf.n / 1024) + ' KB)' + (pdf.disp ? ' · ' + pdf.disp.slice(0, 40) : ''));
    const bytes = await p.evaluate(async u => Array.from(new Uint8Array(await (await fetch(u)).arrayBuffer())), enl.url);
    const rutaPdf = path.join(OUT, 'cotizador-web.pdf'); fs.writeFileSync(rutaPdf, Buffer.from(bytes));
    let info = ''; try{ info = require('child_process').execSync('pdfinfo "' + rutaPdf + '" 2>&1').toString(); }catch(e){ info = String(e.stdout || e.message); }
    ok(/Pages:\s+2/.test(info) && /A4/.test(info) && !/Syntax Error/i.test(info), 'PDF armado en el servidor: válido, 2 páginas A4 (pdfinfo)');
    try{ require('child_process').execSync('pdftoppm -r 50 -png -f 1 -l 1 "' + rutaPdf + '" "' + path.join(OUT, 'cotizador-web-pdf') + '"'); }catch(e){}
    fs.writeFileSync(path.join(OUT, 'cotizador-pdf.txt'), enl.url);

    // ═══ Página /c/ del cliente ═══
    const vista = await p.evaluate(() => ({ folio: document.getElementById('folio').textContent, tit: document.getElementById('titulo').textContent, total: document.getElementById('total').textContent,
      nota: document.getElementById('nota').textContent, cta: !document.getElementById('cta').classList.contains('oculto'), preg: !document.getElementById('btn-pregunta').classList.contains('oculto'),
      hojas: document.querySelectorAll('#hojas-img img').length, ad: document.querySelectorAll('#ad-items .ad-item').length, hscroll: document.documentElement.scrollWidth > window.innerWidth + 1 }));
    ok(vista.folio === cot.folio && vista.tit === 'Renovación de Piso Estampado - Brillo' && vista.total === '$' + cot.granTotal.toLocaleString('es-MX', { minimumFractionDigits: 2 }), 'Página /c/: folio, concepto y total ' + vista.total);
    ok(vista.cta && !vista.preg && /Precio sujeto a confirmación/.test(vista.nota) && !/Precio cerrado/i.test(vista.nota), 'Página /c/: botón "Estoy interesado en el servicio" y nota de precio sujeto a visita (sin "Precio cerrado")');
    ok(vista.hojas >= 2 && vista.ad === 7 && !vista.hscroll, 'Página /c/: ' + vista.hojas + ' hojas de la cotización y 7 antes / después, sin desplazamiento horizontal');
    await p.screenshot({ path: path.join(OUT, 'cotizador-3-cotizacion.png'), fullPage: false });
    // La hoja 1 no lleva "Precio Cerrado" (OCR no: se revisa el HTML del PDF)
    const htmlPdf = await a.evaluate(async c => (await _cotHtmlPdf(c)).html, cot);
    ok(!/Precio Cerrado/.test(htmlPdf) && /Supervisión profesional durante la obra/.test(htmlPdf) && /Precio sujeto a confirmación en visita técnica/.test(htmlPdf), 'PDF: sin "Precio Cerrado", con supervisión y la nota de la visita técnica');
    const htmlCrm = await a.evaluate(async c => (await _cotHtmlPdf(c)).html, ref.cot);
    ok(/Precio Cerrado — sin cambios/.test(htmlCrm), 'PDF de la Cotización automática del CRM: sigue con "Precio Cerrado — sin cambios"');
    ok(/686 175 4812/.test(htmlPdf) && !/686 138 3117/.test(htmlPdf), 'PDF del cotizador web con el teléfono de HOME');

    // ═══ Agenda apagada (default): el botón abre WhatsApp directo ═══
    const verde = await p.$eval('#cta', e => getComputedStyle(e).backgroundImage + ' ' + getComputedStyle(e).backgroundColor);
    ok(/37, 211, 102|29, 168, 81/.test(verde) && await p.$eval('#cta svg', e => !!e), 'Botón "Quiero continuar" verde WhatsApp con su ícono');
    await p.screenshot({ path: path.join(OUT, 'cotizador-3b-boton.png') });
    ok(/Estoy interesado en el servicio/.test(await p.textContent('#cta')) && (await p.textContent('#cta .sub')) === 'Apartar fecha - Visita técnica sin costo' && await p.$eval('#cta .sub', e => e.scrollWidth <= e.clientWidth + 1 && e.getClientRects().length === 1 && getComputedStyle(e).textTransform === 'none') && (await p.textContent('#nota-cta')).trim() === 'Cotización válida por 15 días' && await p.$eval('#cta', e => getComputedStyle(e.querySelector('b')).textTransform === 'uppercase') && await p.isVisible('#nota-cta'), 'Agenda apagada: "ESTOY INTERESADO EN EL SERVICIO (mayúsculas) · \"Apartar fecha - Visita técnica sin costo\" en un renglón" y "Cotización válida por 15 días"');
    WA.length = 0;
    await p.click('#cta');
    await p.waitForURL(/wa\.me/, { timeout: 20000 }).catch(() => {});
    { const m = decodeURIComponent((WA[0] || '').split('text=')[1] || '');
      ok(/^Hola, me interesa mi cotización HOME-/.test(m) && m.includes(cot.folio) && m.includes('$' + cot.granTotal.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })) && /¿Qué días tienen disponibles para la visita técnica sin costo\?/.test(m) && /Nombre: Ana López/.test(m), 'Agenda apagada: un toque → WhatsApp con folio, total y "¿Qué días tienen disponibles…?"');
      console.log('   Mensaje:', m.replace(/\n/g, ' ⏎ '));
      ok(/^https:\/\/wa\.me\/526863513988\?/.test(WA[0] || ''), 'Por default el WhatsApp de "Apartar mi fecha" es 686 351 3988'); }
    // Aviso a ROMSA de esta cotización (correo + WhatsApp, simulados en archivos)
    { const dir = process.env.AVISO_PRUEBA_DIR; const leerJ = f => { try{ return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); }catch(e){ return null; } };
      const co = leerJ('correo-' + cot.folio + '.json'), wa1 = leerJ('whatsapp-' + cot.folio + '.json');
      ok(co && co.para.join() === 'avisos@ejemplo.com' && co.asunto.includes(cot.folio) && co.asunto.includes('Ana López') && /Escribirle por WhatsApp/.test(co.html) && co.html.includes('wa.me/526865551234') && co.html.includes('/c/#' + codigo), 'Aviso por correo (sin configurar: a la cuenta que lo manda): folio, cliente, botón para escribirle y enlace a su cotización');
      ok(wa1 && wa1.wa === '6863513988' && wa1.texto.includes(cot.folio) && wa1.texto.includes('686 555 1234') && /68 m²/.test(wa1.texto), 'Aviso por WhatsApp (default 686 351 3988): folio, m² y WhatsApp del cliente');
      const priv0 = await leer(a, 'cotizador_web', codigo);
      ok(priv0.aviso && priv0.aviso.correo === 'ok' && priv0.aviso.whatsapp === 'ok', 'El resultado del aviso queda anotado en la cotización (correo ok, WhatsApp ok)'); }
    const leadC = await leer(a, 'home_leads', priv.leadId);
    ok(leadC.solicitudWeb && leadC.solicitudWeb.tipo === 'contacto', 'Lead: se anota que pidió que lo contacten');

    // ═══ "Ahora no, gracias" ═══
    await p.goto(BASE + '/c/#' + codigo); await p.waitForSelector('#ok:not(.oculto)', { timeout: 20000 }).catch(() => {});
    ok(await p.isVisible('#ahora-no') && !(await p.isVisible('#detiene')), '"Ahora no, gracias" discreto debajo del botón');
    await p.click('#ahora-no'); await p.waitForTimeout(300);
    ok(await p.$$eval('#detiene [data-motivo]', b => b.map(x => x.textContent.trim()).join('|')) === '⏳Es para más adelante|💰Está fuera de mi presupuesto|⚖️Estoy comparando precios|👀Solo quería una idea del costo', '"¿Qué te detiene?" con las 4 opciones');
    const leadDe = () => leer(a, 'home_leads', priv.leadId);
    const esperaLead = async (fn) => { for (let i = 0; i < 30; i++){ const l = await leadDe(); if (fn(l)) return l; await p.waitForTimeout(300); } return leadDe(); };
    const masDias = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
    await p.click('[data-motivo="presupuesto"]');
    const rPres = await p.textContent('#resp');
    const esperado3 = '$' + (cot.granTotal * (1 + 0.0469 * 1.08) / 3).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    ok(/Puedes pagarlo a meses con tarjeta/.test(rPres) && rPres.includes(esperado3) && /12 meses/.test(rPres) && !/sin intereses/i.test(rPres) && /Estoy interesado en el servicio/.test(rPres), 'Presupuesto: pago a 3, 6, 9 y 12 meses con su total (' + esperado3 + '/mes a 3), sin "sin intereses", y el botón de apartar');
    let lA = await esperaLead(l => /presupuesto/.test(l.motivoAhoraNo || ''));
    ok(lA.motivoAhoraNo === 'Está fuera de su presupuesto' && lA.proximoSeguimiento === masDias(7), 'Lead: "Ahora no — fuera de presupuesto" y seguimiento en 7 días');
    await p.screenshot({ path: path.join(OUT, 'cotizador-9-presupuesto.png') });
    await p.click('[data-motivo="comparando"]');
    const rComp = await p.textContent('#resp');
    ok(/Materiales de primera calidad/.test(rComp) && !/alif|poliuretano|easy/i.test(rComp) && /Precio cerrado/.test(rComp) && /Garantía de 12 meses/.test(rComp), 'Comparando: "Materiales de primera calidad", sin nombrar productos');
    await p.click('[data-motivo="despues"]');
    ok(await p.isVisible('#opc-cuando') && (await p.textContent('#resp')).trim() === '', 'Más adelante: pregunta cuándo (1 mes / 3 meses / Yo los busco)');
    await p.click('[data-cuando="1m"]');
    lA = await esperaLead(l => /1 mes/.test(l.motivoAhoraNo || ''));
    ok(/Te escribimos en 1 mes/.test(await p.textContent('#resp')) && lA.proximoSeguimiento === masDias(30), '"Escríbanme en 1 mes": seguimiento en 30 días');
    await p.click('[data-cuando="yo"]');
    lA = await esperaLead(l => /nos busca/.test(l.motivoAhoraNo || ''));
    ok(/cuando la necesites/.test(await p.textContent('#resp')) && lA.proximoSeguimiento === '' && /Ahora no — Es para más adelante \(él \/ ella nos busca\)/.test(lA.notas), '"Yo los busco": sin seguimiento programado (no invasivo)');
    await p.screenshot({ path: path.join(OUT, 'cotizador-9b-despues.png') });
    await p.goto('about:blank');
    { const sinAviso = !fs.readdirSync(process.env.AVISO_PRUEBA_DIR).some(f => /ahorano/.test(f));
      const lineas = (lA.notas.match(new RegExp('\\(' + cot.folio + '\\): Ahora no — ', 'g')) || []).length;
      ok(sinAviso && lineas === 1, '"Ahora no" no manda aviso a ROMSA y deja una sola línea en las notas del lead aunque toque 4 opciones'); }

    // ═══ Editor del cotizador web en el CRM (admin) ═══
    await a.evaluate(() => { selectModule('cotizaciones'); }); await a.waitForTimeout(400);
    await a.click('#cot-subtab-btn-auto'); await a.waitForTimeout(300);
    ok(await a.isVisible('#cw-admin'), 'CRM (admin): aparece "🌐 Cotizador web — página pública"');
    await a.evaluate(() => { document.getElementById('cw-admin').open = true; }); await a.waitForSelector('#cw-panel .cw-op', { timeout: 10000 }).catch(() => {});
    ok(/romsaindustrial-obras\.com\/HOMEbyROMSA-Cotiza/.test(await a.textContent("#cw-panel")) && await a.isVisible('text=📋 Copiar enlace'), 'Editor: enlace para compartir con "Copiar enlace" y "Mandar por WhatsApp"');
    const guardado = () => a.waitForTimeout(300);
    // Texto de la opción 1
    await a.fill(':nth-match(#cw-panel .cw-op, 1) input[placeholder="Texto de la opción"]', 'Solo brillo: mi piso se ve opaco y sin vida');
    await a.dispatchEvent(':nth-match(#cw-panel .cw-op, 1) input[placeholder="Texto de la opción"]', 'change'); await guardado();
    // Foto subida para el DESPUÉS de la opción 1 (imagen generada)
    const png = await a.evaluate(() => { const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const x = c.getContext('2d'); x.fillStyle = '#1E5BA8'; x.fillRect(0, 0, 1600, 1200); x.fillStyle = '#fff'; x.font = 'bold 160px sans-serif'; x.fillText('SUBIDA', 420, 650); return c.toDataURL('image/png').split(',')[1]; });
    await a.setInputFiles(':nth-match(#cw-panel .cw-op, 1) .ca-ad-fotos label:nth-of-type(2) input[type=file]', { name: 'despues.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    await a.waitForFunction(() => _cwConfig && /^u/.test(_cwConfig.opciones[0].despues || ''), null, { timeout: 15000 }).catch(() => {});
    // Antes = foto de la galería f06
    await a.waitForSelector(':nth-match(#cw-panel .cw-op, 1) .ca-ad-fotos label:nth-of-type(1) select', { timeout: 10000 });
    await a.selectOption(':nth-match(#cw-panel .cw-op, 1) .ca-ad-fotos label:nth-of-type(1) select', 'f06'); await a.waitForTimeout(800);
    // Ocultar la opción de concreto
    await a.waitForSelector(':nth-match(#cw-panel .cw-op, 4) .cw-sw input', { timeout: 10000 });
    await a.click(':nth-match(#cw-panel .cw-op, 4) .cw-sw input'); await a.waitForTimeout(800);
    // WhatsApp que recibe a los clientes
    await a.fill('#cw-whatsapp', '686 222 3333'); await a.dispatchEvent('#cw-whatsapp', 'change'); await a.waitForTimeout(600);
    // Avisos: correos y WhatsApp (CallMeBot)
    await a.fill('#cw-aviso-correos', 'ventas@ejemplo.com, gerencia@ejemplo.com'); await a.dispatchEvent('#cw-aviso-correos', 'change'); await a.waitForTimeout(300);
    await a.fill('#cw-aviso-wa', '686 111 2222'); await a.dispatchEvent('#cw-aviso-wa', 'change'); await a.waitForTimeout(300);
    // Prender la agenda
    await a.waitForSelector('#cw-agenda', { timeout: 10000 });
    await a.click('#cw-agenda'); await a.waitForTimeout(600);
    // Nada se guarda hasta "💾 Guardar cambios"
    const antes = await a.evaluate(async () => { const s = await db.collection('cotizador_publico').doc('config').get(); return s.exists; });
    const barra = await a.evaluate(() => ({ txt: document.querySelector('#cw-panel .cw-barra').textContent, on: !document.getElementById('cw-guardar').disabled }));
    ok(!antes && barra.on && /cambios sin guardar/.test(barra.txt), 'Cotizador web: los cambios esperan "💾 Guardar cambios" (aviso "Tienes cambios sin guardar")');
    await a.click('#cw-guardar'); await a.waitForTimeout(1500);
    const conf = await a.evaluate(async () => (await db.collection('cotizador_publico').doc('config').get()).data());
    const avisosConf = await a.evaluate(async () => (await db.collection('crm_config').doc('cotizador_avisos').get()).data());
    ok(avisosConf && avisosConf.correos.join() === 'ventas@ejemplo.com,gerencia@ejemplo.com' && avisosConf.whatsapp === '6861112222', 'Se guardan los avisos: 2 correos y WhatsApp 686 111 2222');
    ok(/Todo guardado/.test(await a.textContent('#cw-panel .cw-barra')) && await a.$eval('#cw-guardar', b => b.disabled), 'Después de guardar: "✓ Todo guardado"');
    const fotoDoc = conf && await a.evaluate(async id => { const s = await db.collection('cotizador_publico_fotos').doc(id).get(); return s.exists ? s.data().img.length : 0; }, conf.opciones[0].despues);
    ok(conf && conf.whatsapp === '6862223333', 'Se guarda el WhatsApp que recibe a los clientes (686 222 3333)');
    ok(conf && conf.agenda === true && conf.opciones[0].titulo === 'Solo brillo: mi piso se ve opaco y sin vida' && conf.opciones[0].antes === 'f06' && /^u/.test(conf.opciones[0].despues) && conf.opciones[3].activo === false, 'Se guarda: texto, foto de galería, foto subida, opción oculta y agenda encendida');
    ok(fotoDoc > 1000 && fotoDoc <= 600000, 'Foto subida reducida a JPEG (' + Math.round(fotoDoc / 1024) + ' KB)');
    await a.screenshot({ path: path.join(OUT, 'cotizador-6-editor.png'), fullPage: false });
    await a.evaluate(() => document.getElementById('cw-admin').scrollIntoView());
    await a.screenshot({ path: path.join(OUT, 'cotizador-6-editor.png') });
    // La página pública lo refleja
    const p2 = await pagina(ctx);
    await p2.goto(BASE + '/cotiza/?flujo=actual'); await p2.waitForSelector('.op', { timeout: 15000 }).catch(() => {}); await p2.waitForTimeout(800);
    const pub = await p2.evaluate(() => ({ n: document.querySelectorAll('.op').length, ids: Array.from(document.querySelectorAll('.op')).map(e => e.dataset.op),
      t1: document.querySelector('.op').textContent, srcs: Array.from(document.querySelectorAll('.op[data-op="brillo"] img')).map(i => i.getAttribute('src').slice(0, 40)) }));
    ok(pub.n === 3 && !pub.ids.includes('grind-seal') && /mi piso se ve opaco y sin vida/.test(pub.t1), 'Página pública: 3 opciones (concreto oculta) y el texto nuevo');
    ok(pub.srcs.length === 2 && /f06\.jpg/.test(pub.srcs[0]) && /^data:image\/jpeg;base64,/.test(pub.srcs[1]), 'Página pública: antes de la galería y después subido desde el CRM');
    await p2.screenshot({ path: path.join(OUT, 'cotizador-7-editado.png'), fullPage: false });
    await p2.close();

    // ═══ Agenda encendida: Quiero continuar → visita técnica ═══
    await p.goto(BASE + '/c/#' + codigo); await p.waitForSelector('#ok:not(.oculto)', { timeout: 20000 }).catch(() => {});
    ok(/Estoy interesado en el servicio/.test(await p.textContent('#cta')) && (await p.textContent('#cta .sub')) === 'Apartar fecha - Visita técnica sin costo', 'Agenda encendida: mismo botón ("Apartar fecha - Visita técnica sin costo")');
    await p.click('#cta'); await p.waitForTimeout(400);
    ok(await p.isVisible('#seguir'), 'Abre "¿Cómo quieres continuar?"');
    await p.click('#seguir-enviar'); ok(/Elige una opción/.test(await p.textContent('#seguir-error')), 'Sin opción: lo pide');
    await p.click('[data-tipo="visita"]');
    const dia = await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 2); if (d.getDay() === 0) d.setDate(d.getDate() + 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); });
    await p.fill('#dia', dia);
    await p.click('#seguir-enviar'); ok(/Elige un horario/.test(await p.textContent('#seguir-error')), 'Sin horario: lo pide');
    await p.click('[data-franja="tarde"]');
    await p.screenshot({ path: path.join(OUT, 'cotizador-4-continuar.png'), fullPage: false });
    WA.length = 0;
    await p.click('#seguir-enviar');
    await p.waitForURL(/wa\.me/, { timeout: 20000 }).catch(() => {});
    const wa = decodeURIComponent((WA[0] || '').split('text=')[1] || '');
    ok(/^https:\/\/wa\.me\/526862223333\?text=/.test(WA[0] || '') && wa.includes(cot.folio) && /Ana López/.test(wa) && /Av\. Reforma 123/.test(wa) && /visita técnica sin costo el .+ por la tarde \(3 a 6\)/.test(wa) && /68 m²/.test(wa), 'Abre WhatsApp del número elegido en el CRM (686 222 3333) con folio, datos, día y horario');
    console.log('   Mensaje:', wa.replace(/\n/g, ' ⏎ '));
    const lead2 = await leer(a, 'home_leads', priv.leadId);
    ok(lead2.solicitudWeb && lead2.solicitudWeb.tipo === 'visita' && lead2.solicitudWeb.dia === dia && /Tarde/.test(lead2.solicitudWeb.franja) && new RegExp('Pidió visita técnica para el ' + dia).test(lead2.notas), 'Lead: se anota la visita pedida (' + dia + ', tarde)');

    // "Prefiero que me contacte un asesor"
    await p.goto(BASE + '/c/#' + codigo); await p.waitForSelector('#ok:not(.oculto)', { timeout: 20000 }).catch(() => {});
    await p.click('#cta2'); await p.click('[data-tipo="contacto"]'); WA.length = 0; await p.click('#seguir-enviar');
    await p.waitForURL(/wa\.me/, { timeout: 20000 }).catch(() => {});
    ok(/Qué días tienen disponibles/.test(decodeURIComponent(WA[0] || '')), 'Opción "Prefiero que me contacte un asesor" → WhatsApp pidiendo fechas');
    const lead3 = await leer(a, 'home_leads', priv.leadId);
    ok(lead3.interesWeb && lead3.interesWeb.clave === 'interesado', 'Lead: interés "🔥 Interesado" al picar ESTOY INTERESADO');
    ok(lead3.solicitudWeb.tipo === 'contacto' && /pidió que lo contacte un asesor/.test(lead3.notas), 'Lead: se anota que prefiere que lo contacten');

    // ═══ Leads HOME en el CRM ═══
    await a.evaluate(() => selectModule('leadshome')); await a.waitForTimeout(1500);
    const enCrm = await a.evaluate(id => { const l = (_lhLeads || []).find(x => x.id === id); return { l: !!l, html: document.body.innerText.includes('Ana López') }; }, priv.leadId);
    ok(enCrm.l && enCrm.html, 'Leads HOME (CRM): aparece el lead de Ana López');
    await a.evaluate(id => lhAbrirDetalle(id), priv.leadId); await a.waitForTimeout(400);
    const det = await a.evaluate(() => document.getElementById('lh-detalle') ? document.getElementById('lh-detalle').innerText : '');
    ok(/Cotizador web/.test(det) && det.includes(cot.folio), 'Detalle del lead: canal "Cotizador web" y la cotización ' + cot.folio);
    ok(/68 m²/.test(det) && /Ahora no: Es para más adelante/.test(det) && await a.$eval('#lh-d-promos', c => c.checked), 'Detalle del lead: m², total, "Ahora no" y casilla de promociones');
    await a.evaluate(() => document.getElementById('lh-detalle')?.remove());
    await a.evaluate(() => lhSetVista('tabla')); await a.waitForTimeout(400);
    const filaT = await a.evaluate(id => { const tr = document.querySelector('.lh-tabla tr[data-lh-id="' + id + '"]'); return tr ? tr.innerText : ''; }, priv.leadId);
    ok(/Av\. Reforma 123/.test(filaT) && /68 m²/.test(filaT) && /✓ Sí/.test(filaT), 'Tabla de Leads HOME: dirección, m² · total y promociones');
    ok(/🔥 Interesado/.test(filaT), 'Tabla de Leads HOME: columna Interés con "🔥 Interesado"');
    { const enc = await a.evaluate(() => Array.from(document.querySelectorAll('.lh-tabla thead th')).map(t => t.textContent.trim()));
      ok(enc.join('|') === '|Nombre|Teléfono|Dirección|Canal|Origen|Servicio|m² · Total|Interés|Etapa|Contacto|Seguimiento|Promos|' && /anuncio_trafico/.test(filaT) && /promo_dic/.test(filaT), 'Tabla: columna "Origen" (después de Canal) con anuncio_trafico y su campaña ' + enc.join('|')); }
    await a.click('#lh-f-origen .lh-multi-btn');
    const opsOrigen = await a.evaluate(() => Array.from(document.querySelectorAll('#lh-f-origen input')).map(i => i.value));
    await a.click('#lh-f-origen input[value="anuncio_trafico"]'); await a.waitForTimeout(200);
    const conOrigen = await a.evaluate(id => ({ esta: !!document.querySelector('.lh-tabla tr[data-lh-id="' + id + '"]'), todas: Array.from(document.querySelectorAll('.lh-tabla tbody tr')).every(tr => /anuncio_trafico/.test(tr.innerText)) }), priv.leadId);
    await a.click('#lh-f-origen input[value="anuncio_trafico"]'); await a.click('#lh-f-origen input[value="__sin"]'); await a.waitForTimeout(200);
    const sinOrigen = await a.evaluate(id => ({ esta: !!document.querySelector('.lh-tabla tr[data-lh-id="' + id + '"]'), filas: document.querySelectorAll('.lh-tabla tbody tr').length }), priv.leadId);
    ok(opsOrigen.includes('anuncio_trafico') && opsOrigen.includes('__sin') && conOrigen.esta && conOrigen.todas && !sinOrigen.esta && sinOrigen.filas > 0, 'Filtro "Origen": con anuncio_trafico aparece Ana (y solo leads de ese origen); con "Sin origen" no');
    // Solo con el filtro Origen: resumen "N de M leads" y el Excel trae Origen y Campaña (solo esos leads)
    await a.evaluate(() => { lhSetFiltro('origen', ['anuncio_trafico']); lhMultiCerrar(); }); await a.waitForTimeout(300);
    const resOrigen = await a.evaluate(() => (document.querySelector('.lh-resumen-filtro') || {}).innerText || '');
    const btnOrigen = await a.evaluate(() => document.querySelector('#lh-f-origen .lh-multi-btn').innerText.trim());
    { const [dl] = await Promise.all([a.waitForEvent('download', { timeout: 10000 }), a.click('#lh-exportar')]);
      const lineas = fs.readFileSync(await dl.path(), 'utf8').replace(/^\uFEFF/, '').split('\r\n');
      const enc = lineas[0].split(','), iO = enc.indexOf('Origen'), iC = enc.indexOf('Campaña');
      // CSV con comillas (la dirección lleva comas)
      const celdas = f => { const out = []; let cur = '', q = false; for (let i = 0; i < f.length; i++){ const ch = f[i];
        if (q){ if (ch === '"' && f[i + 1] === '"'){ cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
        else if (ch === '"') q = true; else if (ch === ','){ out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out; };
      const filas = lineas.slice(1).filter(Boolean).map(celdas);
      ok(enc.slice(0, 9).join(',') === 'Nombre,Teléfono,WhatsApp,Dirección,Canal,Origen,Campaña,Servicio,Sistema cotizado' && filas.length >= 1 && filas.every(f => f[iO] === 'anuncio_trafico') && filas.some(f => f[iC] === 'promo_dic'),
        'Exportar a Excel con el filtro Origen: columnas Origen y Campaña después de Canal, y solo los leads de anuncio_trafico (' + filas.length + ')'); }
    ok(/de \d+ leads/.test(resOrigen) && btnOrigen === 'anuncio_trafico', 'Solo con el filtro Origen: el botón dice "anuncio_trafico" y aparece "N de M leads · Limpiar filtros"');
    await a.evaluate(() => { lhSetFiltro('origen', []); lhMultiCerrar(); }); await a.waitForTimeout(200);
    await a.click('#lh-f-interes .lh-multi-btn'); await a.click('#lh-f-interes input[value="solo"]'); await a.waitForTimeout(200);
    const conSolo = await a.evaluate(id => !!document.querySelector('.lh-tabla tr[data-lh-id="' + id + '"]'), priv.leadId);
    await a.click('#lh-f-interes input[value="solo"]'); await a.click('#lh-f-interes input[value="interesado"]'); await a.waitForTimeout(200);
    const conInt = await a.evaluate(id => !!document.querySelector('.lh-tabla tr[data-lh-id="' + id + '"]'), priv.leadId);
    ok(!conSolo && conInt, 'Filtro "Interés": con "🔥 Interesado" aparece; con "Solo cotizó" no');
    await a.screenshot({ path: path.join(OUT, 'cotizador-10b-interes.png') });
    await a.evaluate(() => { lhSetFiltro('interes', []); lhMultiCerrar(); });
    await a.screenshot({ path: path.join(OUT, 'cotizador-10-tabla.png') });
    const [descarga] = await Promise.all([a.waitForEvent('download', { timeout: 10000 }), a.click('#lh-exportar')]);
    const csv = fs.readFileSync(await descarga.path(), 'utf8');
    ok(csv.charCodeAt(0) === 0xFEFF && /^\uFEFFNombre,Teléfono,WhatsApp,Dirección/.test(csv) && /Ana López,686 555 1234,https:\/\/wa\.me\/526865551234,"?Av\. Reforma 123, Col\. Centro"?/.test(csv) && /,Promociones,/.test(csv) && /,Aceptó,/.test(csv) && /,Interés,/.test(csv) && /,Interesado,/.test(csv) && /\.csv$/.test(descarga.suggestedFilename()), '"⬇️ Exportar a Excel": CSV con nombre, teléfono, WhatsApp, dirección, m², total y promociones (' + descarga.suggestedFilename() + ')');
    await a.screenshot({ path: path.join(OUT, 'cotizador-5-lead.png') });
    await a.evaluate(() => document.getElementById('lh-detalle')?.remove());

    // ═══ 📸 Antes / Después: subir foto desde el CRM ═══
    await a.evaluate(() => { selectModule('cotizaciones'); }); await a.waitForTimeout(300);
    await a.click('#cot-subtab-btn-auto'); await a.waitForTimeout(300);
    await a.evaluate(() => { document.getElementById('ca-ad-admin').open = true; }); await a.waitForSelector('#ca-ad-pares .ca-ad-par', { timeout: 10000 }).catch(() => {});
    ok(await a.$$eval('#ca-ad-pares .ca-ad-par', els => els.length > 0 && els.every(e => e.querySelectorAll('.cw-subir input[type=file]').length === 2)), 'Antes / Después (CRM): cada par trae "📷 Subir foto" en ANTES y en DESPUÉS');
    const png2 = await a.evaluate(() => { const c = document.createElement('canvas'); c.width = 1200; c.height = 1500; const x = c.getContext('2d'); x.fillStyle = '#C36F4A'; x.fillRect(0, 0, 1200, 1500); x.fillStyle = '#fff'; x.font = 'bold 140px sans-serif'; x.fillText('ANTES', 360, 760); return c.toDataURL('image/png').split(',')[1]; });
    await a.setInputFiles(':nth-match(#ca-ad-pares .ca-ad-par, 1) label:nth-of-type(1) input[type=file]', { name: 'antes.png', mimeType: 'image/png', buffer: Buffer.from(png2, 'base64') });
    await a.waitForFunction(() => _adConfig && /^u/.test(_adConfig.pares[0].antes || ''), null, { timeout: 15000 }).catch(() => {});
    await a.waitForTimeout(500);
    const adAntes = await a.evaluate(async () => { const s = await db.collection('crm_config').doc('home_antes_despues').get(); return s.exists; });
    ok(!adAntes && await a.$eval('#ad-guardar', b => !b.disabled), 'Antes / Después: la foto queda en pantalla hasta "💾 Guardar cambios"');
    await a.click('#ad-guardar'); await a.waitForTimeout(1500);
    const adConf = await a.evaluate(async () => (await db.collection('crm_config').doc('home_antes_despues').get()).data());
    ok(adConf && /^u/.test(adConf.pares[0].antes) && (adConf.fotos || []).some(f => f.id === adConf.pares[0].antes), 'Antes / Después: la foto subida queda en el par y en la biblioteca de fotos');
    ok(await a.evaluate(() => /^data:image\/jpeg/.test((document.querySelector('#ca-ad-pares .ca-ad-par .ca-ad-fotos label img') || {}).src || '')), 'Antes / Después: se ve la miniatura de la foto subida');
    await a.setViewportSize({ width: 430, height: 900 }); await a.waitForTimeout(300); await a.locator(':nth-match(#ca-ad-pares .ca-ad-par, 1)').screenshot({ path: path.join(OUT, 'cotizador-8-ad-subida.png') }); await a.setViewportSize({ width: 1280, height: 900 });
    const enCw = await a.evaluate(async () => { await cwRenderAdmin(); return Array.from(document.querySelectorAll('#cw-panel select option')).some(o => /^u/.test(o.value) && /antes/i.test(o.textContent)); });
    ok(enCw, 'La foto subida en Antes / Después también se puede elegir en el Cotizador web');

    // ═══ Mismo teléfono → mismo lead; otro sistema ═══
    await limpiarLimites();
    const llamar = (fn, d) => p.evaluate(async ([fn, d]) => { try{ const r = await firebase.app().functions('us-central1').httpsCallable(fn)(d); return { ok: true, d: r.data }; }catch(e){ return { ok: false, code: e.code, msg: e.message }; } }, [fn, d]);
    await p.goto(BASE + '/cotiza/?flujo=actual'); await p.waitForTimeout(600);
    const r2 = await llamar('cotizadorHomeCrear', { opcion: 'grind-seal', nombre: 'Ana López', direccion: 'Av. Reforma 123', telefono: '+52 686 555 1234', m2: 30 });
    const priv2 = r2.ok && await leer(a, 'cotizador_web', r2.d.codigo);
    const lead4 = await leer(a, 'home_leads', priv.leadId);
    ok(r2.ok && priv2.leadId === priv.leadId && lead4.cotizacionFolio === r2.d.cot.folio && (lead4.notas.match(/Cotizador web: HOME-/g) || []).length === 2, 'Mismo WhatsApp (+52…): actualiza el mismo lead, no crea otro');
    ok(r2.ok && r2.d.cot.partidas[0].servicio === 'Sistema Grind and Seal - Brillo' && r2.d.cot.partidas[0].qty === 30, 'Opción concreto → Sistema Grind and Seal - Brillo');
    const pq = await llamar('cotizadorHomeCrear', { accion: 'pequeno', opcion: 'color', nombre: 'Ana López', direccion: 'Av. Reforma 123', telefono: '6865551234', m2: 5 });
    const lpq = await leer(a, 'home_leads', priv.leadId);
    ok(pq.ok && lpq.m2 === 30 && lpq.totalWeb === r2.d.cot.granTotal && /5 m² \(menos de 10/.test(lpq.notas), 'Un "menos de 10 m²" después de cotizar no borra los datos de su cotización (queda en notas)');
    { const dir = process.env.AVISO_PRUEBA_DIR; const leerJ = f => { try{ return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); }catch(e){ return null; } };
      const co = leerJ('correo-' + (r2.ok && r2.d.cot.folio) + '.json'), w = leerJ('whatsapp-' + (r2.ok && r2.d.cot.folio) + '.json');
      ok(co && co.para.join() === 'ventas@ejemplo.com,gerencia@ejemplo.com' && w && w.wa === '6861112222' && /Ya estaba en Leads HOME/.test(co.texto), 'Avisos con lo configurado en el CRM: 2 correos y WhatsApp 686 111 2222 (y dice que ya estaba en Leads HOME)'); }
    const enl2 = r2.ok && await leer(a, 'enlaces_cotizacion', r2.d.codigo);
    ok(enl2 && enl2.antesDespues[0] && /^u/.test(enl2.antesDespues[0].antes) && /f02\.jpg$/.test(enl2.antesDespues[0].despues), 'Cotización web nueva: su antes / después lleva la foto subida');
    const ctx3 = await contexto(b, true); const p3 = await pagina(ctx3); p3.consola = []; p3.on('console', m => p3.consola.push(m.type() + ': ' + m.text().slice(0, 150))); p3.on('response', r => { if (r.status() >= 500) p3.consola.push('HTTP ' + r.status() + ' ' + r.url().slice(0, 160)); });
    await p3.goto(BASE + '/c/#' + r2.d.codigo); await p3.waitForSelector('#ok:not(.oculto)', { timeout: 20000 }).catch(() => {});
    await p3.waitForFunction(() => { const i = document.querySelector('#ad-items .ad-item img'); return i && /^data:image\/jpeg/.test(i.src); }, null, { timeout: 25000 }).catch(() => {});
    ok(await p3.evaluate(() => { const i = document.querySelector('#ad-items .ad-item img'); return !!i && /^data:image\/jpeg/.test(i.src); }), 'Página /c/ del cliente: muestra la foto subida en el ANTES');
    if (!R[R.length - 1].startsWith('PASS')) console.log('   DEBUG lectura directa:', await p3.evaluate(async id => { const t = performance.now(); try{ const s = await Promise.race([firebase.app().firestore().collection('cotizador_publico_fotos').doc(id).get(), new Promise((_, r) => setTimeout(() => r(new Error('timeout 20s')), 20000))]); return 'existe=' + s.exists + ' largo=' + ((s.data() || {}).img || '').length + ' en ' + Math.round(performance.now() - t) + ' ms'; }catch(e){ return 'error ' + (e.code || '') + ' ' + e.message; } }, enl2.antesDespues[0].antes));
    if (!R[R.length - 1].startsWith('PASS')) console.log('   DEBUG /c/:', JSON.stringify(await p3.evaluate(() => Array.from(document.querySelectorAll('#ad-items .ad-item')).slice(0, 2).map(it => Array.from(it.querySelectorAll('img')).map(i => (i.getAttribute('src') || 'SIN-SRC').slice(0, 40))))), p3.errs, p3.consola);
    await p3.close(); await ctx3.close();
    ok(r2.ok && !('costeoIdOrigen' in r2.d.cot) && !JSON.stringify(r2.d).includes('costoUnit') && !JSON.stringify(r2.d).includes('utilidad'), 'La respuesta al navegador no trae costos ni utilidad');
    // Las 4 opciones
    const sistemas = {};
    for (const op of ['brillo', 'color']) { const r = await llamar('cotizadorHomeCrear', { opcion: op, nombre: 'Prueba ' + op, direccion: 'Calle 2', telefono: '6860000' + (op === 'brillo' ? '001' : '002'), m2: 20 }); sistemas[op] = r.ok && r.d.cot.partidas[0].servicio; }
    ok(sistemas.brillo === 'Renovación de brillo - Poliuretano clear' && sistemas.color === 'Renovación de Piso Estampado - Color de elección', 'Opciones brillo y color → ' + sistemas.brillo + ' / ' + sistemas.color);

    // ═══ Protecciones ═══
    await limpiarLimites();
    const xss = await llamar('cotizadorHomeCrear', { opcion: 'color', nombre: '<img src=x onerror=alert(1)>Juan', direccion: 'Calle "3" <b>', telefono: '6861230000', m2: 12 });
    ok(xss.ok && !/[<>"]/.test(xss.d.cot.atencion + xss.d.cot.proyecto), 'Texto del cliente sin HTML: "' + (xss.ok ? xss.d.cot.atencion : xss.msg) + '"');
    const trampa = await llamar('cotizadorHomeCrear', { opcion: 'color', nombre: 'Bot', direccion: 'Calle 3', telefono: '6861230000', m2: 12, sitio: 'http://spam' });
    ok(!trampa.ok && /invalid-argument/.test(trampa.code), 'Campo trampa lleno (bot): rechazado');
    const malos = await Promise.all([
      llamar('cotizadorHomeCrear', { opcion: 'otra', nombre: 'Ana', direccion: 'Calle 3', telefono: '6861230000', m2: 12 }),
      llamar('cotizadorHomeCrear', { opcion: 'color', nombre: 'Ana', direccion: 'Calle 3', telefono: '12345', m2: 12 }),
      llamar('cotizadorHomeCrear', { opcion: 'color', nombre: 'Ana', direccion: 'Calle 3', telefono: '6861230000', m2: 9.5 }),
      llamar('cotizadorHomeCrear', { opcion: 'color', nombre: 'Ana', direccion: 'Calle 3', telefono: '6861230000', m2: 501 })]);
    ok(malos.every(r => !r.ok && /invalid-argument/.test(r.code)), 'Opción inexistente, teléfono corto, 9.5 m² y 501 m²: rechazados (' + malos.map(r => r.msg).join(' | ').slice(0, 120) + ')');
    // Token del PDF: un solo uso, solo PDF
    const re = await llamar('cotizadorHomePdf', { codigo: r2.d.codigo, token: 'falso', pdf: 'JVBERi0=' });
    ok(!re.ok && /permission-denied/.test(re.code), 'Guardar PDF con token falso: rechazado');
    const noPdf = await llamar('cotizadorHomePdf', { codigo: r2.d.codigo, token: r2.d.token, pdf: Buffer.from('<html>' + 'x'.repeat(3000)).toString('base64') });
    ok(!noPdf.ok && /invalid-argument/.test(noPdf.code), 'Guardar algo que no es PDF: rechazado');
    const hojaFalsa = await llamar('cotizadorHomeCrear', { accion: 'hojas', codigo: r2.d.codigo, token: 'falso', paginas: ['data:image/jpeg;base64,/9j/'] });
    ok(!hojaFalsa.ok && /permission-denied/.test(hojaFalsa.code), 'Hojas con token falso: rechazadas');
    const hojaMala = await llamar('cotizadorHomeCrear', { accion: 'hojas', codigo: r2.d.codigo, token: r2.d.token, paginas: ['data:image/jpeg;base64,' + Buffer.from('no es jpeg').toString('base64')] });
    ok(!hojaMala.ok && /invalid-argument/.test(hojaMala.code), 'Hojas que no son JPEG: rechazadas');
    const ping = await llamar('cotizadorHomeCrear', { accion: 'ping' });
    ok(ping.ok && ping.d.ok === true, 'Despertar la función ("ping") no crea nada');
    // Tamaño aproximado (sin medidas): misma cotización, marcada como aproximada
    await limpiarLimites();
    const ap = await llamar('cotizadorHomeCrear', { opcion: 'color', nombre: 'Luis Aprox', direccion: 'Calle Pino 7, Col. Bosque', telefono: '6864440001', m2: 30, aprox: 'cochera2' });
    const apMal = await llamar('cotizadorHomeCrear', { opcion: 'color', nombre: 'Rosa Medida', direccion: 'Calle Roble 9', telefono: '6864440002', m2: 22, aprox: 'cochera1' });
    ok(ap.ok && apMal.ok, 'Cotizaciones con tamaño aproximado se generan');
    if (ap.ok && apMal.ok) {
      const apEnl = await leer(a, 'enlaces_cotizacion', ap.d.codigo), apMalEnl = await leer(a, 'enlaces_cotizacion', apMal.d.codigo);
      const apLead = (await a.evaluate(async () => (await db.collection('home_leads').where('telefono', '==', '6864440001').get()).docs.map(d => d.data())))[0];
      ok(/^Medida aproximada \(Cochera de 2 autos, 30 m²\)\. Precio sujeto a confirmación en visita técnica \(medidas,/.test(ap.d.cot.nota) && apEnl.medidaAprox === 'Cochera de 2 autos', 'Aproximada: nota del PDF "Medida aproximada (Cochera de 2 autos, 30 m²)…" y el enlace lo sabe');
      ok(apLead && apLead.origenTrafico === '' && apLead.utm_campaign === '', 'Sin parámetros en el enlace: origen y campaña quedan vacíos');
      // Lead que ya existía: el origen se llena solo si no tenía; no se sobreescribe
      await limpiarLimites();
      await llamar('cotizadorHomeCrear', { accion: 'pequeno', opcion: 'color', nombre: 'Luis Aprox', direccion: 'Calle Pino 7, Col. Bosque', telefono: '6864440001', m2: 5, origenTrafico: 'post<organico>', utmCampaign: 'dic' });
      await llamar('cotizadorHomeCrear', { accion: 'pequeno', opcion: 'color', nombre: 'Luis Aprox', direccion: 'Calle Pino 7, Col. Bosque', telefono: '6864440001', m2: 6, origenTrafico: 'otro_anuncio' });
      const apLead2 = (await a.evaluate(async () => (await db.collection('home_leads').where('telefono', '==', '6864440001').get()).docs.map(d => d.data())))[0];
      ok(apLead2 && apLead2.origenTrafico === 'postorganico' && apLead2.utm_campaign === 'dic', 'Lead existente sin origen: se llena (limpio de símbolos); otro origen después no lo sobreescribe (' + (apLead2 && apLead2.origenTrafico) + ')');
      ok(apLead && apLead.medidaAprox === 'Cochera de 2 autos' && /30 m² \(aprox\.: Cochera de 2 autos\)/.test(apLead.notas) && apLead.interesWeb.clave === 'solo', 'Aproximada: queda en el lead (medida aproximada, nota, "Solo cotizó")');
      ok(!apMalEnl.medidaAprox && apMal.d.cot.nota === 'Precio sujeto a confirmación en visita técnica (reparaciones o preparación especial)', 'Tamaño que no coincide con los m² (22 con "Cochera de 1 auto"): se cotiza normal, no aproximada');
      { const co = (() => { try{ return JSON.parse(fs.readFileSync(path.join(process.env.AVISO_PRUEBA_DIR, 'correo-' + ap.d.cot.folio + '.json'), 'utf8')); }catch(e){ return null; } })();
        ok(co && /aprox\.: Cochera de 2 autos/.test(co.texto), 'Aproximada: el aviso a ROMSA dice que la medida es aproximada'); }
      const c4 = await contexto(b, true); const r4 = await pagina(c4);
      await r4.goto(BASE + '/c/#' + ap.d.codigo); await r4.waitForSelector('#ok:not(.oculto)', { timeout: 20000 }).catch(() => {});
      const m2txt = await r4.textContent('#m2').catch(() => '');
      ok(/^≈ 30 m²Medida aproximada \(Cochera de 2 autos\) · se confirma en la visita$/.test(m2txt.trim()), '/c/: "≈ 30 m²" con "Medida aproximada (Cochera de 2 autos) · se confirma en la visita"');
      await r4.screenshot({ path: path.join(OUT, 'c-aproximada.png') });
      await c4.close();
    }
    const reuso = await llamar('cotizadorHomePdf', { codigo, token: 'cualquiera', pdf: 'JVBERi0=' });
    ok(!reuso.ok && /permission-denied/.test(reuso.code), 'PDF ya guardado: no se puede reemplazar');
    // Agenda: domingo y día pasado
    const dom = await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7)); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); });
    const ag1 = await llamar('cotizadorHomeAgendar', { codigo, tipo: 'visita', dia: dom, franja: 'manana' });
    const ag2 = await llamar('cotizadorHomeAgendar', { codigo, tipo: 'visita', dia: '2020-01-01', franja: 'manana' });
    const ag3 = await llamar('cotizadorHomeAgendar', { codigo: 'HOME-00000000-000-ZZZZ', tipo: 'contacto' });
    ok(!ag1.ok && !ag2.ok && !ag3.ok && /not-found/.test(ag3.code), 'Agenda: domingo, día pasado y código inexistente rechazados');
    // Límite por IP: 6 por hora
    await limpiarLimites();
    const serie = [];
    for (let i = 0; i < 7; i++) serie.push(await llamar('cotizadorHomeCrear', { opcion: 'color', nombre: 'Serie ' + i, direccion: 'Calle 4', telefono: '686999000' + i, m2: 10 }));
    ok(serie.slice(0, 6).every(r => r.ok) && !serie[6].ok && /resource-exhausted/.test(serie[6].code), 'Límite: 6 cotizaciones por hora desde la misma conexión; la 7.ª se rechaza ("' + (serie[6].msg || '') + '")');

    // ═══ Cotización automática del CRM: "Estoy interesado en el servicio" y "Ahora no" en /c/ ═══
    const crm = await a.evaluate(async () => { const c = (await db.collection('cotizaciones').doc(_cotAutoUltimo.cot.id).get()).data(); return { codigo: _cotAutoUltimo.codigo || c.enlaceCodigo || '', cotId: _cotAutoUltimo.cot.id, folio: c.folio }; });
    ok(!!crm.codigo, 'CRM: la cotización automática tiene su enlace /c/#' + crm.codigo);
    const leadCrm = await a.evaluate(async () => {
      await db.collection('cotizador_publico').doc('config').set({ agenda: false }, { merge: true });
      // La Cotización automática del CRM ya creó (o vinculó) el lead de este cliente
      const q = await db.collection('home_leads').where('telefono', 'in', ['6861112233', '526861112233']).get();
      if (q.size !== 1) return '';
      await q.docs[0].ref.update({ notas: 'Nota previa' });
      return q.docs[0].id;
    });
    ok(!!leadCrm, 'La Cotización automática del CRM creó sola el lead de su cliente (un solo lead con ese teléfono)');
    const c3 = await contexto(b, true); const r3 = await pagina(c3);
    const abrirCrm = async () => { await r3.goto('about:blank'); await r3.goto(BASE + '/c/#' + crm.codigo); await r3.waitForSelector('#ok:not(.oculto)', { timeout: 20000 }).catch(() => {}); await r3.waitForSelector('#cta', { state: 'visible', timeout: 8000 }).catch(() => {}); };
    await abrirCrm();
    const vis = await r3.evaluate(() => { const v = id => { const e = document.getElementById(id); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none'; };
      return { cta: v('cta'), ahora: v('ahora-no'), nota: v('nota-cta'), detiene: v('detiene'), seguir: v('seguir'), preg: v('btn-pregunta'), cuando: v('opc-cuando'), err: v('seguir-error'), txtNota: document.getElementById('nota').textContent }; });
    ok(vis.cta && vis.ahora && vis.nota && !vis.preg, 'CRM · /c/: se ven "Estoy interesado en el servicio" y "Ahora no, gracias" ' + JSON.stringify(vis));
    ok(!vis.detiene && !vis.seguir && !vis.cuando && !vis.err, 'CRM · /c/: lo que debe estar oculto de verdad no se ve (opciones de "Ahora no", agenda y errores)');
    ok(/^Precio cerrado/.test(vis.txtNota), 'CRM · /c/: conserva la nota "Precio cerrado" (no la del cotizador web)');
    await r3.screenshot({ path: path.join(OUT, 'c-crm-botones.png'), fullPage: true });
    // Aviso flotante "Desliza para ver tu cotización": se ve al abrir y no tapa el botón verde
    await r3.evaluate(() => window.scrollTo(0, 0));
    await abrirCrm(); await r3.waitForSelector('#flecha-hojas', { state: 'visible', timeout: 5000 }).catch(() => {});
    const fl = await r3.evaluate(() => { const f = document.getElementById('flecha-hojas'); if(!f) return null; const a = f.getBoundingClientRect(), c = document.getElementById('cta').getBoundingClientRect();
      return { txt: f.textContent.trim(), tapa: a.top < c.bottom && a.bottom > c.top, abajo: a.bottom > innerHeight - 40 }; });
    ok(fl && fl.txt === 'Desliza para ver tu cotización' && !fl.tapa && fl.abajo, 'Aviso flotante "Desliza para ver tu cotización" abajo de la pantalla, sin tapar el botón verde');
    await r3.screenshot({ path: path.join(OUT, 'c-flecha.png') });
    await r3.click('#flecha-hojas');
    await r3.waitForTimeout(1200);
    const tras = await r3.evaluate(() => ({ y: scrollY, hojas: Math.round(document.getElementById('hojas').getBoundingClientRect().top), flecha: !!document.getElementById('flecha-hojas') }));
    ok(!tras.flecha && tras.y > 300 && Math.abs(tras.hojas) < 80, 'Al tocar el aviso: baja a las hojas de la cotización y el aviso se quita (' + JSON.stringify(tras) + ')');
    await abrirCrm(); await r3.waitForSelector('#flecha-hojas', { state: 'visible', timeout: 5000 }).catch(() => {});
    await r3.evaluate(() => window.scrollBy(0, 250)); await r3.waitForTimeout(500);
    ok(!(await r3.$('#flecha-hojas')), 'Si el cliente baja por su cuenta, el aviso se quita');
    { const c5 = await contexto(b, true); const r5 = await c5.newPage(); await r5.setViewportSize({ width: 375, height: 667 });
      await r5.goto(BASE + '/c/#' + crm.codigo); await r5.waitForSelector('#ok:not(.oculto)', { timeout: 20000 }).catch(() => {}); await r5.waitForTimeout(2000);
      const chico = await r5.evaluate(() => { const c = document.getElementById('cta').getBoundingClientRect(); return { flecha: !!document.getElementById('flecha-hojas'), ctaAbajo: c.bottom > innerHeight - 76 && c.top < innerHeight }; });
      ok(!chico.ctaAbajo || !chico.flecha, 'Celular chico (375 × 667): si el aviso taparía el botón verde, no sale ' + JSON.stringify(chico));
      await c5.close(); }
    // Apartar mi fecha → WhatsApp configurado en el CRM + nota en la cotización y en el lead
    const nWa = WA.length;
    await r3.click('#cta');
    for (let i = 0; i < 40 && WA.length === nWa; i++) await r3.waitForTimeout(250);
    const waCrm = decodeURIComponent(WA[WA.length - 1] || '');
    ok(WA.length > nWa && /^https:\/\/wa\.me\/526862223333\?/.test(WA[WA.length - 1]) && waCrm.includes(crm.folio) && /Quiero apartar mi fecha/.test(waCrm) && /Cliente CRM/.test(waCrm), 'CRM · "Estoy interesado en el servicio": abre WhatsApp al número del CRM (686 222 3333) con folio y datos');
    const cotC1 = await leer(a, 'cotizaciones', crm.cotId), leadC1 = await leer(a, 'home_leads', leadCrm);
    const nApartar = (cotC1.notasSeguimiento || []).filter(n => n.autor === 'Cotizador web' && /apartar fecha/.test(n.texto));
    ok(nApartar.length === 1 && nApartar[0].ts > 0 && nApartar[0].id, 'CRM · "Estoy interesado en el servicio": queda en las notas de seguimiento de la cotización ("' + (nApartar[0] || {}).texto + '")');
    ok(leadC1.notas.startsWith('Nota previa\n') && leadC1.notas.includes('(' + crm.folio + '): Quiere apartar fecha') && leadC1.solicitudWeb && leadC1.solicitudWeb.folio === crm.folio, 'CRM · "Estoy interesado en el servicio": queda en las notas del lead con el mismo teléfono (sin borrar la nota previa)');
    // Ahora no → opciones, respuesta y notas (una sola por cotización)
    await abrirCrm();
    await r3.click('#ahora-no'); await r3.waitForTimeout(300);
    ok(await r3.isVisible('#detiene'), 'CRM · "Ahora no, gracias": abre las opciones');
    await r3.click('[data-motivo="presupuesto"]'); await r3.waitForTimeout(300);
    ok(/12 meses/.test(await r3.textContent('#resp')), 'CRM · "Fuera de presupuesto": muestra pago a meses');
    await r3.waitForTimeout(2500);
    await r3.click('[data-motivo="despues"]'); await r3.waitForTimeout(200);
    ok(await r3.isVisible('#opc-cuando'), 'CRM · "Es para más adelante": pregunta cuándo');
    await r3.click('[data-cuando="1m"]');
    let cotC2, leadC2;
    for (let i = 0; i < 40; i++) { await r3.waitForTimeout(250); cotC2 = await leer(a, 'cotizaciones', crm.cotId); if ((cotC2.notasSeguimiento || []).some(n => /1 mes/.test(n.texto))) break; }
    leadC2 = await leer(a, 'home_leads', leadCrm);
    const nNo = (cotC2.notasSeguimiento || []).filter(n => /Ahora no/.test(n.texto));
    ok(nNo.length === 1 && /Es para más adelante \(le escribimos en 1 mes\)/.test(nNo[0].texto) && (cotC2.notasSeguimiento || []).length === 2, 'CRM · "Ahora no": una sola nota en la cotización con la última respuesta ("' + (nNo[0] || {}).texto + '")');
    const lineasNo = leadC2.notas.split('\n').filter(x => x.includes('(' + crm.folio + '): Ahora no'));
    ok(lineasNo.length === 1 && /1 mes/.test(lineasNo[0]) && leadC2.motivoAhoraNoClave === 'despues' && leadC2.interesWeb.clave === 'despues' && /^\d{4}-\d{2}-\d{2}$/.test(leadC2.proximoSeguimiento) && leadC2.notas.startsWith('Nota previa\n'), 'CRM · "Ahora no": una línea en las notas del lead y próximo seguimiento ' + leadC2.proximoSeguimiento);
    const privC = await a.evaluate(async c => { try{ return (await db.collection('cotizador_web').doc(c).get()).data(); }catch(e){ return { error: e.code }; } }, crm.codigo);
    ok(!r3.errs.length, 'CRM · /c/: sin errores de JavaScript ' + r3.errs.join(' | ').slice(0, 200));
    // Enlace del CRM sin lead con ese teléfono: igual se anota en la cotización
    const sinLead = await llamar('cotizadorHomeCrear', { accion: 'ahorano', codigo: 'HOME-00000000-000-ZZZZ', motivo: 'idea' });
    ok(!sinLead.ok && /not-found/.test(sinLead.code), 'Código inexistente: "Ahora no" rechazado');
    ok(!privC || privC.error || (privC.origen === 'crm' && privC.leadId === leadCrm && privC.cotizacionId === crm.cotId), 'Registro privado del enlace del CRM ligado a la cotización y al lead ' + JSON.stringify(privC || {}).slice(0, 120));

    // ═══ Navegación: ← Modificar, Cotizar otro piso, ✕ Salir, ← Paso 1 ═══
    await limpiarLimites();
    { const c6 = await contexto(b, true); const n = await pagina(c6);
      await n.goto(BASE + '/cotiza/?flujo=actual'); await n.waitForSelector('.op[data-op="color"]', { timeout: 20000 });
      await n.click('.op[data-op="color"]'); await n.fill('#nombre', 'Pedro Navarro'); await n.fill('#direccion', 'Calle Olmo 5, Col. Centro'); await n.fill('#telefono', '686 777 0001');
      await n.click('.tam[data-tam="cochera2"]');
      await n.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await n.click('#volver-paso1');
      await n.waitForFunction(() => { const r = document.getElementById('ops').getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }, null, { timeout: 3000 }).catch(() => {});
      ok(await n.evaluate(() => { const r = document.getElementById('ops').getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }) && await n.inputValue('#nombre') === 'Pedro Navarro', '"← Paso 1: cambiar opción" sube a las opciones sin borrar lo escrito');
      await n.screenshot({ path: path.join(OUT, 'nav-1-paso2.png') });
      await n.click('#enviar'); await n.waitForURL(/\/c\/#HOME-/, { timeout: 120000 }).catch(() => {});
      const cod6 = decodeURIComponent(n.url().split('#')[1] || '');
      await n.waitForSelector('#ok:not(.oculto)', { timeout: 20000 }).catch(() => {});
      ok(await n.isVisible('#b-modificar') && await n.isVisible('#b-nuevo') && await n.isVisible('#b-salir'), '/c/: barra con "← Modificar", "Cotizar otro piso" y ✕');
      await n.screenshot({ path: path.join(OUT, 'nav-2-barra.png') });
      const nCot = async () => a.evaluate(async () => (await db.collection('cotizaciones').where('atencion', '==', 'Pedro Navarro').get()).size);
      await n.waitForFunction(() => document.querySelectorAll('#hojas-img img').length >= 1, null, { timeout: 60000 }).catch(() => {});
      await n.click('#b-modificar'); await n.waitForURL(/\/cotiza\/\?flujo=actual$/, { timeout: 15000 }).catch(() => {});
      await n.waitForSelector('.op.sel', { timeout: 20000 }).catch(() => {});
      const lleno = await n.evaluate(() => ({ op: (document.querySelector('.op.sel') || {}).dataset ? document.querySelector('.op.sel').dataset.op : '', nom: nombre.value, dir: direccion.value, tel: telefono.value, m2: document.getElementById('m2').value, tam: !!document.querySelector('.tam.sel[data-tam="cochera2"]') }));
      ok(lleno.op === 'color' && lleno.nom === 'Pedro Navarro' && lleno.dir === 'Calle Olmo 5, Col. Centro' && lleno.tel === '686 777 0001' && lleno.m2 === '30' && lleno.tam, '"← Modificar": regresa al formulario con todo lleno ' + JSON.stringify(lleno));
      await n.click('#enviar'); await n.waitForURL(/\/c\/#HOME-/, { timeout: 30000 }).catch(() => {});
      ok(decodeURIComponent(n.url().split('#')[1] || '') === cod6 && await nCot() === 1, 'Sin cambios: abre la misma cotización (no crea otra)');
      await n.waitForSelector('#ok:not(.oculto)', { timeout: 20000 }).catch(() => {});
      await n.click('#b-modificar'); await n.waitForURL(/\/cotiza\/\?flujo=actual$/, { timeout: 15000 }).catch(() => {});
      await n.waitForSelector('.op.sel', { timeout: 20000 }).catch(() => {});
      await n.fill('#m2', '45'); await n.dispatchEvent('#m2', 'input');
      await n.click('#enviar'); await n.waitForURL(u => /\/c\/#HOME-/.test(u.toString()) && !u.toString().includes(cod6), { timeout: 120000 }).catch(() => {});
      ok(/\/c\/#HOME-/.test(n.url()) && !n.url().includes(cod6) && await nCot() === 2, 'Con un cambio (45 m²): cotización nueva');
      await n.waitForSelector('#ok:not(.oculto)', { timeout: 20000 }).catch(() => {});
      // "Cotizar otro piso" abre el predeterminado (flujo de 3 pasos) con nombre, WhatsApp y dirección
      await n.click('#b-nuevo'); await n.waitForSelector('#f3 h1', { timeout: 20000 }).catch(() => {}); await n.waitForTimeout(500);
      const otro = await n.evaluate(() => { const st = JSON.parse(sessionStorage.getItem('cw3_form') || '{}'); return { url: location.pathname + location.search, h1: (document.querySelector('#f3 h1') || {}).textContent, nom: st.nombre, dir: st.colonia, tel: st.tel, m2: st.m2, res: st.res }; });
      ok(otro.url === '/cotiza/' && otro.h1 === '¿Qué quieres para tu piso?' && otro.nom === 'Pedro Navarro' && otro.tel === '686 777 0001' && otro.dir === 'Calle Olmo 5, Col. Centro' && !otro.m2 && !otro.res, '"Cotizar otro piso": conserva nombre, dirección y WhatsApp; opción y m² en blanco ' + JSON.stringify(otro));
      await c6.close();
      // Desde un enlace (otra pestaña, sin formulario): sin "← Modificar"; ✕ y Cotizar otro piso
      const c7 = await contexto(b, true); const m = await pagina(c7);
      await m.goto(BASE + '/c/#' + cod6); await m.waitForSelector('#ok:not(.oculto)', { timeout: 20000 }).catch(() => {});
      ok(!(await m.isVisible('#b-modificar')) && await m.isVisible('#b-nuevo'), 'Enlace abierto en otra pestaña: sin "← Modificar" (no hay datos que regresar), con "Cotizar otro piso"');
      await m.click('#b-salir'); await m.waitForSelector('#salida:not(.oculto)', { timeout: 3000 }).catch(() => {});
      ok(await m.isVisible('#salida') && /¡Gracias por cotizar con HOME by ROMSA!/.test(await m.textContent('#salida')) && (await m.textContent('#salida-folio')) === cod6.replace(/-[A-Z2-9]{4}$/, ''), '✕ Salir: pantalla "¡Gracias por cotizar…!" con el folio (el navegador no deja cerrar la pestaña)');
      await m.screenshot({ path: path.join(OUT, 'nav-3-salir.png') });
      await m.click('#salida-volver');
      ok(!(await m.isVisible('#salida')) && await m.isVisible('#cta'), '"Volver a mi cotización" quita la pantalla de salida');
      await m.click('#b-nuevo'); await m.waitForSelector('#f3 h1', { timeout: 20000 }).catch(() => {}); await m.waitForTimeout(500);
      const desdeEnl = await m.evaluate(() => { const st = JSON.parse(sessionStorage.getItem('cw3_form') || '{}'); return { nom: st.nombre, dir: st.colonia, tel: st.tel }; });
      ok(desdeEnl.nom === 'Pedro Navarro' && desdeEnl.dir === 'Calle Olmo 5, Col. Centro' && !desdeEnl.tel, 'Desde un enlace, "Cotizar otro piso" lleva nombre y dirección (el WhatsApp no está en el enlace)');
      ok(!n.errs.length && !m.errs.length, 'Navegación sin errores de JavaScript ' + n.errs.concat(m.errs).join(' | ').slice(0, 200));
      await c7.close(); }

    // Reglas: sin sesión no se lee lo privado ni los leads
    const c2 = await contexto(b, true); const q = await pagina(c2);
    await q.goto(BASE + '/c/#' + codigo); await q.waitForSelector('#ok:not(.oculto)', { timeout: 20000 }).catch(() => {});
    const lect = await q.evaluate(async ([cod, lid]) => {
      const db = firebase.app().firestore(); const t = async f => { try{ await f(); return 'leído'; }catch(e){ return e.code; } };
      return { priv: await t(() => db.collection('cotizador_web').doc(cod).get()), lead: await t(() => db.collection('home_leads').doc(lid).get()), cot: await t(() => db.collection('cotizaciones').get()),
        confGet: await t(() => db.collection('cotizador_publico').doc('config').get()), confSet: await t(() => db.collection('cotizador_publico').doc('config').set({ agenda: false })),
        fotoSet: await t(() => db.collection('cotizador_publico_fotos').doc('uhack').set({ img: 'x' })), confList: await t(() => db.collection('cotizador_publico').get()) };
    }, [codigo, priv.leadId]);
    ok(lect.confGet === 'leído' && lect.confSet === 'permission-denied' && lect.fotoSet === 'permission-denied' && lect.confList === 'permission-denied', 'Configuración pública: se lee sin sesión, pero no se cambia ni se lista (' + [lect.confGet, lect.confSet, lect.fotoSet, lect.confList].join(', ') + ')');
    ok(lect.priv === 'permission-denied' && lect.lead === 'permission-denied' && lect.cot === 'permission-denied', 'Sin sesión: no se leen el registro privado, los leads ni las cotizaciones (' + JSON.stringify(lect) + ')');

    // ═══ Meta Pixel con ID: PageView al abrir y Lead cuando el lead se guarda ═══
    { await limpiarLimites();
      // Contexto nuevo: sin el service worker del CRM, que serviría la página sin pasar por la ruta de prueba
      const ctxPx = await contexto(b, true); const px = await pagina(ctxPx); px.logs = []; px.on('console', m => px.logs.push(m.type() + ': ' + m.text().slice(0, 200)));
      // ID de prueba: se fija antes de que cargue la página (la línea META_PIXEL_ID = "" de la página no lo cambia)
      await px.addInitScript(() => { Object.defineProperty(window, 'META_PIXEL_ID', { configurable: true, get(){ return '123456789012345'; }, set(){} }); });
      await px.route('https://connect.facebook.net/**', rt => { FB.push(rt.request().url()); return rt.fulfill({ body: 'window.__fbeventsCargado = true;', contentType: 'application/javascript' }); });
      await px.goto(BASE + '/cotiza/?flujo=actual'); await px.waitForSelector('.op', { timeout: 15000 }).catch(() => {}); await px.waitForTimeout(500);
      const cola = () => px.evaluate(() => (window.fbq && window.fbq.queue || []).map(x => Array.from(x).slice(0, 2).join(':')));
      const c0 = await cola();
      ok(c0.join() === 'init:123456789012345,track:PageView' && await px.evaluate(() => window.__fbeventsCargado === true), 'Meta Pixel con ID: se carga y manda PageView al abrir (' + c0.join() + ')');
      await px.click('.op[data-op="color"]'); await px.fill('#nombre', 'Pixel Prueba'); await px.fill('#direccion', 'Calle Pixel 1'); await px.fill('#telefono', '686 777 0001'); await px.fill('#m2', '6');
      ok(!(await cola()).includes('track:Lead'), 'Antes de guardar el lead no hay evento Lead');
      await px.click('#enviar');
      for (let i = 0; i < 120 && !(await cola()).includes('track:Lead'); i++) await px.waitForTimeout(250);
      const pl = (await a.evaluate(async () => (await db.collection('home_leads').where('telefono', '==', '6867770001').get()).docs.map(d => d.data())))[0];
      const cFin = await cola();
      ok(cFin.includes('track:Lead') && pl, 'Meta Pixel: evento Lead cuando el lead quedó guardado (' + cFin.join() + ' · lead ' + !!pl + ' · ' + px.logs.filter(x => /Menos|functions|5001|internal|Lead/i.test(x)).join(' | ').slice(0, 600) + ' · ' + (await px.evaluate(() => [document.getElementById('error').hidden ? '' : document.getElementById('error').textContent, document.getElementById('pequeno').hidden ? 'sin panel' : 'panel'].join(' '))) + ')');
      ok(!px.errs.length, 'Pixel: sin errores de JavaScript ' + px.errs.join(' | ').slice(0, 200));
      await ctxPx.close(); }
    // Sin ID: no se carga nada de Facebook
    { const ctxSin = await contexto(b, true); const ps = await pagina(ctxSin);
      await ps.addInitScript(() => { Object.defineProperty(window, 'META_PIXEL_ID', { configurable: true, get(){ return ''; }, set(){} }); });
      const antes = FB.length;
      await ps.goto(BASE + '/cotiza/?flujo=actual'); await ps.waitForSelector('.op', { timeout: 15000 }).catch(() => {}); await ps.waitForTimeout(500);
      ok(await ps.evaluate(() => typeof window.fbq === 'undefined') && FB.length === antes, 'Meta Pixel sin ID: no se carga (sin fbq ni peticiones a Facebook)');
      await ctxSin.close(); }

    ok(!p.errs.length && !q.errs.length, 'Sin errores de JavaScript en las páginas públicas ' + (p.errs.concat(q.errs).join(' | ').slice(0, 200)));
    ok(!a.errs.filter(e => !/ResizeObserver/.test(e)).length, 'Sin errores de JavaScript en el CRM ' + a.errs.join(' | ').slice(0, 200));
  } catch (e) { console.error(e); ok(false, 'Excepción: ' + e.message); }
  finally { await b.close(); srv.kill(); }
  console.log(R.join('\n'));
  const f = R.filter(x => x.startsWith('FAIL')).length;
  console.log('\n' + (R.length - f) + '/' + R.length + ' PASS');
  process.exit(f ? 1 : 0);
})();
