// Cotización automática HOME (Cotizaciones → 🏠 Cotización automática).
// Emuladores de Auth, Firestore y Storage; nunca producción. Vista de celular.
// Uso: firebase emulators:exec --project romsa-industrial "node prueba_cot_auto.js <index.html>"
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const path = require('path'), fs = require('fs'), { execSync } = require('child_process');
const HTML = process.argv[2] || '/home/user/romsa-seg/index.html';
const SDK = path.join(__dirname, 'node_modules/firebase');
const LIBS = { 'html2canvas.min.js': 'node_modules/html2canvas/dist/html2canvas.min.js', 'jspdf.umd.min.js': 'node_modules/jspdf/dist/jspdf.umd.min.js' };
const OUT = path.join(__dirname, 'capturas'); fs.mkdirSync(OUT, { recursive: true });
const SIN_REGLA = process.env.SIN_REGLA === '1';
const R = []; const ok = (c, l) => { R.push((c ? 'PASS' : 'FAIL') + ' - ' + l); if (!c) console.error('FAIL:', l); };
const BRILLO = 'Renovación de piso estampado - Brillo', COLOR = 'Renovación de piso estampado - Color';
const DESC_COLOR = 'Renovación de piso estampado - Aplicación de 2 capas de poliuretano alifático pigmentado, resistente a rayos UV y exteriores.\n\n* Incluye preparación de superficie, limpieza y todo lo necesario para su correcta ejecución.';
const DESC_BRILLO = DESC_COLOR.replace('pigmentado', 'transparente');

