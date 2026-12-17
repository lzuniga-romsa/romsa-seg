// Cotizador web HOME · flujo de 3 pasos (/cotiza/?flujo=3pasos). Emuladores; nunca producción.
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

async function contexto(b, movil, ancho){
  const ctx = await b.newContext(movil ? { viewport: { width: ancho || 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 900 } });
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


// ═══ Flujo de 3 pasos (/cotiza/?flujo=3pasos) ═══
// Uso: firebase emulators:exec --config firebase_cotizador.json --project romsa-industrial "TZ=America/Tijuana node prueba_flujo_3pasos.js <raíz del repo>"
const URL3 = BASE + '/cotiza/?flujo=3pasos&origen=anuncio_trafico&utm_campaign=trafico_dic&utm_source=facebook&utm_medium=paid&fbclid=IwAR0prueba123';
const cola = p => p.evaluate(() => (window.fbq && window.fbq.queue || []).map(x => { const a = Array.from(x); return a[0] + ':' + a[1] + (a[3] && a[3].eventID ? '#' + a[3].eventID : ''); }));
const sinScroll = p => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const enPaso4 = (x, t) => x.waitForFunction(() => /Tu cotización está lista/.test((document.querySelector('#f3 h1') || {}).textContent || ''), null, { timeout: t || 60000 }).catch(() => {});

(async () => {
  const srv = require('child_process').spawn('python3', ['-m', 'http.server', '8765', '--bind', '127.0.0.1'], { cwd: RAIZ, stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 1200));
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  try {
    // CRM (admin): catálogo que usa el cálculo de precio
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
    await limpiarLimites();

    // ═══ Celular 390 px: los 4 pasos ═══
    const ctx = await contexto(b, true, 390);
    const p = await pagina(ctx);
    await p.goto(URL3); await p.waitForSelector('#f3 h1', { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(500);
    const ini = await p.evaluate(() => ({ h1: document.querySelector('#f3 h1').textContent, viejo: getComputedStyle(document.querySelector('header.hero')).display, prog: document.querySelectorAll('.f3-prog span').length,
      sel: (document.querySelector('input[name="f3-servicio"]:checked') || {}).value, atras: !!document.querySelector('button.f3-atras') }));
    ok(ini.h1 === '¿Qué quieres para tu piso?' && ini.viejo === 'none' && ini.prog === 3 && ini.sel === 'color' && ini.atras, 'Paso 1: "¿Qué quieres para tu piso?", progreso de 3, botón atrás, Color preseleccionado; el cotizador de siempre no se ve');
    const imgs = await p.evaluate(() => Array.from(document.querySelectorAll('.f3-op img')).map(i => ({ src: i.getAttribute('src'), w: i.getAttribute('width'), h: i.getAttribute('height'), ok: i.complete && i.naturalWidth > 0 })));
    ok(imgs.length === 2 && imgs.every(i => i.w === '780' && i.h === '330') && imgs[0].ok && /antes_despues\.jpg$/.test(imgs[0].src) && /brillo_antes_despues\.jpg$/.test(imgs[1].src), 'Paso 1: fotos antes/después de Color y Brillo, con dimensiones definidas');
    ok(['antes_despues.jpg', 'brillo_antes_despues.jpg'].every(f => fs.statSync(path.join(RAIZ, 'cotiza', 'img', f)).size <= 120 * 1024), 'Fotos optimizadas (≤ 120 KB cada una)');
    ok(/ANTES/.test(await p.textContent('.f3-op')) && /DESPUÉS/.test(await p.textContent('.f3-op')), 'Etiquetas ANTES y DESPUÉS en las fotos');
    const q0 = await cola(p);
    ok(q0.filter(x => x === 'track:PageView').length === 1 && q0[0] === 'init:652726222185289', 'Pixel: un solo PageView al abrir (' + q0.join() + ')');
    await p.screenshot({ path: path.join(OUT, 'flujo3-1-servicio.png') });
    ok(await sinScroll(p), 'Paso 1 a 390 px: sin desplazamiento lateral');
    await p.click('.f3-op[data-servicio="brillo"]'); await p.click('.f3-op[data-servicio="color"]');
    ok((await p.$$('.f3-op.sel')).length === 1 && await p.$eval('.f3-op.sel', e => e.getAttribute('data-servicio')) === 'color', 'Tarjetas tipo radio: una seleccionada');
    await p.click('#f3-seguir'); await p.waitForTimeout(300);
    ok(/¿Cuánto mide tu piso\?/.test(await p.textContent('#f3 h1')) && /flujo=3pasos&origen=anuncio_trafico&utm_campaign=trafico_dic/.test(p.url()) && /#paso-2$/.test(p.url()), 'Paso 2: la dirección conserva los parámetros del anuncio');
    await p.click('#f3-seguir'); await p.waitForTimeout(200);
    ok(/Escribe tus m²/.test(await p.textContent('#f3-m2-err')), 'Paso 2 sin m²: lo pide');
    await p.click('.f3-tam[data-tam="cochera2"]');
    ok(await p.inputValue('#f3-m2') === '30' && await p.getAttribute('.f3-tam[data-tam="cochera2"]', 'aria-pressed') === 'true', 'Tarjeta "Cochera 2 autos": llena 30 m²');
    await p.fill('#f3-m2', '32'); await p.dispatchEvent('#f3-m2', 'input');
    ok(await p.getAttribute('.f3-tam[data-tam="cochera2"]', 'aria-pressed') === 'false', 'Escribir otro valor deselecciona la tarjeta');
    await p.click('.f3-tam[data-tam="cochera2"]');
    await p.screenshot({ path: path.join(OUT, 'flujo3-2-medida.png') });
    ok(await sinScroll(p), 'Paso 2 a 390 px: sin desplazamiento lateral');
    // Atrás del celular regresa un paso
    await p.goBack(); await p.waitForTimeout(300);
    ok(/¿Qué quieres para tu piso\?/.test(await p.textContent('#f3 h1')), 'Botón Atrás del navegador: regresa al Paso 1');
    await p.goForward(); await p.waitForTimeout(300);
    ok(await p.inputValue('#f3-m2') === '30', 'Y al volver, conserva los m²');
    await p.click('#f3-seguir'); await p.waitForTimeout(300);
    ok(/Casi listo/.test(await p.textContent('#f3 h1')), 'Paso 3: "Casi listo"');
    const lbls = await p.evaluate(() => ['f3-nombre', 'f3-tel', 'f3-col', 'f3-promos'].map(id => !!document.querySelector('label[for="' + id + '"]') || !!document.getElementById(id).closest('label')));
    ok(lbls.every(Boolean) && await p.$eval('#f3-promos', c => !c.checked) && /Aviso de privacidad/.test(await p.textContent('#f3')) && /Precio sujeto a confirmación en visita técnica/.test(await p.textContent('#f3')) && !(await p.$('input[name*="calle"]')),
      'Paso 3: campos con <label>, promociones sin marcar, aviso de privacidad y nota legal; ya no pide calle');
    await p.click('#f3-enviar'); await p.waitForTimeout(200);
    ok(/Falta tu nombre y tu WhatsApp de 10 dígitos/.test(await p.textContent('#f3-err')), 'Paso 3: valida nombre y WhatsApp');
    // Candado: números inventados no pasan (ni crean lead)
    await p.fill('#f3-nombre', 'PRUEBA Rosa Flujo'); await p.fill('#f3-col', 'Fracc. Los Pinos');
    for (const falso of ['686 123 4567', '5555555555', '1234567890', '686 000 0000']) {
      await p.fill('#f3-tel', falso); await p.click('#f3-enviar'); await p.waitForTimeout(250);
      const e = await p.evaluate(() => ({ err: document.getElementById('f3-err').textContent, h1: document.querySelector('#f3 h1').textContent, inv: document.getElementById('f3-tel').getAttribute('aria-invalid') }));
      ok(/no parece real/.test(e.err) && /686 175 4812/.test(e.err) && /Casi listo/.test(e.h1) && e.inv === 'true', 'WhatsApp inventado (' + falso + '): no avanza y dice "' + e.err + '"');
    }
    { const w = await p.evaluate(() => { const a = document.getElementById('f3-tel-wa'); return a ? { href: a.href, txt: a.textContent, alto: a.getBoundingClientRect().height, blank: a.target } : null; });
      const t = w ? decodeURIComponent(w.href.split('text=')[1] || '') : '';
      ok(w && /^https:\/\/wa\.me\/526861754812\?/.test(w.href) && /Escribir al 686 175 4812/.test(w.txt) && w.alto >= 44 && w.blank === '_blank' && /no aceptó mi número/.test(t) && /PRUEBA Rosa Flujo/.test(t) && /30 m²/.test(t),
        'Número bloqueado: botón verde "Escribir al 686 175 4812" directo al WhatsApp de HOME by ROMSA con servicio, m² y nombre (' + t.replace(/\n/g, ' / ') + ')'); }
    await p.screenshot({ path: path.join(OUT, 'flujo3-3-tel-falso.png') });
    ok(!(await cola(p)).some(x => /^track:Lead/.test(x)), 'Con número inventado no sale el evento Lead del Pixel');
    await p.fill('#f3-tel', '686 999 0001');
    await p.screenshot({ path: path.join(OUT, 'flujo3-3-datos.png') });
    ok(await sinScroll(p), 'Paso 3 a 390 px: sin desplazamiento lateral');
    const antesLead = (await cola(p)).filter(x => /^track:Lead/.test(x)).length;
    await p.click('#f3-enviar');
    await enPaso4(p);
    const q1 = await cola(p), leads = q1.filter(x => /^track:Lead/.test(x));
    ok(antesLead === 0 && leads.length === 1 && /#lead-HOME-/.test(leads[0]), 'Pixel: un solo Lead al crear la cotización, con eventID (' + leads.join() + ')');
    const res = await p.evaluate(() => ({ total: document.getElementById('f3-total').textContent, totalL: document.querySelector('.f3-total-l').textContent, txt: document.getElementById('f3').innerText, prog: document.querySelectorAll('.f3-prog').length,
      nivel: document.querySelector('.f3-nivel[aria-checked="true"]').getAttribute('data-nivel'),
      llenos: document.querySelectorAll('.f3-nivel.lleno').length, wa: document.getElementById('f3-wa').href, st: JSON.parse(sessionStorage.getItem('cw3_form')) }));
    ok(/^\$[\d,]+\.\d\d$/.test(res.total) && /≈30 m²/.test(res.txt) && /Cochera 2 autos/.test(res.txt) && /Color/.test(res.txt) && /Precio sujeto a confirmación/.test(res.txt) && res.prog === 0 && res.totalL === 'Total' && !/Monto aproximado|IVA incluido/.test(res.txt),
      'Paso 4: "Total" ' + res.total + ', m², tamaño, servicio y nota legal; sin barra de progreso');
    ok(res.nivel === '3' && res.llenos === 3 && /Un asesor te resuelve dudas/.test(res.txt), 'Interés: nivel 3 "Me interesa" preseleccionado, 3 niveles llenos y su descripción');
    const msg = decodeURIComponent(res.wa.split('text=')[1] || '');
    ok(/^https:\/\/wa\.me\/526861754812\?text=/.test(res.wa) && msg === 'Hola, soy PRUEBA Rosa Flujo. Me interesa mi presupuesto de HOME by ROMSA (folio ' + res.st.res.folio + '). Servicio: Color, ≈30 m². Mi interés: Me interesa.', 'Botón verde: wa.me/526861754812 con el mensaje: ' + msg);
    await p.screenshot({ path: path.join(OUT, 'flujo3-4-cotizacion.png'), fullPage: true });
    ok(await sinScroll(p), 'Paso 4 a 390 px: sin desplazamiento lateral');

    // Lead y cotización en Firestore
    const codigo = res.st.res.codigo;
    const priv = await leer(a, 'cotizador_web', codigo);
    const lead = priv && await leer(a, 'home_leads', priv.leadId), cot = priv && await leer(a, 'cotizaciones', priv.cotizacionId);
    ok(lead && lead.origenTrafico === 'anuncio_trafico' && lead.utm_campaign === 'trafico_dic' && lead.utm_source === 'facebook' && lead.utm_medium === 'paid' && lead.fbclid === 'IwAR0prueba123',
      'Lead: origen anuncio_trafico, trafico_dic, utm_source, utm_medium y fbclid ' + JSON.stringify(lead && [lead.origenTrafico, lead.utm_campaign, lead.utm_source, lead.utm_medium, lead.fbclid]));
    ok(lead && lead.flujo === '3pasos' && lead.servicio_tipo === 'color' && lead.direccion === 'Fracc. Los Pinos' && lead.canal === 'Cotizador web' && lead.origen === 'web' && lead.etapa === 'Cotización enviada' && lead.medidaAprox === 'Cochera de 2 autos' && lead.promociones === false && lead.interesWeb.clave === 'solo' && lead.interes_nivel === undefined,
      'Lead: flujo 3pasos, servicio_tipo color, colonia en dirección, canal y etapa de siempre; el interés queda "Solo cotizó" hasta que la persona responda');
    ok(cot && cot.flujo === '3pasos' && cot.servicio_tipo === 'color' && cot.folio === res.st.res.folio && cot.estado === 'pendiente' && cot.partidas.length === 1, 'Cotización: mismo esquema, folio ' + (cot && cot.folio) + ', con flujo y servicio_tipo');
    // Mismo precio que el cotizador de siempre (misma función y cálculo)
    await limpiarLimites();
    const llamar = (fn, d) => p.evaluate(async ([fn, d]) => { try{ const r = await firebase.app().functions('us-central1').httpsCallable(fn)(d); return { ok: true, d: r.data }; }catch(e){ return { ok: false, code: e.code, msg: e.message }; } }, [fn, d]);
    const viejo = await llamar('cotizadorHomeCrear', { opcion: 'color', nombre: 'PRUEBA Comparar', direccion: 'Calle Prueba 1', telefono: '6869990002', m2: 30, aprox: 'cochera2' });
    ok(viejo.ok && Math.abs(viejo.d.cot.granTotal - cot.granTotal) < 1e-6 && JSON.stringify(viejo.d.cot.partidas[0].precio) === JSON.stringify(cot.partidas[0].precio), 'Precio igual al cotizador de siempre (Color, 30 m²): ' + (viejo.ok && viejo.d.cot.granTotal) + ' = ' + cot.granTotal);
    // Candado también en la función (aunque se salten la página)
    { const r = [];
      for (const [acc, tel, m2] of [['', '1234567890', 30], ['', '+52 686 123 4567', 30], ['', '0686555123', 30], ['pequeno', '6865555555', 8], ['', '6868686868', 30]]) {
        const d = Object.assign({ opcion: 'color', nombre: 'PRUEBA Falso', direccion: 'Calle Falsa 1', telefono: tel, m2, flujo: '3pasos' }, acc ? { accion: acc } : {});
        r.push(await llamar('cotizadorHomeCrear', d)); }
      const nF = await a.evaluate(async () => (await db.collection('home_leads').where('nombre', '==', 'PRUEBA Falso').get()).size);
      ok(r.every(x => !x.ok && /invalid-argument/.test(x.code) && /no parece real/.test(x.msg)) && nF === 0, 'La función rechaza números inventados (cotizar y menos de 10 m²) y no crea lead: ' + r.map(x => x.ok ? 'ok' : x.code).join(', ')); }

    // Interés: cambiarlo actualiza el mismo lead (merge)
    await p.click('.f3-nivel[data-nivel="2"]'); await p.waitForTimeout(1500);
    let l2 = await leer(a, 'home_leads', priv.leadId);
    ok(l2.interes_nivel === 2 && l2.interesWeb.clave === 'lo_comparando' && /Te ayudamos a comparar/.test(await p.textContent('#f3-desc')), 'Interés 2 "Lo estoy comparando": se guarda en el lead (interes_nivel 2 · "Lo está comparando")');
    ok(!(await cola(p)).some(x => /InteresAlto/.test(x)), 'Bajar a nivel 2: no hay InteresAlto');
    await p.click('.f3-nivel[data-nivel="4"]'); await p.waitForTimeout(1500);
    l2 = await leer(a, 'home_leads', priv.leadId);
    const altos1 = (await cola(p)).filter(x => /trackCustom:InteresAlto/.test(x));
    ok(l2.interes_nivel === 4 && l2.interesWeb.clave === 'agendar_visita' && altos1.length === 1, 'Interés 4 "Quiero agendar visita": lead actualizado y un InteresAlto');
    await p.click('.f3-nivel[data-nivel="4"]'); await p.waitForTimeout(300);
    ok((await cola(p)).filter(x => /InteresAlto/.test(x)).length === 1, 'Tocar el mismo nivel otra vez no repite el evento');
    ok(decodeURIComponent((await p.getAttribute('#f3-wa', 'href')).split('text=')[1]).endsWith('Mi interés: Quiero agendar visita.'), 'El mensaje de WhatsApp cambia con el nivel');
    await p.screenshot({ path: path.join(OUT, 'flujo3-4b-interes.png') });
    // WhatsApp
    const [pop] = await Promise.all([p.waitForEvent('popup', { timeout: 8000 }).catch(() => null), p.click('#f3-wa')]);
    await p.waitForTimeout(1500);
    const q2 = await cola(p);
    ok(q2.filter(x => /^track:Contact/.test(x)).length === 1 && q2.filter(x => /InteresAlto/.test(x)).length === 2, 'Pixel al tocar WhatsApp: un Contact y un InteresAlto (nivel 4)');
    l2 = await leer(a, 'home_leads', priv.leadId);
    ok(l2.whatsapp_tocado === true && /^\d{4}-\d\d-\d\dT/.test(l2.whatsapp_tocado_en) && l2.interes_nivel === 4 && /Tocó «Sí, me interesa mi presupuesto»/.test(l2.notas), 'Lead: whatsapp_tocado y whatsapp_tocado_en, con nota');
    if (pop) await pop.close();
    // Ver y descargar la cotización completa (la página /c/ de siempre, con el PDF)
    ok(await p.getAttribute('#f3-pdf', 'href') === '/c/#' + codigo && /Ver y descargar mi cotización \(PDF\)/.test(await p.textContent('#f3-pdf')), 'Paso 4: botón "Ver y descargar mi cotización (PDF)" a /c/#' + codigo);
    await p.click('#f3-pdf');
    await p.waitForSelector('#ok:not(.oculto)', { timeout: 30000 }).catch(() => {});
    ok(/\/c\/#/.test(p.url()) && /\$/.test(await p.textContent('#total').catch(() => '')), 'Abre la cotización completa en la misma pestaña');
    await p.waitForFunction(() => document.querySelectorAll('#hojas-img img').length > 0 && !document.getElementById('pdf').hasAttribute('aria-disabled'), null, { timeout: 120000 }).catch(() => {});
    const conPdf = await p.evaluate(() => /^http/.test(document.getElementById('pdf').href) && document.querySelectorAll('#hojas-img img').length >= 2);
    const enlC = await leer(a, 'enlaces_cotizacion', codigo);
    ok(conPdf && enlC && /^http/.test(enlC.url || '') && (enlC.paginas || []).length >= 2, 'Ahí se arma el PDF: botón "Descargar PDF" listo y la cotización queda con PDF y hojas (también para el CRM)');
    await p.screenshot({ path: path.join(OUT, 'flujo3-6-cotizacion-completa.png') });
    await p.goBack(); await enPaso4(p, 15000);
    ok(/Tu cotización está lista/.test(await p.textContent('#f3 h1')), 'Con Atrás regresa al paso 4');
    // Desde la cotización completa: "Modificar" y "Cotizar otro piso" siguen en el flujo de 3 pasos
    await p.goForward(); await p.waitForSelector('#ok:not(.oculto)', { timeout: 30000 }).catch(() => {}); await p.waitForTimeout(500);
    const hrefs = await p.evaluate(() => ({ mod: document.getElementById('b-modificar').getAttribute('href'), modVis: !document.getElementById('b-modificar').classList.contains('oculto'),
      nuevo: document.getElementById('b-nuevo').getAttribute('href'), salida: document.getElementById('salida-nuevo').getAttribute('href') }));
    ok(hrefs.modVis && hrefs.mod === '/cotiza/?flujo=3pasos&origen=anuncio_trafico&utm_source=facebook&utm_campaign=trafico_dic&utm_medium=paid&fbclid=IwAR0prueba123#paso-3'
      && hrefs.nuevo === '/cotiza/?flujo=3pasos&origen=anuncio_trafico&utm_source=facebook&utm_campaign=trafico_dic&utm_medium=paid&fbclid=IwAR0prueba123&nuevo=1' && hrefs.salida === hrefs.nuevo,
      'Cotización completa (flujo de 3 pasos): "Modificar" y "Cotizar otro piso" llevan al flujo nuevo, con los parámetros del anuncio');
    await p.click('#b-modificar'); await p.waitForSelector('#f3 h1', { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(300);
    ok(/Casi listo/.test(await p.textContent('#f3 h1')) && await p.inputValue('#f3-nombre') === 'PRUEBA Rosa Flujo' && await p.inputValue('#f3-col') === 'Fracc. Los Pinos', '"Modificar": regresa al paso 3 del flujo nuevo con sus datos');
    await p.click('#f3-enviar'); await enPaso4(p, 15000);
    ok((await p.evaluate(() => JSON.parse(sessionStorage.getItem('cw3_form')).res.codigo)) === codigo && (await cola(p)).filter(x => /^track:Lead/.test(x)).length === 0, 'Sin cambios, "Ver mi cotización" muestra la misma cotización (no crea otra ni otro Lead)');
    await p.click('#f3-pdf'); await p.waitForSelector('#ok:not(.oculto)', { timeout: 30000 }).catch(() => {}); await p.waitForTimeout(500);
    await p.click('#b-nuevo'); await p.waitForSelector('#f3 h1', { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(300);
    const nuevoSt = await p.evaluate(() => ({ h1: document.querySelector('#f3 h1').textContent, url: location.href, st: JSON.parse(sessionStorage.getItem('cw3_form')), viejo: !!document.querySelector('header.hero') && getComputedStyle(document.querySelector('header.hero')).display }));
    ok(nuevoSt.h1 === '¿Qué quieres para tu piso?' && nuevoSt.viejo === 'none' && !/nuevo=1/.test(nuevoSt.url) && /flujo=3pasos&origen=anuncio_trafico/.test(nuevoSt.url) && !nuevoSt.st.res && nuevoSt.st.m2 === '' && nuevoSt.st.nombre === 'PRUEBA Rosa Flujo' && nuevoSt.st.tel === '686 999 0001',
      '"Cotizar otro piso": abre el flujo nuevo en el paso 1, con nombre y WhatsApp guardados y sin la cotización anterior');
    ok(!p.errs.length, 'Sin errores de JavaScript en el flujo ' + p.errs.join(' | ').slice(0, 200));

    // CRM: columna Interés, filtro y tablero
    await a.evaluate(() => selectModule('leadshome')); await a.waitForTimeout(1500);
    await a.evaluate(() => lhSetVista('tabla')); await a.waitForTimeout(300);
    const fila = await a.evaluate(id => (document.querySelector('.lh-tabla tr[data-lh-id="' + id + '"]') || {}).innerText || '', priv.leadId);
    ok(/Quiere agendar visita/.test(fila) && /anuncio_trafico/.test(fila), 'Leads HOME: Interés "📅 Quiere agendar visita" y origen anuncio_trafico');
    await a.click('#lh-f-interes .lh-multi-btn');
    const opsInt = await a.evaluate(() => Array.from(document.querySelectorAll('#lh-f-interes input')).map(i => i.value));
    ok(opsInt.includes('agendar_visita') && opsInt.includes('lo_comparando') && opsInt.includes('interesado') && opsInt.includes('idea'), 'Filtro "Todo el interés": incluye los niveles nuevos');
    await a.click('#lh-f-interes input[value="agendar_visita"]'); await a.waitForTimeout(200);
    ok(await a.evaluate(id => !!document.querySelector('.lh-tabla tr[data-lh-id="' + id + '"]') && Array.from(document.querySelectorAll('.lh-tabla tbody tr')).every(tr => /Quiere agendar visita/.test(tr.innerText)), priv.leadId), 'Filtro "Quiere agendar visita": solo esos leads');
    await a.evaluate(() => { lhSetFiltro('interes', []); lhMultiCerrar(); lhSetVista('tablero'); }); await a.waitForTimeout(300);
    ok(await a.evaluate(id => { const c = document.querySelector('.lh-card[data-lh-id="' + id + '"]'); return !!c && c.classList.contains('lh-card-n4') && getComputedStyle(c).borderTopWidth === '2px'; }, priv.leadId), 'Tablero: el lead de nivel 4 se resalta');
    await a.screenshot({ path: path.join(OUT, 'flujo3-crm-tablero.png') });

    // "Por ahora no, gracias"
    await limpiarLimites();
    const ctxN = await contexto(b, true, 390); const n = await pagina(ctxN);
    await n.goto(BASE + '/cotiza/?flujo=3pasos'); await n.waitForSelector('#f3 h1', { timeout: 15000 });
    await n.click('.f3-op[data-servicio="brillo"]'); await n.click('#f3-seguir'); await n.fill('#f3-m2', '45'); await n.click('#f3-seguir');
    await n.fill('#f3-nombre', 'PRUEBA Beto Flujo'); await n.fill('#f3-tel', '6869990003'); await n.click('#f3-enviar');
    await enPaso4(n);
    const stN = await n.evaluate(() => JSON.parse(sessionStorage.getItem('cw3_form')));
    await n.click('#f3-no'); await n.waitForTimeout(1500);
    const privN = await leer(a, 'cotizador_web', stN.res.codigo), leadN = await leer(a, 'home_leads', privN.leadId), cotN = await leer(a, 'cotizaciones', privN.cotizacionId);
    ok(/Gracias, PRUEBA/.test(await n.textContent('#f3')) && leadN.rechazo_cotizacion === true && leadN.servicio_tipo === 'brillo' && leadN.direccion === '' && /Tocó «Por ahora no, gracias»/.test(leadN.notas) && !leadN.origenTrafico && leadN.utm_source === undefined,
      '"Por ahora no, gracias": mensaje de gracias, rechazo_cotizacion en el lead; Brillo sin colonia; sin parámetros el origen queda vacío');
    ok(cotN && /Renovación de Piso Estampado - Brillo/.test(cotN.proyecto), 'Brillo = "Renovación de piso estampado - Brillo" (' + (cotN && cotN.proyecto) + ')');
    await n.screenshot({ path: path.join(OUT, 'flujo3-5-gracias.png') });
    ok(!(await cola(n)).some(x => /InteresAlto|Contact/.test(x)), 'Sin WhatsApp ni cambio de interés: no hay Contact ni InteresAlto');
    await ctxN.close();

    // Menos de 10 m²: lead y WhatsApp con un asesor
    await limpiarLimites();
    const ctxP = await contexto(b, true, 390); const pq = await pagina(ctxP);
    await pq.goto(URL3); await pq.waitForSelector('#f3 h1');
    await pq.click('#f3-seguir'); await pq.fill('#f3-m2', '8'); await pq.click('#f3-seguir');
    await pq.fill('#f3-nombre', 'PRUEBA Chica'); await pq.fill('#f3-tel', '6869990004'); await pq.click('#f3-enviar');
    await pq.waitForFunction(() => /Te cotizamos por WhatsApp/.test((document.querySelector('#f3 h1') || {}).textContent || ''), null, { timeout: 30000 }).catch(() => {});
    const lpq = (await a.evaluate(async () => (await db.collection('home_leads').where('telefono', '==', '6869990004').get()).docs.map(d => d.data())))[0];
    ok(lpq && lpq.flujo === '3pasos' && lpq.m2 === 8 && lpq.origenTrafico === 'anuncio_trafico' && (await cola(pq)).filter(x => /^track:Lead/.test(x)).length === 1 && await pq.isVisible('#f3-wa'), 'Menos de 10 m²: queda el lead (con origen) y un Lead del Pixel; se ofrece WhatsApp');
    await ctxP.close();

    // ?o=fr (enlace corto, sin "flujo") en 360, 390 y 430 px: flujo nuevo y origen anuncio_fracc en el lead
    const telAncho = { 360: '6869990060', 390: '6869990039', 430: '6869990043' };
    for (const w of [360, 390, 430]) {
      await limpiarLimites();
      const cx = await contexto(b, true, w); const x = await pagina(cx);
      await x.goto(BASE + '/cotiza/?o=fr'); await x.waitForSelector('#f3 h1');
      const r1 = await sinScroll(x); await x.screenshot({ path: path.join(OUT, 'flujo3-' + w + '-1.png') });
      await x.click('#f3-seguir'); await x.click('.f3-tam[data-tam="patio"]'); const r2 = await sinScroll(x); await x.click('#f3-seguir');
      await x.fill('#f3-nombre', 'PRUEBA Ancho ' + w); await x.fill('#f3-tel', '6860000000'); await x.click('#f3-enviar'); await x.waitForTimeout(250);
      const fx = /no parece real/.test(await x.textContent('#f3-err')) && /Casi listo/.test(await x.textContent('#f3 h1')) && await sinScroll(x);
      ok(fx, 'A ' + w + ' px: el aviso de número inventado se ve sin desplazamiento lateral');
      await x.screenshot({ path: path.join(OUT, 'flujo3-' + w + '-tel-falso.png') });
      ok(await x.evaluate(() => { const a = document.getElementById('f3-tel-wa'); const r = a && a.getBoundingClientRect(); return !!r && r.width > 200 && r.right <= window.innerWidth; }), 'A ' + w + ' px: el botón de WhatsApp directo se ve completo');
      await x.fill('#f3-tel', telAncho[w]); const r3 = await sinScroll(x);
      await x.click('#f3-enviar'); await enPaso4(x);
      const r4 = await sinScroll(x); await x.screenshot({ path: path.join(OUT, 'flujo3-' + w + '-4.png'), fullPage: true });
      const chicos = await x.evaluate(() => Array.from(document.querySelectorAll('#f3 button, #f3 a')).filter(e => e.offsetParent && e.getBoundingClientRect().height < 44).map(e => e.id || e.className));
      const lw = (await a.evaluate(async t => (await db.collection('home_leads').where('telefono', '==', t).get()).docs.map(d => d.data()), telAncho[w]))[0];
      ok(r1 && r2 && r3 && r4 && !chicos.length && lw && lw.origenTrafico === 'anuncio_fracc' && lw.flujo === '3pasos',
        '/cotiza/?o=fr a ' + w + ' px: flujo nuevo, los 4 pasos sin desplazamiento lateral, botones de 44 px y el lead con origen anuncio_fracc (' + (lw && lw.origenTrafico) + ') ' + chicos.join());
      await cx.close();
    }
    // Columna Origen del CRM
    await a.evaluate(() => { selectModule('leadshome'); }); await a.waitForTimeout(1200);
    await a.evaluate(() => { lhSetFiltro('interes', []); lhSetVista('tabla'); }); await a.waitForTimeout(400);
    const filaFr = await a.evaluate(() => { const l = _lhLeads.find(x => x.telefono === '6869990039'); const tr = l && document.querySelector('.lh-tabla tr[data-lh-id="' + l.id + '"]'); return tr ? tr.innerText : ''; });
    ok(/anuncio_fracc/.test(filaFr), 'Leads HOME: la columna Origen muestra anuncio_fracc');
    // Mapa de siglas y prioridad (sin crear leads)
    { const cs = await contexto(b, true, 390);
      const origenDe = async (q, viejo) => { const y = await pagina(cs); await y.goto(BASE + '/cotiza/' + q); await y.waitForSelector(viejo ? '.op' : '#f3 h1', { timeout: 15000 }).catch(() => {});
        const r = await y.evaluate(v => { const k = v ? 'cw_origen' : 'cw3_params'; const o = JSON.parse(sessionStorage.getItem(k) || '{}'); return { origen: o.origen, camp: o.utm_campaign, f3: !!document.querySelector('#f3'), ops: document.querySelectorAll('.op').length }; }, viejo);
        await y.close(); return r; };
      const mapa = { fr: 'anuncio_fracc', tr: 'anuncio_trafico', ms: 'anuncio_mensajes', rl: 'reel_organico', ig: 'bio_instagram', es: 'estado_whatsapp' };
      const res = {};
      for (const k of Object.keys(mapa)) res[k] = (await origenDe('?o=' + k)).origen;
      ok(Object.keys(mapa).every(k => res[k] === mapa[k]), 'Siglas ?o=: ' + Object.keys(mapa).map(k => k + '→' + res[k]).join(', '));
      ok((await origenDe('?o=FR')).origen === 'anuncio_fracc' && (await origenDe('?o=zz_nuevo')).origen === 'zz_nuevo', 'Mayúsculas también; una sigla que no está en el mapa se guarda tal cual (zz_nuevo)');
      const prio = await origenDe('?origen=manual&o=fr'), prio2 = await origenDe('?o=rl&utm_source=facebook'), viejoUtm = await origenDe('?utm_source=facebook&utm_campaign=dic');
      ok(prio.origen === 'manual' && prio2.origen === 'reel_organico' && viejoUtm.origen === '' && viejoUtm.camp === 'dic', 'Prioridad: ?origen= manda sobre ?o=, y ?o= sobre utm_source; los parámetros de antes siguen igual');
      const v1 = await origenDe('?flujo=viejo&o=es', true), v2 = await origenDe('?flujo=viejo&origen=anuncio_trafico&utm_campaign=trafico_dic', true), v3 = await origenDe('?flujo=viejo&utm_source=facebook', true);
      ok(!v1.f3 && v1.ops === 4 && v1.origen === 'estado_whatsapp' && v2.origen === 'anuncio_trafico' && v2.camp === 'trafico_dic' && v3.origen === 'facebook', '?flujo=viejo abre el cotizador anterior; ahí también ?o=es → estado_whatsapp y los parámetros de antes funcionan igual');
      await cs.close(); }

    // ═══ Leads que vuelven a cotizar (mismo teléfono) ═══
    { const hoyTj = await a.evaluate(() => _lhHoy());
      // Lead que ya existía: teléfono con espacios, origen bio_instagram, interés 4, seguimiento vencido
      const idR = await a.evaluate(async () => { const r = await db.collection('home_leads').add({ nombre: 'PRUEBA Reincidente', telefono: '686 555 7777', canal: 'Cotizador web', servicio: 'Piso estampado', direccion: 'Col. Prueba',
        etapa: 'Cotización enviada', fechaContacto: '2026-11-01', proximoSeguimiento: '2026-11-05', creadoEn: '2026-11-01T18:00:00.000Z', origen: 'web', origenTrafico: 'bio_instagram', utm_campaign: 'nov',
        interes_nivel: 4, interesWeb: { clave: 'agendar_visita', ts: '2026-11-01T18:00:00.000Z' }, cotizacionId: 'cot_vieja', cotizacionFolio: 'HOME-20261101-001', m2: 20, totalWeb: 9999, sistemaWeb: 'Viejo', notas: 'nota vieja',
        historial: [{ etapa: 'Cotización enviada', fecha: '2026-11-01T18:00:00.000Z', usuario: 'Cotizador web' }] }); return r.id; });
      await limpiarLimites();
      // Vuelve por el flujo nuevo con ?o=fr y 40 m²
      const cr = await contexto(b, true, 390); const x = await pagina(cr);
      await x.goto(BASE + '/cotiza/?o=fr'); await x.waitForSelector('#f3 h1');
      await x.click('#f3-seguir'); await x.click('.f3-tam[data-tam="patio"]'); await x.click('#f3-seguir');
      await x.fill('#f3-nombre', 'PRUEBA Reincidente'); await x.fill('#f3-tel', '6865557777'); await x.click('#f3-enviar'); await enPaso4(x);
      const folioR = await x.evaluate(() => JSON.parse(sessionStorage.getItem('cw3_form')).res.folio);
      const dupl = await a.evaluate(async () => (await db.collection('home_leads').get()).docs.map(d => d.data()).filter(l => String(l.telefono).replace(/\D/g, '').slice(-10) === '6865557777').length);
      let lr = await leer(a, 'home_leads', idR);
      ok(dupl === 1 && lr.cotizacionFolio === folioR && lr.cotizaciones_count === 2, 'Reincidente (teléfono guardado con espacios): se actualiza su lead, sin duplicar; cotizaciones_count 2 (' + dupl + ' lead)');
      ok(lr.fechaContacto === '2026-11-01' && lr.origenTrafico === 'bio_instagram' && lr.utm_campaign === 'nov' && lr.creadoEn === '2026-11-01T18:00:00.000Z', 'Conserva la fecha de contacto y el origen original (bio_instagram)');
      const hc = (lr.historial || []).filter(h => h.tipo === 'cotizacion');
      ok(hc.length === 1 && hc[0].folio === folioR && hc[0].origen === 'anuncio_fracc' && /^\d{4}-\d\d-\d\dT/.test(hc[0].fecha), 'Historial: la cotización con fecha, folio y el origen nuevo (anuncio_fracc)');
      ok(lr.m2 === 40 && lr.totalWeb > 0 && lr.totalWeb !== 9999 && /Renovación de Piso Estampado/.test(lr.sistemaWeb) && lr.medidaAprox === 'Patio o terraza mediana', 'Resumen de la última cotización: servicio, 40 m², monto y folio');
      ok(lr.proximoSeguimiento === hoyTj && /^\d{4}-\d\d-\d\dT/.test(lr.ultima_actividad_en) && /Volvió a cotizar/.test(lr.notas) && /nota vieja/.test(lr.notas), 'Seguimiento vencido → hoy; ultima_actividad_en; nota "Volvió a cotizar" sin perder las anteriores');
      ok(lr.interes_nivel === 4 && lr.interesWeb.clave === 'agendar_visita', 'Interés: conserva "Quiere agendar visita" (nivel 4) al volver a cotizar');
      await x.click('.f3-nivel[data-nivel="2"]'); await x.waitForTimeout(1500);
      lr = await leer(a, 'home_leads', idR);
      ok(lr.interes_nivel === 4 && lr.interesWeb.clave === 'agendar_visita', 'Si en la nueva cotización elige un nivel menor (2), el lead conserva el más alto (4)');
      await cr.close();
      // Tercera vez (cotizador anterior), con seguimiento a futuro: no se mueve; el aviso dice "Volvió a cotizar"
      await a.evaluate(async id => { await db.collection('home_leads').doc(id).set({ proximoSeguimiento: '2099-01-01' }, { merge: true }); }, idR);
      await limpiarLimites();
      const cv3 = await contexto(b, true, 390); const v3 = await pagina(cv3);
      await v3.goto(BASE + '/cotiza/?flujo=viejo'); await v3.waitForSelector('.op');
      const r3 = await v3.evaluate(async () => { try{ const r = await firebase.app().functions('us-central1').httpsCallable('cotizadorHomeCrear')({ opcion: 'color', nombre: 'PRUEBA Reincidente', direccion: 'Calle Reincidente 3', telefono: '+52 686 555 7777', m2: 25 }); return r.data; }catch(e){ return { error: e.message }; } });
      await cv3.close();
      lr = await leer(a, 'home_leads', idR);
      ok(r3.cot && lr.cotizaciones_count === 3 && lr.cotizacionFolio === r3.cot.folio && lr.proximoSeguimiento === '2099-01-01' && (lr.historial || []).filter(h => h.tipo === 'cotizacion').length === 2, 'Tercera cotización: cotizaciones_count 3; el seguimiento a futuro no se mueve; 2 cotizaciones en el historial');
      const av = path.join(process.env.AVISO_PRUEBA_DIR, 'correo-' + (r3.cot && r3.cot.folio) + '.json');
      const avW = path.join(process.env.AVISO_PRUEBA_DIR, 'whatsapp-' + (r3.cot && r3.cot.folio) + '.json');
      const avc = fs.existsSync(av) ? JSON.parse(fs.readFileSync(av, 'utf8')) : null, avw = fs.existsSync(avW) ? JSON.parse(fs.readFileSync(avW, 'utf8')) : null;
      ok(avc && /^🔁 Volvió a cotizar · 🏠 Cotización web/.test(avc.asunto) && /Volvió a cotizar \(3 cotizaciones\)/.test(avc.texto) && /Volvió a cotizar/.test(avc.html) && avw && /^🔁 Volvió a cotizar/.test(avw.texto), 'Aviso (correo y WhatsApp): "Volvió a cotizar (3 cotizaciones)"');
      // CRM: arriba en la tabla, etiqueta y resaltado (3+)
      await a.evaluate(() => { selectModule('leadshome'); }); await a.waitForTimeout(1200);
      await a.evaluate(() => { lhLimpiarFiltros(); lhSetVista('tabla'); }); await a.waitForTimeout(400);
      const tabla = await a.evaluate(id => { const filas = Array.from(document.querySelectorAll('.lh-tabla tbody tr')); const tr = document.querySelector('.lh-tabla tr[data-lh-id="' + id + '"]');
        return { primero: filas[0] && filas[0].getAttribute('data-lh-id') === id, txt: tr ? tr.innerText : '', reinc: tr && tr.classList.contains('lh-fila-reinc') }; }, idR);
      ok(tabla.primero && /Volvió a cotizar \(3\)/.test(tabla.txt) && tabla.reinc, 'Tabla: el reincidente sube al primer lugar (aunque su contacto fue el 1 de nov), con "Volvió a cotizar (3)" y resaltado');
      ok(/bio_instagram/.test(tabla.txt), 'Tabla: la columna Origen conserva el origen original');
      await a.screenshot({ path: path.join(OUT, 'reincidente-tabla.png') });
      await a.evaluate(() => lhSetVista('tablero')); await a.waitForTimeout(300);
      const card = await a.evaluate(id => { const c = document.querySelector('.lh-card[data-lh-id="' + id + '"]'); const col = c && c.closest('.lh-col-body'); return { ok: !!c && c.classList.contains('lh-card-reinc') && /Volvió a cotizar \(3\)/.test(c.innerText), primero: col && col.querySelector('.lh-card') === c }; }, idR);
      ok(card.ok && card.primero, 'Tablero: tarjeta resaltada con "Volvió a cotizar (3)", primera de su columna');
      await a.evaluate(id => lhAbrirDetalle(id), idR); await a.waitForTimeout(300);
      const det = await a.evaluate(() => (document.querySelector('#lh-detalle .lh-historial') || {}).innerText || '');
      ok(new RegExp('Cotización ' + folioR).test(det) && /origen: anuncio_fracc/.test(det) && new RegExp('Cotización ' + (r3.cot && r3.cot.folio)).test(det), 'Detalle: el Historial muestra cada cotización con su folio y origen');
      await a.screenshot({ path: path.join(OUT, 'reincidente-historial.png') });
      await a.evaluate(() => { document.getElementById('lh-detalle')?.remove(); lhSetVista('tabla'); });
      // Perdido que vuelve: se reabre (mismo lead)
      const idP = await a.evaluate(async () => (await db.collection('home_leads').add({ nombre: 'PRUEBA Perdido', telefono: '6865558888', canal: 'WhatsApp', etapa: 'Perdido', fechaContacto: '2026-10-01', creadoEn: '2026-10-01T18:00:00.000Z', historial: [] })).id);
      await limpiarLimites();
      const cp = await contexto(b, true, 390); const pp = await pagina(cp);
      await pp.goto(BASE + '/cotiza/?flujo=viejo'); await pp.waitForSelector('.op');
      await pp.evaluate(async () => { await firebase.app().functions('us-central1').httpsCallable('cotizadorHomeCrear')({ opcion: 'color', nombre: 'PRUEBA Perdido', direccion: 'Calle Perdido 1', telefono: '6865558888', m2: 20 }); });
      await cp.close();
      const lp = await leer(a, 'home_leads', idP);
      const nP = await a.evaluate(async () => (await db.collection('home_leads').where('telefono', '==', '6865558888').get()).size);
      ok(nP === 1 && lp.etapa === 'Cotización enviada' && lp.cotizaciones_count === 1 && lp.fechaContacto === '2026-10-01' && lp.canal === 'WhatsApp', 'Un lead Perdido que vuelve a cotizar se reabre (mismo lead, sin duplicar)');
      // Lead nuevo: igual que antes (más su conteo y actividad)
      const nuevoL = (await a.evaluate(async () => (await db.collection('home_leads').where('telefono', '==', '6869990039').get()).docs.map(d => d.data())))[0];
      const avN = path.join(process.env.AVISO_PRUEBA_DIR, 'correo-' + (nuevoL && nuevoL.cotizacionFolio) + '.json');
      ok(nuevoL && nuevoL.cotizaciones_count === 1 && /^\d{4}-\d\d-\d\dT/.test(nuevoL.ultima_actividad_en) && nuevoL.etapa === 'Cotización enviada' && nuevoL.interesWeb.clave === 'solo'
        && (nuevoL.historial || []).filter(h => h.tipo === 'cotizacion').length === 1 && (!fs.existsSync(avN) || !/Volvió a cotizar/.test(fs.readFileSync(avN, 'utf8'))), 'Lead nuevo: igual que antes (Solo cotizó, Cotización enviada), con cotizaciones_count 1, sin "Volvió a cotizar"');
      ok(!/Volvió a cotizar/.test(await a.evaluate(() => { const l = _lhLeads.find(x => x.telefono === '6869990039'); const tr = l && document.querySelector('.lh-tabla tr[data-lh-id="' + l.id + '"]'); return tr ? tr.innerText : 'x'; })), 'Tabla: un lead con una sola cotización no lleva la etiqueta');
    }

    // Leads HOME: aviso en números inventados o raros (también los que ya estaban)
    { const ids = await a.evaluate(async () => { const add = (n, t) => db.collection('home_leads').add({ nombre: n, telefono: t, canal: 'Cotizador web', etapa: 'Nuevo', fechaContacto: '2026-12-01', creadoEn: '2026-12-01T18:00:00.000Z', historial: [] }).then(r => r.id);
        return { falso: await add('PRUEBA Tel Falso', '6861234567'), dudoso: await add('PRUEBA Tel Dudoso', '6861000001'), real: await add('PRUEBA Tel Real', '6864829173'), vacio: await add('PRUEBA Sin Tel', '') }; });
      await a.evaluate(() => { selectModule('leadshome'); }); await a.waitForTimeout(1500);
      await a.evaluate(() => { lhLimpiarFiltros(); lhSetVista('tabla'); }); await a.waitForTimeout(500);
      const fila = id => a.evaluate(id => { const tr = document.querySelector('.lh-tabla tr[data-lh-id="' + id + '"]'); return tr ? tr.innerText : 'SIN FILA'; }, id);
      const [tf, td, tr, tv] = [await fila(ids.falso), await fila(ids.dudoso), await fila(ids.real), await fila(ids.vacio)];
      ok(/Número falso/.test(tf) && /Revisar número/.test(td) && !/Número falso|Revisar número/.test(tr) && !/Número falso|Revisar número/.test(tv) && tv !== 'SIN FILA',
        'Tabla: "⚠️ Número falso" (686 123 4567), "⚠️ Revisar número" (686 100 0001); nada en un número normal ni sin teléfono');
      await a.evaluate(id => document.querySelector('.lh-tabla tr[data-lh-id="' + id + '"]').scrollIntoView({ block: 'center' }), ids.falso);
      await a.screenshot({ path: path.join(OUT, 'leads-tel-falso.png') });
      await a.evaluate(() => lhSetVista('tablero')); await a.waitForTimeout(400);
      ok(await a.evaluate(id => /Número falso/.test((document.querySelector('.lh-card[data-lh-id="' + id + '"]') || {}).innerText || ''), ids.falso), 'Tablero: la tarjeta también lleva "⚠️ Número falso"');
      await a.evaluate(ids => Promise.all(Object.values(ids).map(id => db.collection('home_leads').doc(id).delete())), ids);
      await a.evaluate(() => lhSetVista('tabla')); }

    // Predeterminado: /cotiza/ sin "flujo" abre el flujo nuevo (también el enlace del reel); ?flujo=actual, el de siempre
    { const cv = await contexto(b, true, 390); const v = await pagina(cv);
      await v.goto(BASE + '/cotiza/?origen=reel_organico&fbclid=IwY2xjawWNd2Zl'); await v.waitForSelector('#f3 h1', { timeout: 15000 }).catch(() => {});
      ok(await v.evaluate(() => window.DEFAULT_FLOW === '3pasos' && !!document.querySelector('#f3 h1') && getComputedStyle(document.querySelector('header.hero')).display === 'none'), '/cotiza/ sin "flujo" (enlace del reel): abre el flujo nuevo');
      ok(await v.evaluate(() => JSON.parse(sessionStorage.getItem('cw3_params')).origen === 'reel_organico'), 'Y guarda el origen reel_organico');
      const v2 = await pagina(cv);
      await v2.goto(BASE + '/cotiza/?flujo=actual'); await v2.waitForSelector('.op', { timeout: 15000 }).catch(() => {});
      ok((await v2.$$('.op')).length === 4 && !(await v2.$('#f3')) && await v2.isVisible('#forma'), '/cotiza/?flujo=actual: el cotizador de siempre (4 opciones, sin el flujo nuevo)');
      await cv.close(); }
    // Pixel bloqueado (adblock): el flujo funciona igual
    await limpiarLimites();
    const cb = await contexto(b, true, 390); const bl = await pagina(cb);
    // fbevents.js ya está bloqueado (como con adblock); además, que fbq lance error en cada llamada
    await bl.goto(URL3); await bl.waitForSelector('#f3 h1');
    await bl.evaluate(() => { window.fbq = function(){ throw new Error('Pixel bloqueado'); }; }); await bl.click('#f3-seguir'); await bl.fill('#f3-m2', '25'); await bl.click('#f3-seguir');
    await bl.fill('#f3-nombre', 'PRUEBA Sin Pixel'); await bl.fill('#f3-tel', '6869990005'); await bl.click('#f3-enviar');
    await enPaso4(bl);
    await bl.click('.f3-nivel[data-nivel="1"]'); await bl.waitForTimeout(300);
    ok(/Tu cotización está lista/.test(await bl.textContent('#f3 h1')) && !bl.errs.length, 'Con el Pixel bloqueado el flujo funciona sin errores ' + bl.errs.join(' | ').slice(0, 200));
    await cb.close();
    // Aviso de privacidad (borrador)
    const av = await (await fetch(BASE + '/cotiza/aviso-privacidad/')).text();
    ok(/Borrador para revisión/.test(av) && /noindex/.test(av) && /ventas@romsaindustrial\.com/.test(av) && /686 175 4812/.test(av) && /Mexicali/.test(av) && /ARCO/.test(av), 'Aviso de privacidad /cotiza/aviso-privacidad/: borrador, con datos de contacto y derechos ARCO');
    // Palabras prohibidas en la interfaz
    const textos = fs.readFileSync(path.join(RAIZ, 'cotiza', 'flujo3.js'), 'utf8') + av;
    ok(!/remodelaci[oó]n|barat[oa]|oferta|descuento|urge/i.test(textos), 'Sin palabras prohibidas (remodelación, barato, oferta, descuento, urge)');
  } catch (e) { console.error(e); ok(false, 'Excepción: ' + e.message); }
  finally { await b.close(); srv.kill(); }
  console.log(R.join('\n'));
  const f = R.filter(x => x.startsWith('FAIL')).length;
  console.log('\n' + (R.length - f) + '/' + R.length + ' PASS');
  process.exit(f ? 1 : 0);
})();
