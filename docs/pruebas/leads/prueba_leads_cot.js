// Leads HOME desde cotizaciones HOME (Nuevo lead, importación en bloque y Cotización automática).
// Emuladores de Auth, Firestore, Storage y Functions; nunca producción.
// Uso (con TZ=America/Tijuana: el servidor fecha en hora de Mexicali): firebase emulators:exec --config firebase_cotizador.json --project romsa-industrial "node prueba_leads_cot.js <raíz del repo>"
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const path = require('path'), fs = require('fs');
const RAIZ = process.argv[2] || '/home/user/romsa-seg';
const SDK = path.join(process.env.REGR_DIR || __dirname, 'node_modules/firebase');
const LIBS = { 'html2canvas.min.js': 'node_modules/html2canvas/dist/html2canvas.min.js', 'jspdf.umd.min.js': 'node_modules/jspdf/dist/jspdf.umd.min.js' };
const OUT = path.join(__dirname, 'capturas'); fs.mkdirSync(OUT, { recursive: true });
const BASE = 'http://127.0.0.1:8765';
const FS = 'http://127.0.0.1:8085/v1/projects/romsa-industrial/databases/(default)/documents';
const R = []; const ok = (c, l) => { R.push((c ? 'PASS' : 'FAIL') + ' - ' + l); if (!c) console.error('FAIL:', l); };
const WA = [];