async function contexto(b, movil){
  const ctx = await b.newContext(movil ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, acceptDownloads: true } : { viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  await ctx.route('**/*', r => { const u = r.request().url(); const m = u.match(/gstatic\.com\/firebasejs\/[\d.]+\/(firebase-[\w-]+\.js)/);
    if (m) return r.fulfill({ path: path.join(SDK, m[1]), contentType: 'application/javascript' });
    const lib = Object.keys(LIBS).find(k => u.includes('cdnjs.cloudflare.com') && u.endsWith(k));
    if (lib) return r.fulfill({ path: path.join(__dirname, LIBS[lib]), contentType: 'application/javascript' });
    if (/^(file|data|blob):/.test(u) || /^http:\/\/(127\.0\.0\.1|localhost):(9099|8085|9199|8765)\//.test(u)) return r.continue(); return r.abort(); });
  await ctx.addInitScript(() => {
    let real; Object.defineProperty(window, 'firebase', { configurable: true, get(){ return real; }, set(v){ real = v; const init = v.initializeApp.bind(v);
      v.initializeApp = (...a) => { const app = init(...a); try{ if(v.auth) app.auth().useEmulator('http://127.0.0.1:9099', { disableWarnings: true }); }catch(e){} try{ app.firestore().useEmulator('127.0.0.1', 8085); }catch(e){} try{ if(v.storage) app.storage().useEmulator('127.0.0.1', 9199); }catch(e){} return app; }; } });
  });
  return ctx;
}
async function entrar(p, email){
  await p.evaluate(async email => { await firebase.auth().createUserWithEmailAndPassword(email, 'secreta123').catch(() => {}); await firebase.auth().signInWithEmailAndPassword(email, 'secreta123'); }, email);
  await p.waitForFunction(() => typeof window._costeoAcceso === 'boolean' && getComputedStyle(document.getElementById('login-screen')).display === 'none', null, { timeout: 25000 }).catch(() => {});
  await p.waitForTimeout(1500);
}

(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ESC = process.env.ESCRITORIO === '1';
  const ctx = await contexto(b, !ESC);
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(String(e))); p.dialogos = []; p.on('dialog', d => { p.dialogos.push(d.message()); d.accept(); });
  await p.goto('file://' + HTML); await p.waitForTimeout(700); await entrar(p, 'lzuniga@romsaindustrial.com');
  await p.evaluate(async () => {
    selectModule('costeo'); await new Promise(r => setTimeout(r, 800));
    if (!_costeoMateriales.length) await seedCosteoMateriales(); if (!_costeoMO.length) await seedCosteoMO();
    await costeoMoRef.doc('mo_pol2').set({ id: 'mo_pol2', nombre: 'POLIURETANO 2 MANOS - PISO ESTAMPADO', costoPorUnidad: 135, unidad: 'm²', utilSug: 100 });
    await costeoMaterialesRef.doc('mat_easy_clear').set({ id: 'mat_easy_clear', nombre: 'EASY CLEAR GALON', precio: 1204, presentacion: 'galón', rendimientos: [] });
    await costeoMaterialesRef.doc('mat_easy_color').set({ id: 'mat_easy_color', nombre: 'EASY COLOR GALON', precio: 1204, presentacion: 'galón', rendimientos: [] });
  });
  await p.waitForFunction(() => _costeoMO.some(m => m.id === 'mo_pol2') && _costeoMateriales.some(m => m.id === 'mat_easy_color') && _cotCatalogoCargado, null, { timeout: 15000 }).catch(() => {});

  // ═══ Pestaña ═══
  await p.evaluate(() => selectModule('cotizaciones')); await p.waitForTimeout(500);
  ok(await p.isVisible('#cot-subtab-btn-auto'), 'Admin: aparece la pestaña "🏠 Cotización automática" en Cotizaciones');
  await p.click('#cot-subtab-btn-auto'); await p.waitForTimeout(300);
  ok(await p.isVisible('#cot-subtab-auto') && await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'Se abre el formulario, sin desplazamiento horizontal (' + (ESC ? 'computadora 1280 px' : 'celular 390 px') + ')');

  const llenar = async (sis, m2, rep, prep, nombre, extra) => {
    await p.evaluate(() => cotAutoNueva());
    await p.click('#ca-sistema .ca-op[data-v="' + sis + '"]');
    await p.fill('#ca-m2', String(m2)); await p.fill('#ca-nombre', nombre || 'Cliente Prueba');
    if (extra && extra.dir) await p.fill('#ca-direccion', extra.dir);
    if (extra && extra.tel) await p.fill('#ca-tel', extra.tel);
    if (rep) await p.click('#ca-rep .ca-op[data-v="' + rep + '"]');
    if (prep) await p.click('#ca-prep .ca-op[data-v="' + prep + '"]');
    await p.waitForTimeout(150);
  };
  const nums = () => p.evaluate(() => { const n = _cotAutoNumeros(_cotAutoDatos()); const r2 = x => Math.round(x * 100) / 100; return { costo: r2(n.t.costo), precio: r2(n.t.precio), util: r2(n.t.utilidad), m2: n.precioM2, m2Cli: n.precioM2Cliente, total: n.total, mo: n.s.partidas.find(x => x.autoReceta && x.autoReceta.rol === 'mo'), rs: n.s.partidas.find(x => x.cotAuto && x.cotAuto.rol === 'rapidset'), n: n.s.partidas.length }; });

  // ═══ Cálculo ═══
  await llenar(BRILLO, 68, 'no', 'baja');
  let n = await nums();
  ok(n.costo === 15916 && n.precio === 27851.2 && n.util === 11935.2 && n.m2 === 409.58 && n.n === 5, 'Brillo 68 m², sin reparaciones, preparación baja: igual a tu costeo (costo $15,916 · precio $27,851.20 · $409.58/m² sin IVA)');
  const prev = await p.evaluate(() => document.getElementById('ca-preview').textContent);
  ok(n.m2Cli === 442.35 && Math.abs(n.total - 30079.8) < 0.01 && /442\.35/.test(prev) && /30,079\.80/.test(prev) && /11,935\.20/.test(prev), 'Vista previa: $442.35/m² con IVA, total cliente $30,079.80, utilidad $11,935.20');
  await p.screenshot({ path: path.join(OUT, (ESC ? 'esc-' : '') + 'cot-auto-formulario.png'), fullPage: true });
  await p.click('#ca-prep .ca-op[data-v="moderada"]'); n = await nums();
  ok(n.costo === 15916 && n.precio === 27851.2, 'Preparación moderada: sin cambios');
  await p.click('#ca-rep .ca-op[data-v="1"]'); n = await nums();
  ok(n.costo === 16516 && n.precio === 28451.2 && n.rs.cantidad === 1 && n.rs.costoUnit === 600 && n.rs.precioUnit === 600 && n.mo.costoUnit === 135 && n.mo.precioUnit === 270, '1 saco de Rapid Set: +$600 al costo y al precio; MO sigue $135 / $270');
  await p.click('#ca-rep .ca-op[data-v="2"]'); n = await nums();
  ok(n.rs.cantidad === 2 && n.mo.costoUnit === 150 && n.mo.precioUnit === 285 && n.costo === 15916 + 1200 + 68 * 15 && n.precio === 27851.2 + 1200 + 68 * 15, '2 sacos: +$1,200 y MO $150 / $285 por m² (costo $' + n.costo + ', precio $' + n.precio + ')');
  await p.click('#ca-prep .ca-op[data-v="detallada"]'); const n2 = await nums();
  ok(n2.costo === n.costo && n2.precio === n.precio && n2.mo.costoUnit === 150, '2 sacos + preparación muy detallada: la MO se queda en $150 / $285 (no se suma)');
  await p.click('#ca-rep .ca-op[data-v="no"]'); n = await nums();
  ok(n.mo.costoUnit === 150 && n.mo.precioUnit === 285 && !n.rs && n.costo === 15916 + 68 * 15, 'Solo preparación muy detallada: MO $150 / $285, sin Rapid Set');
  await llenar(BRILLO, 150, 'no', 'baja');
  ok(/fuera de los rangos/.test(await p.evaluate(() => document.getElementById('ca-preview').textContent)), '150 m²: aviso de fuera de rango');

  // ═══ Validación ═══
  const nCot0 = await p.evaluate(async () => (await db.collection('cotizaciones').get()).size);
  await llenar(COLOR, 45, null, 'baja');
  await p.click('#ca-btn-generar'); await p.waitForTimeout(800);
  ok(await p.evaluate(async () => (await db.collection('cotizaciones').get()).size) === nCot0, 'Sin contestar la pregunta 1 no genera nada');

  // ═══ Generar ═══
  await llenar(COLOR, 45, '1', 'detallada', 'Ana Ruiz', { dir: 'Calle Sauce 123, Col. Jardines', tel: '686 123 4567' });
  const esperado = await nums();
  await p.click('#ca-btn-generar');
  await p.waitForFunction(() => /Cotización HOME-|No se completó/.test(document.getElementById('ca-resultado').textContent), null, { timeout: 60000 }).catch(() => {});
  const res = await p.evaluate(() => ({ txt: document.getElementById('ca-resultado').textContent, wa: document.getElementById('ca-res-wa')?.href || '', u: _cotAutoUltimo && { cot: _cotAutoUltimo.cot.id, costeo: _cotAutoUltimo.costeo.id, url: _cotAutoUltimo.url, err: _cotAutoUltimo.errorSubida, size: _cotAutoUltimo.archivo && _cotAutoUltimo.archivo.size } }));
  ok(res.u && res.u.cot && !/No se completó/.test(res.txt), 'Generar: termina y muestra el resultado (' + res.txt.slice(0, 90) + ')');
  const leer = (col, id) => p.evaluate(async ([c, i]) => (await db.collection(c).doc(i).get({ source: 'server' })).data(), [col, id]);
  const cot = await leer('cotizaciones', res.u.cot), cos = await leer('costeos', res.u.costeo);
  ok(cos && cos.modalidad === 'home' && cos.sistemas[0].nombre === COLOR && cos.sistemas[0].cantidad === 45 && cos.sistemas[0].partidas.length === 6 && Math.abs(cos.costoTotal - esperado.costo) < 0.01 && Math.abs(cos.precioTotal - esperado.precio) < 0.01,
    'Costeo HOME guardado: Color, 45 m², 5 elementos + Rapid Set, costo $' + cos.costoTotal + ', precio $' + cos.precioTotal);
  ok(cos.cotAuto && cos.cotAuto.reparacion === '1' && cos.cotAuto.preparacion === 'detallada' && cos.cotAuto.cotizacionId === res.u.cot && cos.folioCotizacionGenerada === cot.folio, 'El costeo guarda las respuestas y queda vinculado a la cotización');
  const pt = cot.partidas[0];
  ok(cot.modalidad === 'home' && /^HOME-/.test(cot.folio) && cot.folio !== cos.folio && cot.estado === 'pendiente' && cot.ivaIncluido === true && cot.costeoIdOrigen === res.u.costeo, 'Cotización HOME pendiente, folio ' + cot.folio + ' (costeo ' + cos.folio + '), IVA incluido, vinculada al costeo');
  ok(cot.partidas.length === 1 && pt.servicio === 'Renovación de Piso Estampado - Color de elección' && pt.desc === DESC_COLOR && pt.qty === 45 && pt.unit === 'm²' && pt.precio === esperado.m2, 'Concepto: título "' + pt.servicio + '", tu descripción, 45 m², $' + pt.precio + '/m² sin IVA');
  ok(cot.atencion === 'Ana Ruiz' && cot.empresa === 'Ana Ruiz' && cot.tel === '686 123 4567' && /Calle Sauce 123/.test(cot.proyecto) && /2-3 días en área libre/.test(cot.condTiempo) && /0\.1%/.test(cot.condPago), 'Cliente, teléfono, dirección en el proyecto y condiciones generales HOME');
  ok(Math.abs(cot.granTotal - esperado.total) < 0.01, 'Gran total $' + cot.granTotal + ' = vista previa');
  ok(res.u.url && /cotizaciones_pdf/.test(res.u.url) && cot.pdfUrl === res.u.url, 'PDF subido a Storage (cotizaciones_pdf/…) y enlace guardado en la cotización');
  const descarga = await p.evaluate(async u => { const r = await fetch(u); const bl = await r.blob(); return { st: r.status, tipo: bl.type, size: bl.size }; }, res.u.url);
  ok(descarga.st === 200 && descarga.size === res.u.size && descarga.size > 20000, 'El enlace descarga el PDF (' + descarga.size + ' bytes)');
  const wa = decodeURIComponent(res.wa);
  ok(res.wa.startsWith('https://wa.me/526861234567?text=') && wa.includes(cot.folio) && wa.includes('Ana Ruiz') && wa.includes(await p.evaluate(() => _cotAutoUltimo.enlace || '')) && !/firebasestorage|:9199\//.test(wa) && !/IVA incluido|Total:/.test(wa), 'Botón WhatsApp: número 52 686 123 4567 con mensaje, folio y enlace del dominio (nunca la dirección de Firebase)');
  await p.fill('#ca-res-tel', '6869998877'); await p.waitForTimeout(100);
  ok((await p.evaluate(() => document.getElementById('ca-res-wa').href)).startsWith('https://wa.me/526869998877?'), 'Cambiar el número en el resultado actualiza el botón de WhatsApp');
  await p.screenshot({ path: path.join(OUT, 'cot-auto-resultado.png'), fullPage: false });
  await p.evaluate(() => document.getElementById('ca-resultado').scrollIntoView({ block: 'start' }));
  await p.screenshot({ path: path.join(OUT, (ESC ? 'esc-' : '') + 'cot-auto-resultado.png') });
  // PDF: descargar y revisar
  const dlInfo = await p.evaluate(() => { let hit = null; const orig = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function(){ hit = { download: this.download, blob: this.href.startsWith('blob:') }; }; try { cotAutoDescargar(); } finally { HTMLAnchorElement.prototype.click = orig; } return hit; });
  const b64 = await p.evaluate(async () => { const buf = new Uint8Array(await _cotAutoUltimo.archivo.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000)); return btoa(s); });
  const pdfPath = path.join(OUT, 'cot-auto.pdf'); fs.writeFileSync(pdfPath, Buffer.from(b64, 'base64'));
  const dl = { suggestedFilename: () => dlInfo && dlInfo.download };
  ok(dlInfo && dlInfo.blob && /^Cotización HOME-\d{8}-\d{3} - Ana Ruiz\.pdf$/.test(dlInfo.download), '"Descargar" entrega el archivo "' + (dlInfo && dlInfo.download) + '"');
  const info = execSync('pdfinfo "' + pdfPath + '"').toString();
  const paginas = parseInt((info.match(/Pages:\s+(\d+)/) || [])[1] || '0', 10);
  ok(/A4|595\.\d* x 841/.test(info) && paginas >= 1, 'PDF descargado: ' + paginas + ' página(s) A4 (' + dl.suggestedFilename() + ')');
  const txt = execSync('pdftotext "' + pdfPath + '" - 2>/dev/null || true').toString();
  execSync('pdftoppm -r 70 -png "' + pdfPath + '" "' + path.join(OUT, 'cot-auto-pag') + '"');

  const html = await p.evaluate(async id => (await _cotHtmlPdf(cotizaciones.find(c => c.id === id) || _cotAutoUltimo.cot)).html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '), res.u.cot);
  ok(html.includes('Calle Sauce 123, Col. Jardines') && html.includes('Renovación de Piso Estampado - Color de elección') && html.includes('poliuretano alifático pigmentado') && !/\bSubtotal\b/.test(html) && !/\bIVA\b/.test(html.replace(/IVA\s+incluido/gi, '')), 'PDF: dirección del cliente, título y descripción; sin Subtotal ni IVA desglosado');
  ok(html.includes('Precio Cerrado — sin cambios') && html.includes('Supervisión profesional durante la obra') && !html.includes('sin sorpresas') && !html.includes('Reporte de Avance de Obra en tiempo real'), 'Leyenda HOME: "Precio Cerrado — sin cambios · Supervisión profesional durante la obra"');
  const a4 = await p.evaluate(() => _pdfDocA4('<html><head></head><body><div id="doc"></div></body></html>'));
  ok(/text-size-adjust:100%/.test(a4) && /format-detection" content="telephone=no/.test(a4) && /max-height:999999px/.test(a4), 'PDF del celular: sin agrandado automático de letra ni teléfonos como enlace');
  // Cortes de una hoja más alta que A4: siempre al final de una cláusula completa
  const cortes = await p.evaluate(() => {
    const h = document.createElement('div'); h.style.cssText = 'position:absolute;left:-9999px;top:0;width:794px;';
    for (let i = 0; i < 9; i++) h.innerHTML += '<div class="cot-clausula" style="padding:10px 0"><div class="cot-clausula-titulo" style="height:20px">' + (i + 1) + '. TITULO</div><div class="cot-clausula-texto"><div class="cot-renglon" style="height:150px">texto</div></div></div>';
    document.body.appendChild(h);
    const alto = Math.ceil(h.getBoundingClientRect().height);
    const top = h.getBoundingClientRect().top;
    const finales = [...h.querySelectorAll('.cot-clausula')].map(c => Math.round(c.getBoundingClientRect().bottom - top));
    const titulos = [...h.querySelectorAll('.cot-clausula-titulo')].map(c => Math.round(c.getBoundingClientRect().bottom - top));
    const cs = _pdfCortes(h, alto); h.remove();
    return { cs, finales, titulos, alto };
  });
  ok(cortes.cs.length >= 2 && cortes.cs.slice(0, -1).every(([, y1]) => cortes.finales.includes(y1) && !cortes.titulos.includes(y1)), 'Una hoja de cláusulas más alta que A4 se corta solo al final de una cláusula, nunca entre su título y su texto (' + JSON.stringify(cortes.cs) + ')');
  const share = await p.evaluate(async () => { let args = null; const nav = navigator; const o1 = nav.share, o2 = nav.canShare; nav.share = async a => { args = a; }; nav.canShare = () => true; try { await cotAutoCompartir(); } finally { nav.share = o1; nav.canShare = o2; } return args && { files: args.files.length, text: 'text' in args, url: 'url' in args, name: args.files[0].name }; });
  ok(share && share.files === 1 && !share.text && !share.url, '"Compartir PDF" manda solo el archivo (sin texto ni enlace "blob:")');
  // ═══ Enlace corto (romsaindustrial-obras.com/c/#CÓDIGO) ═══
  const enl = await p.evaluate(() => ({ enlace: _cotAutoUltimo.enlace, aviso: _cotAutoUltimo.avisoEnlace || '', msg: _cotAutoMensajeWa(), txt: document.getElementById('ca-resultado').textContent }));
  const meta = await p.evaluate(async () => { const r = storage.ref().child((await db.collection('cotizaciones').doc(_cotAutoUltimo.cot.id).get({ source: 'server' })).data().pdfRuta); const m = await r.getMetadata(); return { ruta: m.fullPath, disp: m.contentDisposition }; });
  ok(/^cotizaciones_pdf\/[\w-]+\/cotizacion-HOME-\d{8}-\d{3}\.pdf$/.test(meta.ruta) && decodeURIComponent(meta.disp.split("''")[1] || '') === 'Cotización ' + cot.folio + ' - Ana Ruiz.pdf', 'PDF en Storage: ruta sin acentos y nombre de descarga con acentos ("' + decodeURIComponent(meta.disp.split("''")[1] || '') + '")');
  if (SIN_REGLA) {
    ok(!enl.enlace && !enl.msg.includes(res.u.url) && !/firebasestorage|:9199\//.test(enl.msg) && /va sin enlace/.test(enl.txt) && /Compartir PDF/.test(enl.txt), 'Sin la regla publicada: el mensaje va sin enlace (nunca la dirección de Firebase) y avisa usar "Compartir PDF"');
  } else {
    const m = enl.enlace.match(/^https:\/\/romsaindustrial-obras\.com\/c\/#((HOME-\d{8}-\d{3})-[2-9A-HJ-NP-Z]{4})$/);
    ok(!!m && m[2] === cot.folio, 'Enlace con el folio + 4 caracteres al azar: ' + enl.enlace);
    ok(enl.msg === 'Hola Ana Ruiz, te compartimos tu cotización ' + cot.folio + ' de HOME by ROMSA:\nRenovación de Piso Estampado - Color de elección · 45 m²\n\nVéala y descárguela aquí: ' + enl.enlace, 'Mensaje de WhatsApp con el texto de HOME, sin total ni IVA');
    ok(enl.msg.includes(enl.enlace) && !enl.msg.includes('firebasestorage'), 'El mensaje de WhatsApp lleva el enlace corto (no el de firebasestorage)');
    const ed = await leer('enlaces_cotizacion', m[1]);
    ok(Array.isArray(ed.paginas) && ed.paginas.length === paginas && ed.paginas.every(u => u.startsWith('data:image/jpeg;base64,')) && ed.paginas.join('').length <= 850000, 'El enlace lleva las ' + (ed.paginas || []).length + ' hojas como imagen (' + Math.round((ed.paginas || []).join('').length / 1024) + ' KB, dentro del límite)');
    ok(meta.disp.startsWith('attachment;'), 'El PDF en Storage se marca para descargarse (no se abre la dirección de Firebase)');
    ok(ed && ed.url === res.u.url && ed.folio === cot.folio && ed.cliente === 'Ana Ruiz' && ed.direccion === 'Calle Sauce 123, Col. Jardines' && Math.abs(ed.total - cot.granTotal) < 0.01 && ed.m2 === 45 && (await leer('cotizaciones', res.u.cot)).enlaceCliente === enl.enlace, 'Documento del enlace con PDF, folio, cliente, m² y total; la cotización guarda su enlace');
    // Página del cliente: sin sesión, en un contexto aparte, servida como en el dominio
    const srv = require('child_process').spawn('python3', ['-m', 'http.server', '8765', '--bind', '127.0.0.1'], { cwd: path.dirname(HTML), stdio: 'ignore' });
    await new Promise(r => setTimeout(r, 1200));
    try {
      const cctx = await contexto(b, true);
      const cp = await cctx.newPage(); const cerr = []; cp.on('pageerror', e => cerr.push(String(e)));
      await cp.goto('http://127.0.0.1:8765/c/#' + m[1].toLowerCase()); await cp.waitForSelector('#ok:not(.oculto), #error:not(.oculto)', { timeout: 15000 }).catch(() => {});
      const hojasPag = await cp.evaluate(async () => { const imgs = [...document.querySelectorAll('#hojas-img img')]; imgs.forEach(i => i.loading = 'eager'); await Promise.race([Promise.all(imgs.map(i => i.decode().catch(() => {}))), new Promise(r => setTimeout(r, 8000))]); return { n: imgs.length, anchos: imgs.map(i => i.naturalWidth), visible: !document.getElementById('hojas').classList.contains('oculto'), btn: document.getElementById('pdf').textContent, target: document.getElementById('pdf').getAttribute('target'), btn2: document.getElementById('pdf2').href }; });
      ok(hojasPag.visible && hojasPag.n === paginas && hojasPag.anchos.every(w => w === 1000) && /Descargar PDF/.test(hojasPag.btn) && !hojasPag.target && !/firebasestorage|:9199\//.test(hojasPag.btn2), 'La página muestra las ' + hojasPag.n + ' hojas de la cotización y "Descargar PDF" no apunta a la dirección de Firebase');
      { const [dl] = await Promise.all([cp.waitForEvent('download', { timeout: 20000 }), cp.click('#pdf')]);
        ok(/^Cotizacion HOME-\d{8}-\d{3} - Ana Ruiz\.pdf$/.test(dl.suggestedFilename()) && /^blob:/.test(dl.url()), '"Descargar PDF" baja el archivo con su nombre (' + dl.suggestedFilename() + ') sin mostrar la dirección de Firebase'); }
      const datosPag = await cp.evaluate(() => ({ at: document.getElementById('atencion').textContent, dir: document.getElementById('direccion').textContent, dirVis: !document.getElementById('fila-direccion').classList.contains('oculto'), txt: document.body.innerText }));
      ok(datosPag.at === 'Ana Ruiz' && datosPag.dir === 'Calle Sauce 123, Col. Jardines' && datosPag.dirVis && /Atención:/.test(datosPag.txt) && /Dirección:/.test(datosPag.txt) && !/IVA incluido|\bIVA\b/.test(datosPag.txt) && !/Para Ana/.test(datosPag.txt), 'Página: Atención y Dirección, sin "IVA incluido"');
      const pag = await cp.evaluate(() => ({ ok: !document.getElementById('ok').classList.contains('oculto'), folio: document.getElementById('folio').textContent, titulo: document.getElementById('titulo').textContent, total: document.getElementById('total').textContent, m2: document.getElementById('m2').textContent, pdf: document.getElementById('pdf').href, wa: document.querySelector('.js-wa').href, logo: document.querySelector('.hero img').naturalWidth, sesion: typeof firebase.auth === 'function' ? 'auth' : 'sin auth', ancho: document.documentElement.scrollWidth <= innerWidth + 1 }));
      ok(pag.ok && pag.folio === cot.folio && pag.titulo === 'Renovación de Piso Estampado - Color de elección' && pag.total === '$' + Number(cot.granTotal).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) && pag.m2 === '45 m²', 'Página /c/ sin sesión: folio, concepto, 45 m² y total ' + pag.total);
      ok(!/firebasestorage|:9199\//.test(pag.pdf) && pag.wa.startsWith('https://wa.me/526863513988?text=') && await cp.isVisible('#cta') && await cp.isVisible('#ahora-no') && !(await cp.isVisible('#btn-pregunta')) && pag.logo > 0 && pag.ancho && cerr.length === 0, 'Botón de PDF sin la dirección de Firebase, WhatsApp al número del CRM (default 686 351 3988), "ESTOY INTERESADO" y "Ahora no" visibles, logo visible, sin desplazamiento lateral');
      await cp.screenshot({ path: path.join(OUT, 'enlace-cliente.png'), fullPage: true });
      const pdfDesdePagina = await cp.evaluate(async u => { const r = await fetch(u); return { st: r.status, cd: r.headers.get('content-disposition') || '' }; }, pag.pdf);
      ok(pdfDesdePagina.st === 200, 'El PDF se descarga desde la página del cliente (' + pdfDesdePagina.st + ')');
      await cp.goto('http://127.0.0.1:8765/c/#' + cot.folio); await cp.waitForSelector('#ok:not(.oculto), #error:not(.oculto)', { timeout: 15000 }).catch(() => {});
      ok(await cp.evaluate(() => !document.getElementById('error').classList.contains('oculto')), 'Solo el folio (sin las 4 letras) no abre la cotización');
      await cp.goto('http://127.0.0.1:8765/c/#NOEXISTE'); await cp.waitForSelector('#error:not(.oculto)', { timeout: 15000 }).catch(() => {});
      ok(await cp.evaluate(() => !document.getElementById('error').classList.contains('oculto')), 'Código que no existe: "No encontramos esta cotización" con botón a WhatsApp de HOME');
      const lista = await cp.evaluate(async () => { try { await firebase.firestore().collection('enlaces_cotizacion').get(); return 'listó'; } catch (e) { return e.code; } });
      ok(lista === 'permission-denied', 'Sin sesión no se puede listar la colección de enlaces (' + lista + ')');
      await cctx.close();
    } finally { srv.kill(); }
  }

  // ═══ Costeo editable antes de enviar ═══
  ok(await p.evaluate(() => document.querySelectorAll('#ca-cos .ca-cos-linea').length) === 6, 'Debajo del resultado aparece el costeo con sus 6 líneas (5 de la receta + Rapid Set)');
  const linea = async (desc) => p.evaluate(d => [...document.querySelectorAll('#ca-cos .ca-cos-linea')].findIndex(l => l.querySelector('.ca-cos-desc').value === d), desc);
  const iEasy = await linea('EASY COLOR GALON');
  const sel = (i, k) => '#ca-cos .ca-cos-linea[data-i="' + i + '"] .ca-cos-nums input:nth-of-type(1)';
  const campo = (i, n) => '#ca-cos .ca-cos-linea[data-i="' + i + '"] .ca-cos-nums label:nth-child(' + n + ') input';
  await p.fill(campo(iEasy, 3), '100'); await p.fill(campo(iEasy, 1), '3');
  const bloq = await p.evaluate(() => ({ wa: document.getElementById('ca-res-wa').classList.contains('ca-bloq'), sh: document.querySelector('#ca-resultado .ca-res-share').classList.contains('ca-bloq'), aviso: !!document.getElementById('ca-res-pend'), ap: document.getElementById('ca-cos-aplicar').disabled }));
  ok(bloq.wa && bloq.sh && bloq.aviso && !bloq.ap, 'Al cambiar el costeo: WhatsApp y Compartir se bloquean con aviso hasta aplicar');
  await p.evaluate(() => cotAutoCosteoAgregar());
  const iNueva = await p.evaluate(() => document.querySelectorAll('#ca-cos .ca-cos-linea').length - 1);
  await p.fill('#ca-cos .ca-cos-linea[data-i="' + iNueva + '"] .ca-cos-desc', 'Sellador extra'); await p.dispatchEvent('#ca-cos .ca-cos-linea[data-i="' + iNueva + '"] .ca-cos-desc', 'change');
  await p.fill(campo(iNueva, 1), '2'); await p.fill(campo(iNueva, 2), '100'); await p.fill(campo(iNueva, 3), '50');
  const iRs = await linea('RAPID SET (reparación de concreto)');
  await p.evaluate(i => cotAutoCosteoQuitar(i), iRs);
  const modelo = await p.evaluate(() => { const t = _calcSistema(_cotAutoUltimo.sis); return { costo: t.costo, precio: t.precio, n: _cotAutoUltimo.sis.partidas.length, easy: _cotAutoUltimo.sis.partidas.find(x => x.descripcion === 'EASY COLOR GALON'), totTxt: document.getElementById('ca-cos-tot').textContent }; });
  ok(modelo.n === 6 && modelo.easy.cantidad === 3 && modelo.easy.utilPct === 100 && modelo.easy.precioUnit === 2408 && /Total al cliente/.test(modelo.totTxt), 'Editar: Easy a 3 galones y 100% ($2,408), línea nueva agregada, Rapid Set quitado; totales en vivo');
  const urlAntes = await p.evaluate(() => _cotAutoUltimo.url);
  await p.click('#ca-cos-aplicar');
  await p.waitForFunction(() => /actualizados|No se aplicaron/.test((document.getElementById('ca-cos-estado') || {}).textContent || ''), null, { timeout: 60000 }).catch(() => {});
  const precioM2 = Math.round(modelo.precio / 45 * 100) / 100;
  const cos2 = await leer('costeos', res.u.costeo), cot2 = await leer('cotizaciones', res.u.cot);
  ok(Math.abs(cos2.costoTotal - modelo.costo) < 0.01 && Math.abs(cos2.precioTotal - modelo.precio) < 0.01 && cos2.sistemas[0].partidas.some(x => x.descripcion === 'Sellador extra' && x.cantidad === 2) && !cos2.sistemas[0].partidas.some(x => /RAPID SET/.test(x.descripcion)), 'Aplicar: el costeo se guarda con los cambios (costo $' + cos2.costoTotal + ')');
  ok(cot2.partidas[0].precio === precioM2 && cot2.partidas[0].qty === 45 && Math.abs(cot2.granTotal - _x(precioM2)) < 0.01 && cot2.partidas[0].servicio === 'Renovación de Piso Estampado - Color de elección', 'La cotización toma el precio nuevo ($' + precioM2 + '/m² sin IVA; gran total $' + cot2.granTotal + ')');
  function _x(pm){ return 45 * Math.round(pm * 1.08 * 100) / 100; }
  const desp = await p.evaluate(() => ({ wa: document.getElementById('ca-res-wa').classList.contains('ca-bloq'), url: _cotAutoUltimo.url, total: document.querySelector('.ca-res-total').textContent, est: document.getElementById('ca-cos-estado').textContent, msg: _cotAutoMensajeWa(), enlace: _cotAutoUltimo.enlace }));
  ok(!desp.wa && /actualizados/.test(desp.est) && desp.total.replace(/[$,]/g, '') == cot2.granTotal.toFixed(2) && cot2.pdfUrl === desp.url, 'Se desbloquea el envío, el resultado muestra el total nuevo y la cotización apunta al PDF nuevo');
  if (!SIN_REGLA) {
    const ed2 = await leer('enlaces_cotizacion', desp.enlace.split('#')[1]);
    ok(ed2.url === desp.url && Math.abs(ed2.total - cot2.granTotal) < 0.01 && ed2.paginas.length >= 2 && desp.msg.includes(desp.enlace), 'La página del enlace (mismo enlace) muestra el total y el PDF nuevos');
  }
  const htmlNuevo = await p.evaluate(async id => (await _cotHtmlPdf(cotizaciones.find(c => c.id === id) || _cotAutoUltimo.cot)).html.replace(/<[^>]+>/g, ' '), res.u.cot);
  ok(htmlNuevo.includes(cot2.granTotal.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })), 'El PDF lleva el total nuevo');
  await p.evaluate(() => document.getElementById('ca-cos').scrollIntoView());
  await p.screenshot({ path: path.join(OUT, (ESC ? 'esc-' : '') + 'cot-auto-costeo.png'), fullPage: false });

  // ═══ Antes / Después ═══
  if (!SIN_REGLA) {
    const cod = await p.evaluate(() => _cotAutoUltimo.codigo);
    let edA = await leer('enlaces_cotizacion', cod);
    ok(Array.isArray(edA.antesDespues) && edA.antesDespues.length === 7 && edA.antesDespues.every(x => /^assets\/home\/antes-despues\/f\d\d\.jpg$/.test(x.despues)) && edA.antesDespues.filter(x => !x.antes).length === 2, 'Sin configuración guardada: el enlace lleva los 7 pares sugeridos (5 antes/después + 2 solo después)');
    const opc = await p.evaluate(() => [...document.querySelectorAll('#ca-ad-cot .ca-ad-opc input')].map(i => i.checked));
    ok(opc.length === 7 && opc.every(Boolean), 'En el resultado salen los 7 pares palomeados');
    await p.evaluate(() => cotAutoAD('p6', false)); await p.waitForTimeout(800);
    edA = await leer('enlaces_cotizacion', cod);
    ok(edA.antesDespues.length === 6 && !edA.antesDespues.some(x => /f10/.test(x.despues)), 'Quitar "Interior" en el resultado: la página del cliente queda con 6');
    await p.evaluate(() => cotAutoADPredeterminar()); await p.waitForTimeout(800);
    let cfg = await leer('crm_config', 'home_antes_despues');
    ok(cfg && cfg.porSistema[COLOR].length === 6 && !cfg.porSistema[COLOR].includes('p6') && cfg.porSistema[BRILLO].length === 7 && cfg.pares.length === 7, '"Guardar como predeterminadas": Color queda con 6, los demás sistemas con 7');
    // Administración: título y foto de antes de un par
    await p.evaluate(() => { document.getElementById('ca-ad-admin').open = true; }); await p.waitForTimeout(600);
    await p.fill('#ca-ad-pares .ca-ad-par[data-par="p1"] .ca-input', 'Andador residencial'); await p.dispatchEvent('#ca-ad-pares .ca-ad-par[data-par="p1"] .ca-input', 'change'); await p.waitForTimeout(600);
    await p.selectOption('#ca-ad-pares .ca-ad-par[data-par="p3"] .ca-ad-fotos label:nth-child(1) select', 'f03'); await p.waitForTimeout(400);
    await p.click('#ad-guardar'); await p.waitForTimeout(1000);   // "💾 Guardar cambios"
    cfg = await leer('crm_config', 'home_antes_despues');
    ok(cfg.pares.find(x => x.id === 'p1').titulo === 'Andador residencial' && cfg.pares.find(x => x.id === 'p3').antes === 'f03', 'Administración: cambiar título y foto de "antes" se guarda');
    await p.evaluate(() => { const c = document.querySelectorAll('#ca-ad-pares .ca-ad-par[data-par="p7"] .ca-ad-sis input'); c[1].click(); }); await p.waitForTimeout(400);
    await p.click('#ad-guardar'); await p.waitForTimeout(1000);
    cfg = await leer('crm_config', 'home_antes_despues');
    ok(!cfg.porSistema[COLOR].includes('p7') && cfg.porSistema[BRILLO].includes('p7'), 'Administración: desmarcar "Fachada" en Color la quita solo de Color');
    // Página del cliente
    const srv2 = require('child_process').spawn('python3', ['-m', 'http.server', '8765', '--bind', '127.0.0.1'], { cwd: path.dirname(HTML), stdio: 'ignore' });
    await new Promise(r => setTimeout(r, 1200));
    try {
      const actx = await contexto(b, true); const ap = await actx.newPage();
      await ap.goto('http://127.0.0.1:8765/c/#' + cod); await ap.waitForSelector('#ok:not(.oculto)', { timeout: 15000 }).catch(() => {});
      const adPag = await ap.evaluate(async () => { const imgs = [...document.querySelectorAll('#ad-items img')]; imgs.forEach(i => i.loading = 'eager'); await Promise.race([Promise.all(imgs.map(i => i.decode().catch(() => {}))), new Promise(r => setTimeout(r, 8000))]); return { vis: !document.getElementById('ad').classList.contains('oculto'), items: document.querySelectorAll('#ad-items .ad-item').length, ilus: [...document.querySelectorAll('#ad-items .ad-ilus')].every(e => e.textContent === 'Imagen ilustrativa'), cargadas: imgs.every(i => i.naturalWidth > 0), etq: [...document.querySelectorAll('#ad-items .ad-etq')].map(e => e.textContent).slice(0, 2).join('/'), antesHojas: document.getElementById('ad').compareDocumentPosition(document.getElementById('hojas')) & 4, ancho: document.documentElement.scrollWidth <= innerWidth + 1 }; });
      ok(adPag.vis && adPag.items === 6 && adPag.ilus && adPag.cargadas && adPag.etq === 'ANTES/DESPUÉS' && adPag.antesHojas && adPag.ancho, 'Página del cliente: 6 antes/después lado a lado (ANTES / DESPUÉS), "Imagen ilustrativa", fotos cargadas, antes de las hojas');
      await ap.evaluate(() => document.getElementById('ad').scrollIntoView()); await ap.waitForTimeout(400);
      await ap.screenshot({ path: path.join(OUT, 'antes-despues-cliente.png') });
      await actx.close();
    } finally { srv2.kill(); }
  }

  // ═══ Conceptos nuevos: Grind and Seal y Renovación de brillo ═══
  const DESC_POLI = 'Aplicación de poliuretano transparente a 2 capas; resistente a rayos UV y exterior.\n\n- Incluye preparación de superficie, limpieza y todo lo necesario para su correcta ejecución.';
  await p.evaluate(() => { selectModule('cotizaciones'); showCotSubtab('auto', document.getElementById('cot-subtab-btn-auto')); });
  await p.waitForTimeout(300);
  ok(await p.evaluate(() => [...document.querySelectorAll('#ca-sistema .ca-op')].map(b => b.getAttribute('data-v')).join('|')) === [BRILLO, COLOR, 'Sistema Grind and Seal - Brillo', 'Renovación de brillo - Poliuretano clear'].join('|'), 'Formulario: 4 sistemas (Piso estampado Brillo y Color, Grind and Seal, Renovación de brillo)');
  for (const sis of ['Sistema Grind and Seal - Brillo', 'Renovación de brillo - Poliuretano clear']) {
    await llenar(sis, 68, 'no', 'baja');
    const nn = await nums();
    const easyN = nn.s ? null : null;
    const lin = await p.evaluate(() => _cotAutoNumeros(_cotAutoDatos()).s.partidas.map(x => x.descripcion + '|' + x.cantidad + '|' + x.costoUnit + '|' + x.precioUnit));
    ok(nn.costo === 15916 && nn.precio === 27851.2 && nn.m2 === 409.58 && lin.some(l => l.startsWith('EASY CLEAR GALON|3|1204|2046.8')) && lin.some(l => /POLIURETANO 2 MANOS - PISO ESTAMPADO\|68\|135\|270/.test(l)), sis + ': misma receta que piso estampado con Easy Clear (68 m² → costo $15,916, precio $27,851.20)');
    await p.click('#ca-rep .ca-op[data-v="2"]'); await p.click('#ca-prep .ca-op[data-v="detallada"]');
    const n3 = await nums();
    ok(n3.rs && n3.rs.cantidad === 2 && n3.mo.costoUnit === 150 && n3.mo.precioUnit === 285, sis + ': las 2 preguntas aplican igual (Rapid Set y MO $150 / $285)');
  }
  await llenar('Sistema Grind and Seal - Brillo', 30, 'no', 'baja', 'Cliente Grind', { tel: '6861112233' });
  await p.click('#ca-btn-generar');
  await p.waitForFunction(() => /Cotización HOME-|No se completó/.test(document.getElementById('ca-resultado').textContent), null, { timeout: 60000 }).catch(() => {});
  if (!SIN_REGLA) {
    const gsAD = await p.evaluate(async () => (await db.collection('enlaces_cotizacion').doc(_cotAutoUltimo.codigo).get({ source: 'server' })).data().antesDespues.length);
    ok(gsAD === 7, 'Cotización nueva de Grind and Seal: trae los 7 de su sistema');
  }
  const gs = await p.evaluate(async () => { const c = (await db.collection('cotizaciones').doc(_cotAutoUltimo.cot.id).get({ source: 'server' })).data(); return { s: c.partidas[0].servicio, d: c.partidas[0].desc, q: c.partidas[0].qty, msg: _cotAutoMensajeWa() }; });
  ok(gs.s === 'Sistema Grind and Seal - Brillo' && gs.d === DESC_POLI && gs.q === 30 && gs.msg.includes('Sistema Grind and Seal - Brillo · 30 m²'), 'Generar Grind and Seal: cotización con su título y descripción, y el mensaje de WhatsApp lo nombra');

  // ═══ Flujo manual desde costeo: mismo título y descripción ═══
  await p.evaluate(async () => { selectModule('costeo'); nuevoCosteo(); await new Promise(r => setTimeout(r, 300)); cambiarModalidadCosteo('home');
    const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input')); };
    set('ce-proyecto', 'Patio Mora'); set('ce-cliente', 'Familia Mora'); set('ce-atencion', 'Sra. Mora');
    agregarSistema(); updSistema(0, 'cantidad', 30); onSistemaNombreSelect(0, 'Renovación de piso estampado - Brillo'); await guardarCosteoActual(); });
  await p.waitForTimeout(1500);
  await p.evaluate(() => generarCotizacionDesdeCosteo()); await p.waitForTimeout(1500);
  const man = await p.evaluate(() => ({ s: _cotPartidas[0].servicio, d: _cotPartidas[0].desc, ops: [...document.querySelectorAll('#cot-partidas-wrap optgroup')].map(g => g.label + ':' + [...g.children].map(o => o.value).join('|')).join(' / ') }));
  ok(man.s === 'Renovación de Piso Estampado - Brillo' && man.d === DESC_BRILLO, 'Desde un costeo manual con Brillo: la cotización trae el mismo título y descripción');
  ok(/Piso estampado:[^/]*Renovación de Piso Estampado - Brillo/.test(man.ops) && !/ya no está en el catálogo/.test(await p.evaluate(() => document.getElementById('cot-partidas-wrap').textContent)), 'El selector de la cotización tiene los dos conceptos en "Piso estampado"');
  const cat = await p.evaluate(async () => (await db.collection('cotizacion_catalogo_conceptos').get({ source: 'server' })).docs.map(d => d.data().nombre));
  ok(!cat.some(x => /renovaci[oó]n de piso estampado/i.test(x)), 'Guardar costeos con estos sistemas ya no los copia al catálogo de Conceptos');

  // ═══ Usuario sin acceso a Costeo ═══
  const ctx2 = await contexto(b, true);
  const p2 = await ctx2.newPage(); p2.on('dialog', d => d.accept());
  await p2.goto('file://' + HTML); await p2.waitForTimeout(700);
  const uid2 = await p2.evaluate(async () => { const c = await firebase.auth().createUserWithEmailAndPassword('tec.prueba@example.com', 'secreta123'); const u = c.user.uid; await firebase.auth().signOut(); return u; });
  await p.evaluate(async uid => { await db.collection('usuarios').doc(uid).set({ uid, nombre: 'Técnico', email: 'tec.prueba@example.com', rol: 'tecnico', activo: true, creadoEn: Date.now() }); }, uid2);
  await entrar(p2, 'tec.prueba@example.com');
  await p2.evaluate(() => selectModule('cotizaciones')); await p2.waitForTimeout(500);
  ok(await p2.evaluate(() => window._costeoAcceso === false && getComputedStyle(document.getElementById('cot-subtab-btn-auto')).display === 'none'), 'Usuario sin acceso a Costeo: la pestaña no aparece');
  await ctx2.close();

  const errs = p.errs.filter(e => !/ResizeObserver/.test(e));
  ok(errs.length === 0, 'Sin errores de JavaScript (' + errs.join(' | ') + ')');
  await b.close();
  console.log(R.join('\n')); console.log('\n' + R.filter(x => x.startsWith('PASS')).length + '/' + R.length + ' PASS');
  process.exit(R.some(x => x.startsWith('FAIL')) ? 1 : 0);
})().catch(e => { console.error(e); console.log(R.join('\n')); process.exit(1); });
