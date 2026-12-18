// Inicio del CRM (diciembre 2026): Dashboard General + Leads HOME, agenda y módulos.
// Emuladores de Auth y Firestore; nunca producción.
// Uso: firebase emulators:exec --config firebase_cotizador.json --project romsa-industrial "TZ=America/Tijuana node prueba_inicio.js <raíz del repo>"
// (desde la carpeta de pruebas con node_modules; el correo admin se toma de prueba_agenda.js)
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const path = require('path'), fs = require('fs');
const RAIZ = process.argv[2] || '/home/user/romsa-seg';
const SDK = path.join(process.env.REGR_DIR || __dirname, 'node_modules/firebase');
const OUT = path.join(__dirname, 'capturas'); fs.mkdirSync(OUT, { recursive: true });
const BASE = 'http://127.0.0.1:8765';
const R = []; const ok = (c, l) => { R.push((c ? 'PASS' : 'FAIL') + ' - ' + l); if (!c) console.error('FAIL:', l); };
const ADMIN = (fs.readFileSync(path.join(__dirname, 'prueba_agenda.js'), 'utf8').match(/entrar\(a, '([^']+)'\)/) || [])[1];

async function contexto(b, ancho){
  const ctx = await b.newContext(ancho < 700 ? { viewport: { width: ancho, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : { viewport: { width: ancho, height: 1000 } });
  await ctx.route('**/*', r => { const u = r.request().url(); const m = u.match(/gstatic\.com\/firebasejs\/[\d.]+\/(firebase-[\w-]+\.js)/);
    if (m) return r.fulfill({ path: path.join(SDK, m[1]), contentType: 'application/javascript' });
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
const fecha = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const kpis = p => p.evaluate(() => ['nuevos', 'vencidos', 'volvio', 'visita'].reduce((o, k) => (o[k] = (document.getElementById('sel-lh-' + k) || {}).textContent, o), {}));
const sinScroll = p => p.evaluate(() => { const m = document.getElementById('module-selector'); return m.scrollWidth <= m.clientWidth + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1; });

(async () => {
  const srv = require('child_process').spawn('python3', ['-m', 'http.server', '8765', '--bind', '127.0.0.1'], { cwd: RAIZ, stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 1200));
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  try {
    ok(!!ADMIN, 'Correo admin de prueba disponible');
    const ctxA = await contexto(b, 1280);
    const a = await pagina(ctxA);
    await a.goto(BASE + '/index.html'); await a.waitForTimeout(700); await entrar(a, ADMIN);
    // Leads de prueba (solo en el emulador)
    const ahora = new Date().toISOString(), hace10 = new Date(Date.now() - 10 * 864e5).toISOString();
    await a.evaluate(async ([hoy, ayer, h10, h20, ahora, hace10]) => {
      const L = (id, d) => db.collection('home_leads').doc(id).set(Object.assign({ canal: 'Cotizador web', servicio: 'Piso estampado', creadoEn: ahora, historial: [] }, d));
      await L('pr_nuevo1', { nombre: 'PRUEBA Nuevo 1', telefono: '6864829101', etapa: 'Nuevo', fechaContacto: hoy });
      await L('pr_nuevo2', { nombre: 'PRUEBA Nuevo 2', telefono: '6864829102', etapa: 'Cotización enviada', fechaContacto: hoy, interesWeb: { clave: 'agendar_visita', ts: ahora }, interes_nivel: 4 });
      await L('pr_vencido', { nombre: 'PRUEBA Vencido', telefono: '6864829103', etapa: 'En seguimiento', fechaContacto: h10, proximoSeguimiento: ayer });
      await L('pr_volvio', { nombre: 'PRUEBA Volvio', telefono: '6864829104', etapa: 'Cotización enviada', fechaContacto: h20, cotizaciones_count: 3, ultima_actividad_en: ahora, proximoSeguimiento: hoy });
      await L('pr_volvio_viejo', { nombre: 'PRUEBA Volvio viejo', telefono: '6864829105', etapa: 'Cotización enviada', fechaContacto: h20, cotizaciones_count: 2, ultima_actividad_en: hace10, proximoSeguimiento: hoy });
      await L('pr_ganado', { nombre: 'PRUEBA Ganado', telefono: '6864829106', etapa: 'Ganado', fechaContacto: h10, proximoSeguimiento: ayer, interesWeb: { clave: 'agendar_visita', ts: ahora } });
    }, [fecha(0), fecha(-1), fecha(-10), fecha(-20), ahora, hace10]);
    await a.evaluate(() => volverSelector()); await a.waitForTimeout(1200);
    const k = await kpis(a);
    ok(k.nuevos === '3' && k.vencidos === '1' && k.volvio === '1' && k.visita === '1', 'Tarjeta Leads HOME: 3 nuevos hoy (2 nuevos + 1 que volvió a cotizar hoy), 1 seguimiento vencido, 1 volvió a cotizar (7 días), 1 quiere visita ' + JSON.stringify(k));
    // Acomodo en escritorio: Dashboard y Leads HOME lado a lado; agenda y módulos debajo
    const lay = await a.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect();
      const h = r('.sel-hero'), l = r('#sel-leads'), ag = r('#sel-agenda'), m = r('.mod-grid'), cards = Array.from(document.querySelectorAll('.mod-grid .mod-card')).filter(c => c.offsetParent).map(c => c.getBoundingClientRect());
      return { lado: Math.abs(h.top - l.top) < 2 && l.left > h.right, alto: Math.abs(h.height - l.height) < 2, agenda: ag.top > Math.max(h.bottom, l.bottom), mods: m.top > ag.bottom, dosCol: cards.length > 1 && Math.abs(cards[0].top - cards[1].top) < 2,
        riel: !document.querySelector('.sel-rail'), iconos: Array.from(document.querySelectorAll('.mod-icon')).every(e => !e.offsetParent),
        pie: document.querySelector('.sel-pie').firstChild.textContent + getComputedStyle(document.getElementById('mod-home-leads'), '::before').content.replace(/"/g, '') + document.getElementById('mod-home-leads').textContent }; });
    ok(lay.lado && lay.alto && lay.agenda && lay.mods && lay.dosCol, 'Escritorio: Dashboard General y Leads HOME lado a lado (misma altura), agenda debajo y módulos en 2 columnas ' + JSON.stringify(lay));
    ok(lay.riel && lay.iconos && /Empresas asociadas: RACKLINE · Leads HOME/.test(lay.pie), 'Sin riel lateral ni íconos en los módulos; pie "Empresas asociadas: RACKLINE · Leads HOME"');
    const datos = await a.evaluate(() => ['cotizaciones', 'obras'].map(m => { const b = document.getElementById('mod-badge-' + m); const c = b.closest('.mod-card'); return { m, vis: getComputedStyle(b).display !== 'none', desc: getComputedStyle(c.querySelector('.mod-desc')).display !== 'none', txt: b.textContent }; }));
    ok(datos.every(d => d.vis ? !d.desc : d.desc), 'Módulos con dato (pendientes / activas) muestran el dato en lugar de la descripción ' + JSON.stringify(datos));
    ok(await a.evaluate(() => document.querySelectorAll('.mod-grid .mod-card').length) >= 12, 'Se conservan todos los módulos');
    ok(await sinScroll(a), 'Escritorio 1280 px sin desplazamiento lateral');
    await a.screenshot({ path: path.join(OUT, 'inicio-1280.png'), fullPage: true });
    { const c = await contexto(b, 1440); const x = await pagina(c); await x.goto(BASE + '/index.html'); await x.waitForTimeout(700); await entrar(x, ADMIN); await x.evaluate(() => volverSelector()); await x.waitForTimeout(1200);
      await x.screenshot({ path: path.join(OUT, 'inicio-1440.png'), fullPage: true }); ok(await sinScroll(x), 'Escritorio 1440 px sin desplazamiento lateral'); await c.close(); }

    // Tocar los números abre Leads HOME con ese grupo
    await a.click('.sel-lh-kpi:has(#sel-lh-visita)'); await a.waitForTimeout(800);
    const fv = await a.evaluate(() => ({ vis: getComputedStyle(document.getElementById('screen-leadshome')).display !== 'none', interes: _lhFiltros.interes, selector: document.getElementById('module-selector').classList.contains('hidden') }));
    ok(fv.vis && fv.selector && JSON.stringify(fv.interes) === '["agendar_visita"]', '"Quieren visita" abre Leads HOME filtrado por "Quiere agendar visita" ' + JSON.stringify(fv));
    await a.evaluate(() => volverSelector()); await a.waitForTimeout(500);
    await a.click('.sel-lh-kpi:has(#sel-lh-vencidos)'); await a.waitForTimeout(800);
    ok(await a.evaluate(() => _lhFiltros.sinSeguimiento === true && _lhFiltros.interes.length === 0), '"Seguimientos vencidos" abre Leads HOME con el filtro "Sin seguimiento"');
    await a.evaluate(() => volverSelector()); await a.waitForTimeout(500);
    await a.click('#sel-leads .ds-btn-primary'); await a.waitForTimeout(800);
    ok(await a.evaluate(() => getComputedStyle(document.getElementById('screen-leadshome')).display !== 'none'), '"Abrir Leads HOME" abre el módulo');
    // Volvió a cotizar = cotización nueva: arriba, con la fecha de su última cotización
    await a.evaluate(() => { lhLimpiarFiltros(); lhSetVista('tabla'); }); await a.waitForTimeout(400);
    const tab = await a.evaluate(() => { const filas = Array.from(document.querySelectorAll('.lh-tabla tbody tr[data-lh-id]')); const ths = Array.from(document.querySelectorAll('.lh-tabla th')).map(t => t.textContent);
      const fila = id => { const tr = document.querySelector('.lh-tabla tr[data-lh-id="' + id + '"]'); return tr ? tr.innerText.replace(/\s+/g, ' ') : ''; };
      return { primero: filas[0] && filas[0].dataset.lhId, volvio: fila('pr_volvio'), nuevo: fila('pr_nuevo1'), fecha: ths.includes('Fecha') && !ths.includes('Contacto') }; });
    ok(tab.primero === 'pr_volvio' && /hace 0 d · cotizó de nuevo/.test(tab.volvio) && /1\.er contacto:/.test(tab.volvio) && !/cotizó de nuevo|1\.er contacto/.test(tab.nuevo) && tab.fecha,
      'Tabla: quien volvió a cotizar hoy va primero, con la fecha de hoy ("hace 0 d · cotizó de nuevo") y su 1.er contacto abajo; un lead nuevo se ve igual que antes ' + JSON.stringify(tab));
    await a.evaluate(() => lhSetVista('tablero')); await a.waitForTimeout(400);
    const tarj = await a.evaluate(() => { const t = id => ((document.querySelector('.lh-card[data-lh-id="' + id + '"]') || {}).innerText || '').replace(/\s+/g, ' '); return { hoy: t('pr_volvio'), viejo: t('pr_volvio_viejo') }; });
    ok(/Cotizó de nuevo hoy/.test(tarj.hoy) && /Cotizó de nuevo hace 10 días/.test(tarj.viejo), 'Tablero: las tarjetas dicen "Cotizó de nuevo hoy" y "Cotizó de nuevo hace 10 días" ' + JSON.stringify(tarj));
    // Filtro de fechas: entra por su primer contacto o por su última cotización
    await a.evaluate(hoy => { lhSetVista('tabla'); document.getElementById('lh-f-desde').value = hoy; document.getElementById('lh-f-hasta').value = hoy; lhLeerFiltros(); }, fecha(0)); await a.waitForTimeout(400);
    const ids = await a.evaluate(() => Array.from(document.querySelectorAll('.lh-tabla tbody tr[data-lh-id]')).map(t => t.dataset.lhId).sort());
    ok(JSON.stringify(ids) === JSON.stringify(['pr_nuevo1', 'pr_nuevo2', 'pr_volvio']) && /Desde/.test(await a.textContent('label.lh-fecha')), 'Filtro "Desde / hasta" hoy: los 2 nuevos y el que volvió a cotizar hoy (no el que volvió hace 10 días) ' + JSON.stringify(ids));
    await a.evaluate(() => { lhLimpiarFiltros(); volverSelector(); }); await a.waitForTimeout(500);
    // En vivo: un lead nuevo hoy sube el número
    await a.evaluate(async hoy => db.collection('home_leads').doc('pr_nuevo3').set({ nombre: 'PRUEBA Nuevo 3', telefono: '6864829107', canal: 'Cotizador web', etapa: 'Nuevo', fechaContacto: hoy, creadoEn: new Date().toISOString(), historial: [] }), fecha(0));
    await a.waitForTimeout(1200);
    ok((await kpis(a)).nuevos === '4', 'Se actualiza en vivo (llega otro lead hoy: 4 nuevos)');
    ok(!a.errs.length, 'Sin errores de JavaScript (admin) ' + a.errs.join(' | ').slice(0, 300));

    // Celular: tarjetas una debajo de otra, sin desplazamiento lateral
    for (const w of [360, 390, 430]) {
      const c = await contexto(b, w); const x = await pagina(c);
      await x.goto(BASE + '/index.html'); await x.waitForTimeout(700); await entrar(x, ADMIN); await x.evaluate(() => volverSelector()); await x.waitForTimeout(1200);
      const r = await x.evaluate(() => { const h = document.querySelector('.sel-hero').getBoundingClientRect(), l = document.getElementById('sel-leads').getBoundingClientRect();
        const kp = Array.from(document.querySelectorAll('.sel-lh-kpi')).map(e => e.getBoundingClientRect()); return { apilado: l.top >= h.bottom, ancho: Math.round(l.width), kpi44: kp.every(k => k.height >= 44 && k.right <= window.innerWidth) }; });
      const fuera = await x.evaluate(() => Array.from(document.querySelectorAll('#module-selector *')).filter(e => e.offsetParent && e.getBoundingClientRect().right > window.innerWidth + 1).slice(0, 6).map(e => (e.id || e.className || e.tagName) + ':' + Math.round(e.getBoundingClientRect().right)));
      if (fuera.length) console.log('   FUERA ' + w + ':', fuera.join(' | '));
      ok(r.apilado && r.kpi44 && await sinScroll(x), 'Celular ' + w + ' px: Leads HOME debajo de Dashboard General, números tocables (44 px) y sin desplazamiento lateral ' + JSON.stringify(r));
      await x.screenshot({ path: path.join(OUT, 'inicio-' + w + '.png'), fullPage: true });
      ok(!x.errs.length, 'Sin errores de JavaScript (' + w + ' px) ' + x.errs.join(' | ').slice(0, 200));
      await c.close();
    }

    // Usuario sin acceso a Leads HOME: no ve la tarjeta y el Dashboard ocupa todo el ancho
    { const c = await contexto(b, 1280); const x = await pagina(c);
      await x.goto(BASE + '/index.html'); await x.waitForTimeout(700); await entrar(x, 'prueba.tecnico@example.com');
      const r = await x.evaluate(() => ({ acceso: !!window._leadsAcceso, card: getComputedStyle(document.getElementById('sel-leads')).display, top: document.getElementById('sel-top').classList.contains('con-leads'), pie: getComputedStyle(document.getElementById('mod-home-leads')).display }));
      ok(!r.acceso && r.card === 'none' && !r.top && r.pie === 'none', 'Sin acceso a Leads HOME: sin tarjeta ni enlace en el pie ' + JSON.stringify(r));
      await c.close(); }
    // Cerrar sesión: se apaga la tarjeta
    await a.evaluate(() => firebase.auth().signOut()); await a.waitForTimeout(1200);
    ok(await a.evaluate(() => getComputedStyle(document.getElementById('sel-leads')).display === 'none'), 'Al cerrar sesión se oculta la tarjeta de Leads HOME');
  } catch (e) { ok(false, 'Error: ' + (e && e.stack || e)); }
  finally { await b.close(); srv.kill(); }
  console.log(R.join('\n'));
  console.log('\n' + R.filter(x => x.startsWith('PASS')).length + '/' + R.length + ' PASS');
  process.exit(R.some(x => x.startsWith('FAIL')) ? 1 : 0);
})();