async function contexto(b, movil){
  const ctx = await b.newContext(movil ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 900 } });
  await ctx.route('**/*', r => { const u = r.request().url(); const m = u.match(/gstatic\.com\/firebasejs\/[\d.]+\/(firebase-[\w-]+\.js)/);
    if (m) return r.fulfill({ path: path.join(SDK, m[1]), contentType: 'application/javascript' });
    const lib = Object.keys(LIBS).find(k => u.includes('cdnjs.cloudflare.com') && u.endsWith(k));
    if (lib) return r.fulfill({ path: path.join(process.env.REGR_DIR || __dirname, LIBS[lib]), contentType: 'application/javascript' });
    if (u.startsWith('https://wa.me/') || u.startsWith('https://web.whatsapp.com/')) { WA.push(u); return r.fulfill({ body: '<html><body>WhatsApp</body></html>', contentType: 'text/html' }); }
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


const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const T0 = Date.now() - 10 * 864e5;
const cot = (id, x) => Object.assign({ id, folio: 'HOME-2026120' + id.slice(-1) + '-0' + id.length, modalidad: 'home', estado: 'pendiente', ts: T0, fecha: iso(-9), creadoPorUid: 'x',
  partidas: [{ servicio: 'Renovación de Piso Estampado - Brillo', qty: 30, unit: 'm²', precio: 400 }], granTotal: 12960, proyecto: 'Renovación de Piso Estampado - Brillo' }, x);
const COTS = [
  cot('cA', { folio: 'HOME-20261201-001', atencion: 'Rosa Uno', tel: '686 100 0001', direccionCliente: 'Calle A 1', granTotal: 15000, fecha: iso(-9), ts: T0 }),
  cot('cA2', { folio: 'HOME-20261203-005', atencion: 'Rosa Uno', tel: '6861000001', direccionCliente: '', granTotal: 20000, fecha: iso(-7), ts: T0 + 2 * 864e5, partidas: [{ servicio: 'Renovación de Piso Estampado - Color', qty: 40, unit: 'm²', precio: 500 }] }),
  cot('cB', { folio: 'HOME-20261202-003', atencion: 'Beto Dos', tel: '6861000002', estado: 'aceptada', ts: T0 + 1 }),
  cot('cC', { folio: 'HOME-20261202-007', atencion: 'Carla Tres', tel: '', ts: T0 + 2 }),
  cot('cD', { folio: 'HOME-20261204-009', atencion: 'Dani Cuatro', tel: '686-100-0004', ts: T0 + 3, proyecto: 'Sistema Grind and Seal - Brillo', partidas: [{ servicio: 'Sistema Grind and Seal - Brillo', qty: 60, unit: 'm²' }] }),
  cot('cE', { folio: 'COT-IND-001', modalidad: 'industrial', atencion: 'Industrias Cinco', tel: '6861000005', ts: T0 + 4 }),
  cot('cF', { folio: 'HOME-20261205-011', atencion: 'Fer Web', tel: '6861000006', leadId: 'lead_web', origen: 'web', ts: T0 + 5 }),
  cot('cG', { folio: 'HOME-20261205-013', atencion: 'LUIS PRUEBA', tel: '6861000007', ts: T0 + 6 }),
  cot('cH', { folio: 'HOME-20261205-015', atencion: 'Hugo Ocho', tel: '6861000008', ts: T0 + 7 }),
  cot('cI', { folio: 'HOME-20261206-017', atencion: 'Irma Nueve', tel: '6861000009', ts: T0 + 8, cotAuto: { m2: 25, direccion: 'Calle I 9', tel: '6861000009' }, granTotal: 12345 }),
];

(async () => {
  const srv = require('child_process').spawn('python3', ['-m', 'http.server', '8765', '--bind', '127.0.0.1'], { cwd: RAIZ, stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 1200));
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  try {
    const ctxA = await contexto(b, false);
    await ctxA.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
    const a = await pagina(ctxA);
    await a.setViewportSize({ width: 1280, height: 900 });
    await a.goto(BASE + '/index.html'); await a.waitForTimeout(700); await entrar(a, 'lzuniga@romsaindustrial.com');
    await a.evaluate(async (cots) => {
      for (const c of cots) await db.collection('cotizaciones').doc(c.id).set(c);
      await db.collection('home_leads').doc('lead_dani').set({ nombre: 'Dani Cuatro', telefono: '526861000004', canal: 'Messenger', servicio: '', etapa: 'Nuevo', notas: 'Nota previa', fechaContacto: '2026-11-30', historial: [], creadoEn: new Date().toISOString() });
      await db.collection('home_leads').doc('lead_hugo').set({ nombre: 'Hugo Ocho', telefono: '6861000008', canal: 'WhatsApp', servicio: 'Piso estampado', etapa: 'Cotización enviada', cotizacionId: 'cH', cotizacionFolio: 'HOME-20261205-015', notas: '', fechaContacto: '2026-12-05', historial: [], creadoEn: new Date().toISOString() });
      await db.collection('home_leads').doc('lead_web').set({ nombre: 'Fer Web', telefono: '6861000006', canal: 'Cotizador web', etapa: 'Cotización enviada', cotizacionId: 'otra', origen: 'web', historial: [], creadoEn: new Date().toISOString() });
    }, COTS);
    await a.waitForFunction(n => (cotizaciones || []).filter(c => /^c[A-I]/.test(c.id)).length === n, COTS.length, { timeout: 15000 }).catch(() => {});
    await a.evaluate(() => selectModule('leadshome'));
    await a.waitForFunction(() => _lhCargado && _lhLeads.length >= 3, null, { timeout: 15000 }).catch(() => {});
    await a.waitForTimeout(500);

    // ═══ (1) Nuevo lead desde una cotización ═══
    await a.click('text=+ Nuevo lead'); await a.waitForSelector('#lh-n-cot-q');
    await a.fill('#lh-n-cot-q', 'irma');
    const hitsI = await a.$$eval('#lh-n-cot-lista [data-lh-cot]', els => els.map(e => e.dataset.lhCot));
    ok(hitsI.length === 1 && hitsI[0] === 'cI', 'Nuevo lead: el buscador encuentra la cotización HOME al teclear "irma" ' + JSON.stringify(hitsI));
    await a.fill('#lh-n-cot-q', 'industrias');
    ok((await a.$$('#lh-n-cot-lista [data-lh-cot]')).length === 0, 'Solo busca cotizaciones de HOME (no las de ROMSA Industrial)');
    await a.fill('#lh-n-cot-q', '1000009'); await a.click('[data-lh-cot="cI"]');
    const lleno = await a.evaluate(() => ({ nom: document.getElementById('lh-n-nombre').value, tel: document.getElementById('lh-n-tel').value, dir: document.getElementById('lh-n-dir').value, fecha: document.getElementById('lh-n-fecha').value,
      canal: (document.querySelector('#lh-nuevo [data-lh-grupo="canal"] .lh-pill-on') || {}).dataset?.valor, serv: (document.querySelector('#lh-nuevo [data-lh-grupo="servicio"] .lh-pill-on') || {}).dataset?.valor, sel: document.getElementById('lh-n-cot-sel').innerText }));
    ok(lleno.nom === 'Irma Nueve' && lleno.tel === '686 100 0009' && lleno.dir === 'Calle I 9' && lleno.canal === 'WhatsApp' && lleno.serv === 'Piso estampado' && /HOME-20261206-017/.test(lleno.sel) && /25 m²/.test(lleno.sel) && /Cotización enviada/.test(lleno.sel), 'Al elegirla se llenan nombre, celular, dirección, canal WhatsApp, servicio y se ve folio, m² y etapa ' + JSON.stringify(lleno));
    await a.screenshot({ path: path.join(OUT, 'leads-1-nuevo-desde-cot.png') });
    await a.click('#lh-nuevo .lh-btn-grande'); await a.waitForTimeout(1200);
    const irma = await a.evaluate(async () => (await db.collection('home_leads').where('telefono', '==', '6861000009').get()).docs.map(d => d.data())[0]);
    ok(irma && irma.cotizacionId === 'cI' && irma.cotizacionFolio === 'HOME-20261206-017' && irma.m2 === 25 && irma.totalCot === 12345 && irma.etapa === 'Cotización enviada' && irma.origen === 'cotizacion' && irma.canal === 'WhatsApp' && /HOME-20261206-017/.test(irma.notas), 'Se guarda el lead ligado a la cotización (folio, m², total, etapa)');
    await a.click('text=+ Nuevo lead'); await a.waitForSelector('#lh-n-cot-q');
    await a.fill('#lh-n-cot-q', 'hugo');
    ok(/ya en Leads: Hugo Ocho/.test(await a.textContent('#lh-n-cot-lista')), 'Si la cotización ya tiene lead, lo dice en la búsqueda');
    await a.click('[data-lh-cot="cH"]');
    ok(/ya está en el lead/.test(await a.textContent('#lh-n-cot-sel')) && await a.inputValue('#lh-n-nombre') === '', 'Elegir una cotización ya ligada no llena nada y ofrece abrir el lead existente');
    await a.evaluate(() => document.getElementById('lh-nuevo')?.remove());

    // ═══ (2) Cotizaciones HOME sin lead ═══
    await a.waitForTimeout(800);
    ok(/Cotizaciones sin lead\s*5/.test(await a.textContent('#lh-btn-importar')), 'Botón "📄 Cotizaciones sin lead" con el número de personas pendientes (5) ' + JSON.stringify(await a.textContent('#lh-btn-importar')));
    await a.click('#lh-btn-importar'); await a.waitForSelector('#lh-importar');
    const filas = await a.$$eval('.lh-imp-fila', els => els.map(e => e.innerText));
    const resumen = await a.textContent('#lh-imp-resumen');
    ok(filas.length === 5 && /6 cotizaciones HOME sin lead, de 5 personas/.test(resumen), 'Lista: 6 cotizaciones de 5 personas (no incluye ROMSA Industrial, las del cotizador web ni las que ya tienen lead) — ' + resumen);
    const rosa = filas.find(f => /Rosa Uno/.test(f)) || '', dani = filas.find(f => /Dani Cuatro/.test(f)) || '', carla = filas.find(f => /Carla Tres/.test(f)) || '', beto = filas.find(f => /Beto Dos/.test(f)) || '';
    ok(/HOME-20261203-005 \(\+1 más\)/.test(rosa) && /40 m²/.test(rosa) && /Lead nuevo · Cotización enviada/.test(rosa), 'Dos cotizaciones de Rosa (mismo teléfono): un solo lead con la más reciente (+1 más)');
    ok(/Se vincula a Dani Cuatro/.test(dani) && /sin teléfono/.test(carla) && /Ganado/.test(beto) && /Grind and Seal/.test(dani), 'Dani ya era lead → se vincula; Carla sin teléfono; la aceptada de Beto → Ganado; servicio según el sistema');
    await a.fill('#lh-imp-q', 'luis');
    ok((await a.$$('.lh-imp-fila')).length === 1, 'Filtro: "luis" deja solo la prueba de Luis');
    await a.click('.lh-imp-fila input'); await a.fill('#lh-imp-q', '');
    ok(/Dar de alta 4 leads/.test(await a.textContent('#lh-imp-ok')), 'Quitar la palomita a la prueba: "Dar de alta 4 leads"');
    await a.screenshot({ path: path.join(OUT, 'leads-2-importar.png') });
    await a.click('#lh-imp-ok'); await a.waitForTimeout(1800);
    const L = await a.evaluate(async () => { const q = await db.collection('home_leads').get(); return q.docs.map(d => Object.assign({ id: d.id }, d.data())); });
    const by = n => L.filter(l => l.nombre === n);
    const r1 = by('Rosa Uno')[0] || {};
    ok(by('Rosa Uno').length === 1 && r1.telefono === '6861000001' && r1.cotizacionId === 'cA2' && JSON.stringify((r1.cotizacionesVinculadas || []).slice().sort()) === '["cA","cA2"]' && r1.m2 === 40 && r1.totalCot === 20000 && r1.direccion === 'Calle A 1' && r1.canal === 'WhatsApp' && r1.servicio === 'Piso estampado' && r1.etapa === 'Cotización enviada' && r1.fechaContacto === iso(-9) && /HOME-20261201-001/.test(r1.notas) && /HOME-20261203-005/.test(r1.notas), 'Rosa: un lead con sus 2 cotizaciones, la más reciente ligada, dirección de la anterior y contacto desde la primera');
    ok((by('Beto Dos')[0] || {}).etapa === 'Ganado' && (by('Carla Tres')[0] || {}).telefono === '' && !by('LUIS PRUEBA').length, 'Beto queda Ganado, Carla sin teléfono, la prueba de Luis no se da de alta');
    const d1 = by('Dani Cuatro');
    ok(d1.length === 1 && d1[0].cotizacionId === 'cD' && d1[0].etapa === 'Cotización enviada' && d1[0].canal === 'Messenger' && d1[0].servicio === 'Grind and Seal / Poliuretano' && /^Nota previa\n.*HOME-20261204-009/.test(d1[0].notas) && (d1[0].historial || []).some(h => h.etapa === 'Cotización enviada'), 'Dani: no se duplica; se vincula, avanza a "Cotización enviada" y conserva canal y nota previa');
    ok(by('Hugo Ocho').length === 1 && by('Fer Web').length === 1 && !L.some(l => l.nombre === 'Industrias Cinco'), 'No se tocan Hugo (ya ligado), el lead web ni la cotización de ROMSA Industrial');
    await a.waitForTimeout(600);
    ok(/Cotizaciones sin lead\s*1/.test(await a.textContent('#lh-btn-importar')), 'Queda pendiente solo la prueba de Luis');
    await a.click('#lh-btn-importar'); await a.waitForSelector('#lh-importar');
    ok((await a.$$('.lh-imp-fila')).length === 1 && /LUIS PRUEBA/.test(await a.textContent('#lh-imp-lista')), 'Al volver a abrir, solo sale lo que falta');
    await a.evaluate(() => document.getElementById('lh-importar')?.remove());
    // Tabla y detalle
    await a.evaluate(() => lhSetVista('tabla')); await a.waitForTimeout(400);
    const filaRosa = await a.evaluate(id => (document.querySelector('.lh-tabla tr[data-lh-id="' + id + '"]') || {}).innerText || '', r1.id);
    ok(/40 m²/.test(filaRosa) && /\$20,000\.00/.test(filaRosa) && /Solo cotizó/.test(filaRosa), 'Tabla: m², total e interés "Solo cotizó" para los leads de cotizaciones ' + JSON.stringify(filaRosa.replace(/\s+/g, ' ')));
    await a.screenshot({ path: path.join(OUT, 'leads-3-tabla.png') });
    await a.evaluate(id => lhAbrirDetalle(id), r1.id); await a.waitForTimeout(400);
    ok(/📄 Cotización HOME-20261203-005/.test(await a.textContent('#lh-detalle')), 'Detalle: "📄 Cotización HOME-20261203-005" (no "Cotizador web")');
    await a.evaluate(() => document.getElementById('lh-detalle')?.remove());

    // ═══ (3) Cotización automática: lead solo ═══
    const auto1 = await a.evaluate(() => _lhLeadDesdeCotAuto({ id: 'cZ1', folio: 'HOME-20261207-021', atencion: 'Zoe Auto', tel: '686 100 0010', ts: Date.now(), fecha: '2026-12-07', granTotal: 9999, direccionCliente: 'Calle Z 10', cotAuto: { m2: 20, direccion: 'Calle Z 10', tel: '686 100 0010' }, partidas: [{ servicio: 'Renovación de Piso Estampado - Brillo', qty: 20, unit: 'm²' }] }));
    const auto2 = await a.evaluate(() => _lhLeadDesdeCotAuto({ id: 'cZ2', folio: 'HOME-20261207-023', atencion: 'Zoe Auto', tel: '6861000010', ts: Date.now() + 5, fecha: '2026-12-07', granTotal: 11111, cotAuto: { m2: 25 }, partidas: [] }));
    await a.waitForTimeout(600);
    const zoe = await a.evaluate(async () => (await db.collection('home_leads').where('nombre', '==', 'Zoe Auto').get()).docs.map(d => d.data()));
    ok(auto1 && auto1.nuevo && auto2 && auto2.vinculado === auto1.nuevo && zoe.length === 1 && zoe[0].cotizacionId === 'cZ2' && zoe[0].totalCot === 11111 && zoe[0].m2 === 25 && zoe[0].direccion === 'Calle Z 10' && (zoe[0].cotizacionesVinculadas || []).length === 2, 'Cotización automática: crea el lead; la segunda del mismo teléfono se vincula (sin duplicar) y queda la más reciente');

    // ═══ Filtros de selección múltiple ═══
    await a.evaluate(() => { selectModule('leadshome'); lhSetVista('tabla'); }); await a.waitForTimeout(600);
    await a.click('#lh-f-servicio .lh-multi-btn');
    ok(await a.isVisible('#lh-f-servicio .lh-multi-pop'), 'Servicio: se abre la lista con casillas');
    await a.click('#lh-f-servicio input[value="Piso estampado"]'); await a.click('#lh-f-servicio input[value="Grind and Seal / Poliuretano"]'); await a.waitForTimeout(300);
    const multi = await a.evaluate(() => ({ btn: document.querySelector('#lh-f-servicio .lh-multi-btn').textContent, filas: document.querySelectorAll('.lh-tabla tbody tr').length,
      esperado: _lhLeads.filter(l => ['Piso estampado', 'Grind and Seal / Poliuretano'].includes(l.servicio)).length, total: _lhLeads.length }));
    ok(multi.btn === 'Servicios (2)' && multi.filas === multi.esperado && multi.esperado < multi.total && multi.esperado > 1, 'Dos servicios a la vez: "Servicios (2)" y la tabla muestra los de ambos ' + JSON.stringify(multi));
    await a.click('body', { position: { x: 5, y: 5 } }); await a.waitForTimeout(200);
    ok(!(await a.isVisible('#lh-f-servicio .lh-multi-pop')), 'Al tocar fuera, la lista se cierra (el filtro se queda)');
    await a.evaluate(() => { lhSetFiltro('etapa', ['Cotización enviada', 'Ganado']); }); await a.waitForTimeout(200);
    const et = await a.evaluate(() => ({ filas: document.querySelectorAll('.lh-tabla tbody tr').length, esp: _lhLeads.filter(l => ['Piso estampado', 'Grind and Seal / Poliuretano'].includes(l.servicio) && ['Cotización enviada', 'Ganado'].includes(l.etapa)).length }));
    ok(et.filas === et.esp && et.esp > 0, 'Se combinan: 2 servicios × 2 etapas (' + et.filas + ')');
    await a.evaluate(() => lhLimpiarFiltros()); await a.waitForTimeout(200);
    await a.evaluate(async () => { await db.collection('home_leads').doc(_lhLeads.find(l => l.nombre === 'Rosa Uno').id).update({ promociones: true }); }); await a.waitForTimeout(600);
    await a.evaluate(() => lhSetFiltro('promos', ['si'])); await a.waitForTimeout(200);
    ok(await a.evaluate(() => Array.from(document.querySelectorAll('.lh-tabla tbody tr')).every(tr => /✓ Sí/.test(tr.innerText)) && document.querySelectorAll('.lh-tabla tbody tr').length >= 1), 'Filtro "Promociones": solo los que aceptaron');
    await a.evaluate(() => lhLimpiarFiltros()); await a.waitForTimeout(200);
    await a.screenshot({ path: path.join(OUT, 'leads-4-filtros.png') });

    // ═══ Plantillas: enviar a varios seleccionados ═══
    ok(await a.evaluate(() => getComputedStyle(document.getElementById('lh-sel-barra')).display === 'none'), 'Sin selección no se ve la barra de seleccionados');
    const ids = await a.evaluate(() => [_lhLeads.find(l => l.nombre === 'Rosa Uno').id, _lhLeads.find(l => l.nombre === 'Beto Dos').id, _lhLeads.find(l => l.nombre === 'Carla Tres').id]);
    for (const id of ids) await a.click('[data-lh-sel="' + id + '"]');
    ok(/3 leads seleccionados/.test(await a.textContent('#lh-sel-barra')), 'Barra: "3 leads seleccionados · 💬 Enviar plantilla"');
    await a.click('#lh-sel-barra .lh-btn-pri'); await a.waitForSelector('#lh-campania');
    const c1 = await a.evaluate(() => ({ tit: document.querySelector('#lh-campania .lh-hoja-tit').textContent, txt: document.getElementById('lh-camp-texto').value, quien: document.querySelector('.lh-camp-quien').innerText, al: document.getElementById('lh-campania').innerText }));
    ok(/Enviar plantilla a 2 leads/.test(c1.tit) && /1 sin teléfono/.test(c1.al), 'Carla (sin teléfono) queda fuera: "a 2 leads" ' + c1.tit);
    ok(/^Hola Rosa, soy .* de HOME by ROMSA/.test(c1.txt) && /HOME-20261203-005/.test(c1.txt) && /40 m²/.test(c1.txt) && /Rosa Uno/.test(c1.quien) && /📄 Cotización HOME-20261203-005\n🏠 .*· 40 m²\n💰 Total: \$20,000\.00 \(IVA incluido\)/.test(c1.txt) && !/Ver completa/.test(c1.txt), 'Plantilla de seguimiento con resumen de su cotización (folio, servicio, m², total); sin enlace, esa línea no va ' + JSON.stringify(c1.txt.slice(0, 120)));
    await a.screenshot({ path: path.join(OUT, 'leads-5-plantilla.png') });
    WA.length = 0;
    const [pop1] = await Promise.all([a.waitForEvent('popup', { timeout: 8000 }).catch(() => null), a.click('#lh-camp-enviar')]);
    await a.waitForTimeout(800);
    const u1 = decodeURIComponent(((pop1 && pop1.url()) || WA[0] || '').split('text=')[1] || '');
    ok(/^https:\/\/web\.whatsapp\.com\/send\?phone=526861000001&text=/.test((pop1 && pop1.url()) || WA[0] || '') && /Hola Rosa/.test(u1) && /%F0%9F%91%8B/.test((pop1 && pop1.url()) || WA[0] || '') && u1.includes('👋'), 'Abre WhatsApp Web (default) con el chat de Rosa y el mensaje; los emojis van bien codificados (👋)');
    if (pop1) await pop1.close();
    ok(/Beto Dos/.test(await a.textContent('.lh-camp-quien')) && /1 de 2 enviados/.test(await a.textContent('.lh-camp-progreso')), 'Pasa sola a la siguiente (Beto) · "1 de 2 enviados"');
    const rosaL = await leer(a, 'home_leads', ids[0]);
    ok(rosaL.ultimoMensaje && rosaL.ultimoMensaje.plantilla === 'Seguimiento de cotización' && (rosaL.mensajes || []).length === 1 && /💬 WhatsApp: «Seguimiento de cotización»/.test(rosaL.notas) && rosaL.proximoSeguimiento === iso(3), 'Queda anotado en el lead (nota, último mensaje) y su seguimiento pasa a dentro de 3 días');
    await a.click('#lh-campania .lh-camp-botones button:has-text("Omitir")'); await a.waitForTimeout(200);
    // Promoción: va a todos (aunque no hayan marcado la casilla), menos a quien pidió BAJA; lo de [corchetes] se completa antes
    await a.click('[data-lh-tpl="promo"]'); await a.waitForTimeout(200);
    const pr = await a.evaluate(() => ({ tit: document.querySelector('#lh-campania .lh-hoja-tit').textContent, al: document.getElementById('lh-campania').innerText }));
    ok(/Enviar plantilla a 2 leads/.test(pr.tit) && !/no recibir promociones/.test(pr.al) && /Completa antes de enviar: \[PROMOCIÓN\]/.test(pr.al) && /responde BAJA/.test(await a.inputValue('#lh-camp-texto')), 'Promoción: va a Rosa y a Beto (aunque Beto no marcó la casilla), pide completar [PROMOCIÓN] y trae "responde BAJA"');
    WA.length = 0; await a.click('#lh-camp-enviar'); await a.waitForTimeout(400);
    ok(!WA.length, 'Con [PROMOCIÓN] sin completar no abre WhatsApp');
    await a.fill('#lh-camp-texto', (await a.inputValue('#lh-camp-texto')).replace('[PROMOCIÓN]', '10% de descuento'));
    const [pop2] = await Promise.all([a.waitForEvent('popup', { timeout: 8000 }).catch(() => null), a.click('#lh-camp-enviar')]);
    await a.waitForTimeout(600);
    ok(/10% de descuento/.test(decodeURIComponent(((pop2 && pop2.url()) || WA[0] || '')) ), 'Ya completada, se envía con el texto editado');
    if (pop2) await pop2.close();
    // Beto responde "BAJA": se marca desde el envío y ya no le llegan promociones
    ok(/Beto Dos/.test(await a.textContent('.lh-camp-quien')), 'Sigue Beto en la promoción');
    await a.click('#lh-campania button:has-text("🚫 BAJA")'); await a.waitForTimeout(800);
    const bj = await a.evaluate(() => ({ tit: document.querySelector('#lh-campania .lh-hoja-tit').textContent, al: document.getElementById('lh-campania').innerText }));
    const betoL = await leer(a, 'home_leads', ids[1]);
    ok(/Enviar plantilla$/.test(bj.tit.trim()) && /1 pidió no recibir promociones/.test(bj.al) && betoL.promocionesBaja === true && betoL.promociones === false && /Pidió no recibir promociones/.test(betoL.notas || ''), 'Botón 🚫 BAJA: Beto queda marcado en su lead (y nota) y sale de la promoción');
    await a.click('[data-lh-tpl="' + await a.evaluate(() => _lhPlantillas.find(p => p.tipo === 'seguimiento').id) + '"]'); await a.waitForTimeout(200);
    ok(/Enviar plantilla a 2 leads/.test(await a.textContent('#lh-campania .lh-hoja-tit')), 'La BAJA solo aplica a promociones: los seguimientos sí le llegan');
    // Editor de plantillas
    await a.click('text=✏️ Editar o crear plantillas'); await a.waitForSelector('#lh-plantillas');
    ok((await a.$$('.lh-tpl-item')).length === 7, 'Vienen 7 plantillas sugeridas');
    await a.click('text=＋ Nueva plantilla'); await a.fill('#lh-tpl-nombre', 'Aviso de visita'); await a.fill('#lh-tpl-texto', 'Hola ');
    await a.click('.lh-tpl-var:has-text("Nombre")'); await a.type('#lh-tpl-texto', ', tu folio es '); await a.click('.lh-tpl-var:has-text("Folio")');
    ok(await a.inputValue('#lh-tpl-texto') === 'Hola {nombre}, tu folio es {folio}' && /^Hola \w+, tu folio es/.test(await a.textContent('#lh-tpl-vista')), 'Variables con un toque y vista previa con un lead real');
    // Formato de WhatsApp y emojis
    await a.fill('#lh-tpl-texto', 'Hola {nombre}, precio especial');
    await a.evaluate(() => { const t = document.getElementById('lh-tpl-texto'); t.focus(); t.selectionStart = 15; t.selectionEnd = 30; });
    await a.click('.lh-tpl-fmt[title^="Negritas"]');
    await a.evaluate(() => { const t = document.getElementById('lh-tpl-texto'); t.selectionStart = t.selectionEnd = t.value.length; });
    await a.click('.lh-tpl-emoji:has-text("🎉")');
    const fmt = await a.evaluate(() => ({ val: document.getElementById('lh-tpl-texto').value, html: document.getElementById('lh-tpl-vista').innerHTML, barraAntes: !!(document.querySelector('.lh-tpl-barra').compareDocumentPosition(document.getElementById('lh-tpl-texto')) & 4) }));
    ok(fmt.val === 'Hola {nombre}, *precio especial*🎉' && /<b>precio especial<\/b>🎉/.test(fmt.html) && fmt.barraAntes, 'Botones de formato y emojis arriba del mensaje; la vista previa muestra las negritas como en WhatsApp ' + JSON.stringify(fmt.val));
    await a.fill('#lh-tpl-texto', '_hoy_ ~$500~ ```x```'); await a.evaluate(() => _lhTplVista());
    ok(/<i>hoy<\/i> <s>\$500<\/s> <code>x<\/code>/.test(await a.innerHTML('#lh-tpl-vista')), 'Cursiva, tachado y monoespaciado en la vista previa');
    await a.fill('#lh-tpl-texto', 'Hola {nombre}, a meses sin intereses'); await a.click('#lh-tpl-guardar');
    ok(/sin intereses/.test(await a.textContent('#lh-tpl-error')), 'No deja guardar "sin intereses"');
    await a.fill('#lh-tpl-texto', 'Hola {nombre}, tu folio es {folio}'); await a.click('#lh-tpl-guardar'); await a.waitForTimeout(800);
    const guardadas = await a.evaluate(async () => (await db.collection('crm_config').doc('leads_plantillas').get()).data().plantillas.map(p => p.nombre));
    ok(guardadas.length === 8 && guardadas.includes('Aviso de visita'), 'Se guarda en el CRM (8 plantillas)');
    await a.evaluate(() => { lhCerrarPlantillas(); lhCerrarCampania(); lhSelTodos(false); });
    // Desde el detalle de un lead
    await a.evaluate(id => lhAbrirDetalle(id), ids[1]); await a.waitForTimeout(300);
    await a.click('#lh-d-plantilla'); await a.waitForSelector('#lh-campania');
    ok(/Beto Dos/.test(await a.textContent('.lh-camp-quien')) && !/de 2/.test(await a.textContent('#lh-campania .lh-hoja-tit')) && (await a.$$('.lh-camp-tpls .lh-pill')).length === 8, 'Desde el detalle: "💬 Plantilla" para ese lead, con la plantilla nueva en la lista');
    ok(await a.isChecked('#lh-d-baja') && !(await a.isChecked('#lh-d-promos')), 'En el detalle de Beto aparece marcado "🚫 Pidió no recibir promociones (BAJA)"');
    await a.evaluate(() => { lhCerrarCampania(); document.getElementById('lh-detalle')?.remove(); lhRender(); }); await a.waitForTimeout(300);
    await a.evaluate(() => lhSetFiltro('promos', ['baja'])); await a.waitForTimeout(200);
    const fb = await a.evaluate(() => Array.from(document.querySelectorAll('.lh-tabla tbody tr')).map(tr => tr.innerText));
    ok(fb.length === 1 && /Beto Dos/.test(fb[0]) && /🚫 Baja/.test(fb[0]), 'Filtro "🚫 Pidió no recibir": solo Beto, con la marca en la tabla');
    await a.evaluate(() => lhLimpiarFiltros()); await a.waitForTimeout(200);
    const filaR = await a.evaluate(id => (document.querySelector('.lh-tabla tr[data-lh-id="' + id + '"]') || {}).innerText || '', ids[0]);
    ok(/💬/.test(filaR), 'La tabla marca "💬 fecha" del último mensaje enviado');

    // ═══ Resumen, hoja de la cotización y flyer (para pegar con Ctrl + V) ═══
    const irmaId = await a.evaluate(async () => {
      const c = document.createElement('canvas'); c.width = 600; c.height = 850; const x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, 600, 850); x.fillStyle = '#0B1F3A'; x.fillRect(0, 0, 600, 160); x.fillStyle = '#fff'; x.font = 'bold 44px sans-serif'; x.fillText('HOME', 40, 100);
      x.fillStyle = '#0B1F3A'; x.font = 'bold 30px sans-serif'; x.fillText('COTIZACIÓN HOME-20261206-017', 40, 230); x.font = '24px sans-serif'; x.fillText('Total $12,345.00', 40, 290);
      await db.collection('enlaces_cotizacion').doc('HOME-20261206-017-ABCD').set({ folio: 'HOME-20261206-017', paginas: [c.toDataURL('image/jpeg', 0.8)], cotizacionId: 'cI' });
      await db.collection('cotizaciones').doc('cI').set({ enlaceCodigo: 'HOME-20261206-017-ABCD', enlaceCliente: 'https://romsaindustrial-obras.com/c/#HOME-20261206-017-ABCD', ivaIncluido: true }, { merge: true });
      return _lhLeads.find(l => l.nombre === 'Irma Nueve').id;
    });
    await a.waitForFunction(() => (cotizaciones.find(c => c.id === 'cI') || {}).enlaceCodigo, null, { timeout: 10000 }).catch(() => {});
    // Flyer en la plantilla de seguimiento
    await a.evaluate(() => lhAbrirPlantillas('seguimiento')); await a.waitForSelector('#lh-plantillas');
    const flyerPng = await a.evaluate(() => { const c = document.createElement('canvas'); c.width = 1080; c.height = 1350; const x = c.getContext('2d');
      const g = x.createLinearGradient(0, 0, 0, 1350); g.addColorStop(0, '#0B1F3A'); g.addColorStop(1, '#1E5BA8'); x.fillStyle = g; x.fillRect(0, 0, 1080, 1350);
      x.fillStyle = '#C36F4A'; x.fillRect(80, 520, 920, 8); x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = 'bold 90px sans-serif'; x.fillText('HOME by ROMSA', 540, 300);
      x.font = 'bold 150px sans-serif'; x.fillText('10% OFF', 540, 760); x.font = '54px sans-serif'; x.fillText('en tu piso estampado', 540, 880); x.font = '40px sans-serif'; x.fillText('Diciembre 2026', 540, 1180);
      return c.toDataURL('image/png').split(',')[1]; });
    await a.setInputFiles('#lh-plantillas input[type=file]', { name: 'flyer.png', mimeType: 'image/png', buffer: Buffer.from(flyerPng, 'base64') });
    await a.waitForSelector('#lh-tpl-flyer img', { timeout: 10000 }).catch(() => {});
    const plant = await a.evaluate(async () => (await db.collection('crm_config').doc('leads_plantillas').get()).data().plantillas.find(p => p.id === 'seguimiento'));
    const fl = plant && plant.flyerId ? await leer(a, 'leads_flyers', plant.flyerId) : null;
    ok(fl && /^data:image\/jpeg;base64,/.test(fl.img) && fl.img.length < 900000 && await a.isVisible('#lh-tpl-flyer img'), 'Editor: "📷 Subir flyer" lo guarda (JPEG reducido) y lo muestra');
    await a.screenshot({ path: path.join(OUT, 'leads-7-flyer-editor.png') });
    await a.evaluate(() => lhCerrarPlantillas());
    // Enviar a Irma: resumen con enlace + flyer + hoja de la cotización
    await a.evaluate(id => lhAbrirCampania([id]), irmaId); await a.waitForSelector('#lh-camp-adj .lh-camp-img img', { timeout: 15000 }).catch(() => {});
    await a.waitForTimeout(600);
    const adj = await a.evaluate(() => ({ txt: document.getElementById('lh-camp-texto').value, imgs: Array.from(document.querySelectorAll('#lh-camp-adj [data-lh-adj]')).map(d => d.dataset.lhAdj), sel: (document.querySelector('#lh-camp-adj input:checked') || {}).value }));
    ok(/📄 Cotización HOME-20261206-017/.test(adj.txt) && /💰 Total: \$12,345\.00 \(IVA incluido\)/.test(adj.txt) && /🗓️ Válida hasta el /.test(adj.txt) && /👉 Ver completa: https:\/\/romsaindustrial-obras\.com\/c\/#HOME-20261206-017-ABCD/.test(adj.txt), 'Resumen con folio, total, vigencia y "Ver completa" con su enlace');
    ok(JSON.stringify(adj.imgs) === '["flyer","hoja"]' && adj.sel === 'flyer', 'Imágenes para pegar: flyer de la plantilla (marcado) y hoja de su cotización');
    await a.screenshot({ path: path.join(OUT, 'leads-6-adjuntos.png') });
    const [pop3] = await Promise.all([a.waitForEvent('popup', { timeout: 8000 }).catch(() => null), a.click('#lh-camp-enviar')]);
    await a.waitForTimeout(700);
    const clip = await a.evaluate(async () => { try{ const it = await navigator.clipboard.read(); if(!it.length || it[0].types.indexOf('image/png') < 0) return null; const b = await it[0].getType('image/png'); const bm = await createImageBitmap(b); return { w: bm.width, h: bm.height }; }catch(e){ return 'error: ' + e.message; } });
    ok(clip && clip.w === 960 && clip.h === 1200, 'Al "Abrir WhatsApp" el flyer (reducido a 1200 px) queda copiado (PNG) para pegar con Ctrl + V ' + JSON.stringify(clip));
    ok(/^https:\/\/web\.whatsapp\.com\/send\?phone=526861000009&text=/.test((pop3 && pop3.url()) || WA[WA.length - 1] || ''), 'Y se abre el chat de Irma con el texto');
    // Elegir la app de WhatsApp (se recuerda) y "Copiar texto"
    await a.evaluate(id => lhAbrirCampania([id]), irmaId); await a.waitForSelector('#lh-camp-texto');
    await a.check('input[name="lh-wa-dest"][value="app"]'); await a.waitForTimeout(600);
    ok(/el mensaje se copia y lo pegas con Ctrl \+ V/.test(await a.textContent('#lh-campania')) && await a.evaluate(() => _waUrl('526861000009', '') === 'https://wa.me/526861000009'), '"App de WhatsApp": avisa que el mensaje se copia y se pega');
    WA.length = 0;
    const [pop4] = await Promise.all([a.waitForEvent('popup', { timeout: 8000 }).catch(() => null), a.click('#lh-camp-enviar')]);
    await a.waitForTimeout(800);
    const urlApp = (pop4 && pop4.url()) || WA[WA.length - 1] || '';
    const txtApp = await a.evaluate(async () => { try{ return await navigator.clipboard.readText(); }catch(e){ return 'error ' + e.message; } });
    ok(urlApp === 'https://wa.me/526861000009' && /^Hola Irma/.test(txtApp) && txtApp.includes('📄 Cotización HOME-20261206-017') && txtApp.includes('👋'), 'Con la app: abre el chat SIN texto en el enlace (ahí se dañan los emojis) y deja el mensaje copiado con sus emojis ' + urlApp);
    const paso = await a.evaluate(() => ({ vis: !!document.querySelector('.lh-camp-paso'), txt: (document.querySelector('.lh-camp-paso') || {}).innerText || '', quien: document.querySelector('.lh-camp-quien').innerText }));
    ok(paso.vis && /pega con Ctrl \+ V/.test(paso.txt) && /Copiar flyer/.test(paso.txt) && /Irma/.test(paso.quien), 'Se queda en Irma con los pasos: 1) pega el mensaje, 2) "📋 Copiar flyer"');
    await a.screenshot({ path: path.join(OUT, 'leads-8-app-pasos.png') });
    await a.click('#lh-camp-paso2'); await a.waitForTimeout(600);
    const clipApp = await a.evaluate(async () => { try{ const it = await navigator.clipboard.read(); const b = await it[0].getType('image/png'); const bm = await createImageBitmap(b); return { w: bm.width, h: bm.height }; }catch(e){ return 'error: ' + e.message; } });
    ok(clipApp && clipApp.w === 960 && /Imagen copiada/.test(await a.textContent('#lh-camp-paso2')), 'Paso 2: copia el flyer para pegarlo después del mensaje ' + JSON.stringify(clipApp));
    await a.click('.lh-camp-paso button:has-text("Listo")'); await a.waitForTimeout(300);
    ok(!(await a.$('.lh-camp-paso')), '"Listo" cierra los pasos');
    if (pop4) await pop4.close();
    await a.check('input[name="lh-wa-dest"][value="web"]'); await a.waitForTimeout(200);
    ok(await a.evaluate(() => localStorage.getItem('romsa_wa_destino')) === 'web', 'La elección se recuerda en este equipo');
    await a.click('#lh-campania button:has-text("Copiar texto")'); await a.waitForTimeout(300);
    const txtClip = await a.evaluate(async () => { try{ return await navigator.clipboard.readText(); }catch(e){ return 'error ' + e.message; } });
    ok(/^Hola Irma/.test(txtClip) && txtClip.includes('📄 Cotización HOME-20261206-017'), '"📋 Copiar texto" copia el mensaje con sus emojis');
    await a.evaluate(() => lhCerrarCampania());
    if (pop3) await pop3.close();
    await a.evaluate(id => lhAbrirCampania([id]), irmaId); await a.waitForSelector('#lh-camp-adj [data-lh-adj="hoja"] button', { timeout: 15000 }).catch(() => {});
    await a.click('#lh-camp-adj [data-lh-adj="hoja"] button'); await a.waitForTimeout(600);
    const clip2 = await a.evaluate(async () => { try{ const it = await navigator.clipboard.read(); const b = await it[0].getType('image/png'); const bm = await createImageBitmap(b); return { w: bm.width, h: bm.height }; }catch(e){ return 'error: ' + e.message; } });
    ok(clip2 && clip2.w === 600 && clip2.h === 850, '"📋 Copiar" de la hoja de la cotización la copia para pegarla también ' + JSON.stringify(clip2));
    await a.evaluate(() => lhCerrarCampania());

    ok(!a.errs.filter(e => !/ResizeObserver/.test(e)).length, 'Sin errores de JavaScript ' + a.errs.join(' | ').slice(0, 300));
  } catch (e) { console.error(e); ok(false, 'Excepción: ' + e.message); }
  finally { await b.close(); srv.kill(); }
  console.log(R.join('\n'));
  const f = R.filter(x => x.startsWith('FAIL')).length;
  console.log('\n' + (R.length - f) + '/' + R.length + ' PASS');
  process.exit(f ? 1 : 0);
})();
