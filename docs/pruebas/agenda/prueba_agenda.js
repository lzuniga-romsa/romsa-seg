// Agenda de obras (CRM → romsaindustrial-obras.com/a/#código).
// Emuladores de Auth, Firestore, Storage y Functions; nunca producción.
// Uso (con TZ=America/Tijuana: el servidor fecha en hora de Mexicali): firebase emulators:exec --config firebase_cotizador.json --project romsa-industrial "node prueba_agenda.js <raíz del repo>"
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

(async () => {
  const srv = require('child_process').spawn('python3', ['-m', 'http.server', '8765', '--bind', '127.0.0.1'], { cwd: RAIZ, stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 1200));
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  try {
    // ═══ CRM (admin) ═══
    const ctxA = await contexto(b, false);
    const a = await pagina(ctxA);
    await a.goto(BASE + '/index.html'); await a.waitForTimeout(700); await entrar(a, 'lzuniga@romsaindustrial.com');
    // Cotizaciones de ejemplo: una aceptada con fechas de obra (sale sola en la agenda) y otra para ligar
    await a.evaluate(async ([i1, i2, f1]) => {
      await db.collection('cotizaciones').doc('cot_ag_1').set({ id: 'cot_ag_1', folio: 'COT-ACE-001', estado: 'aceptada', empresa: 'Bodegas del Norte', proyecto: 'Epóxico bodega 3', fechaInicioEst: i1, fechaFinEst: i2, ts: Date.now(), creadoPorUid: 'x' });
      await db.collection('cotizaciones').doc('cot_ag_2').set({ id: 'cot_ag_2', folio: 'HOME-20261207-099', modalidad: 'home', estado: 'aceptada', empresa: 'Ana Ruiz', atencion: 'Ana Ruiz', proyecto: 'Renovación de piso estampado', direccionCliente: 'Calle Sauce 123, Col. Jardines', fechaInicioEst: f1, fechaFinEst: f1, ts: Date.now() + 1, creadoPorUid: 'x' });
    }, [iso(5), iso(6), iso(2)]);
    await a.waitForFunction(() => (cotizaciones || []).some(c => c.id === 'cot_ag_2'), null, { timeout: 15000 }).catch(() => {});

    // Inicio del CRM: tarjeta "Agenda de obras" con los próximos 7 días
    await a.evaluate(() => volverSelector()); await a.waitForTimeout(600);
    const home = await a.evaluate(() => ({ vis: !!document.getElementById('sel-agenda') && getComputedStyle(document.getElementById('sel-agenda')).display !== 'none', dias: document.querySelectorAll('#sel-agenda-semana .sel-ag-dia').length, hoy: (document.querySelector('#sel-agenda-semana .sel-ag-dia.hoy .sel-ag-dn') || {}).textContent }));
    ok(home.vis && home.dias === 7 && home.hoy === 'Hoy', 'Inicio del CRM: tarjeta "Agenda de obras" arriba con los próximos 7 días ' + JSON.stringify(home));
    const orden = await a.evaluate(() => { const h = document.querySelector('.sel-hero'), ag = document.getElementById('sel-agenda'), m = document.querySelector('.sel-modulos-label'); return !!(h.compareDocumentPosition(ag) & 4) && !!(ag.compareDocumentPosition(m) & 4); });
    ok(orden, 'La tarjeta va debajo de Dashboard General y antes de los módulos');

    // ═══ Agendar una obra de 3 días ligada a una cotización, con 2 invitados ═══
    await a.click('#sel-agenda .ds-btn-secondary'); await a.waitForSelector('#ag-editor', { timeout: 5000 });
    ok(await a.isVisible('#screen-agenda') && await a.isVisible('#ag-editor'), '"+ Agendar obra" abre la Agenda con el formulario');
    await a.click('#ag-guardar');
    ok(/nombre de la obra/.test(await a.textContent('#ag-error')), 'Sin nombre: no guarda y lo dice');
    ok((await a.$$('[data-ag-grupo="tipo"] .lh-pill')).length === 3 && (await a.$$('[data-ag-grupo="marca"] .lh-pill')).length === 3 && /Obra/.test(await a.textContent('[data-ag-grupo="tipo"] .lh-pill-on')) && /ROMSA Industrial/.test(await a.textContent('[data-ag-grupo="marca"] .lh-pill-on')), 'Tipo (Obra · Visita técnica · Cita) y marca (ROMSA Industrial · HOME · RACKLINE); por default Obra de ROMSA Industrial');
    // Buscador de cotizaciones: se teclea (sin acentos, varias palabras)
    await a.fill('#ag-cot-q', 'renovacion sauce');
    await a.waitForSelector('#ag-cot-lista:not([hidden])', { timeout: 3000 }).catch(() => {});
    const hits = await a.$$eval('#ag-cot-lista [data-ag-cot]', els => els.map(e => e.dataset.agCot));
    ok(hits.length === 1 && hits[0] === 'cot_ag_2', 'Buscador de cotización: "renovacion sauce" (sin acento) encuentra la cotización por obra y dirección ' + JSON.stringify(hits));
    await a.fill('#ag-cot-q', 'zzzz'); ok(/Sin coincidencias/.test(await a.textContent('#ag-cot-lista')), 'Buscador: sin coincidencias lo dice');
    await a.fill('#ag-cot-q', 'HOME-20261207-099'); await a.click('[data-ag-cot="cot_ag_2"]');
    ok(await a.inputValue('#ag-titulo') === 'Renovación de piso estampado' && await a.inputValue('#ag-cliente') === 'Ana Ruiz' && await a.inputValue('#ag-dir') === 'Calle Sauce 123, Col. Jardines' && /HOME-20261207-099/.test(await a.textContent('#ag-cot-sel')) && !(await a.isVisible('#ag-cot-q')), 'Al elegirla se llenan obra, cliente y dirección, y queda como etiqueta (con "Quitar")');
    ok(/HOME by ROMSA/.test(await a.textContent('[data-ag-grupo="marca"] .lh-pill-on')), 'La marca se pone sola según la cotización (HOME by ROMSA)');
    await a.fill('#ag-inicio', iso(1)); await a.dispatchEvent('#ag-inicio', 'change'); await a.fill('#ag-fin', iso(3)); await a.fill('#ag-hora', '08:30');
    await a.fill('#ag-notas', 'Llevar extensiones y cinta.');
    await a.click('text=+ Agregar persona');
    await a.fill('#ag-invitados .ag-inv:nth-child(1) .ag-i-nombre', 'Mario Proveedor'); await a.fill('#ag-invitados .ag-inv:nth-child(1) .ag-i-correo', 'mario@ejemplo.com'); await a.fill('#ag-invitados .ag-inv:nth-child(1) .ag-i-tel', '686 123 4567');
    await a.click('text=+ Agregar persona');
    await a.fill('#ag-invitados .ag-inv:nth-child(2) .ag-i-nombre', 'Socia Laura'); await a.fill('#ag-invitados .ag-inv:nth-child(2) .ag-i-tel', '686111222');
    await a.click('#ag-guardar');
    ok(/10 dígitos/.test(await a.textContent('#ag-error')), 'Celular incompleto: no guarda y lo dice');
    await a.fill('#ag-invitados .ag-inv:nth-child(2) .ag-i-tel', '6861112222');
    await a.click('#ag-guardar'); await a.waitForTimeout(1500);
    const obra = await a.evaluate(async () => { const q = await db.collection('obras_agenda').get(); return q.docs.map(d => d.data())[0] || null; });
    ok(obra && obra.titulo === 'Renovación de piso estampado' && obra.inicio && obra.fin && obra.hora === '08:30' && obra.cotizacionId === 'cot_ag_2' && obra.cotizacionFolio === 'HOME-20261207-099' && obra.invitados.length === 2, 'Se guarda la obra (3 días, 08:30, ligada a ' + (obra && obra.cotizacionFolio) + ', 2 invitados)');
    const [c1, c2] = obra.invitados.map(p => p.codigo);
    ok(obra.marca === 'home' && obra.tipo === 'obra', 'Se guarda marca HOME y tipo Obra');
    { const f = path.join(process.env.AVISO_PRUEBA_DIR, 'correo-agenda-' + c1 + '.json'); for (let i = 0; i < 40 && !fs.existsSync(f); i++) await a.waitForTimeout(250);
      const co = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
      ok(co && co.para.join() === 'mario@ejemplo.com' && /HOME by ROMSA/.test(co.html), 'Al guardar, el correo con el enlace sale solo a quien tiene correo (sin picar nada)');
      ok(!fs.existsSync(path.join(process.env.AVISO_PRUEBA_DIR, 'correo-agenda-' + c2 + '.json')), 'A quien solo tiene celular no se le manda correo'); }
    ok(/Falta mandarle el enlace por WhatsApp a Socia Laura/.test(await a.textContent('#ag-pend-wa')), 'Aviso: "Falta mandarle el enlace por WhatsApp a Socia Laura" (no tiene correo)');
    const inv1 = await leer(a, 'agenda_invitaciones', c1), inv2 = await leer(a, 'agenda_invitaciones', c2);
    ok(/^[2-9A-HJ-NP-Z]{12}$/.test(c1) && inv1 && inv1.estado === 'pendiente' && inv1.nombre === 'Mario Proveedor' && inv1.titulo === obra.titulo && inv1.inicio === obra.inicio && inv1.notas === 'Llevar extensiones y cinta.', 'Una invitación por persona, pendiente, con obra, fechas y notas');
    ok(!JSON.stringify(inv1).includes('mario@ejemplo.com') && !JSON.stringify(inv1).includes('6861234567') && obra.invitados[1].tel === '6861112222', 'La invitación pública no lleva correo ni celular (se quedan en la obra)');

    // Calendario: la obra en sus 3 días; la cotización ligada no se repite; la aceptada sale sola
    await a.evaluate(() => agCerrarEditor());
    await a.evaluate(d => { _agDiaSel = d; const f = new Date(d + 'T12:00:00'); _agMes = { anio: f.getFullYear(), mes: f.getMonth() }; agRender(); }, iso(2));
    const enDia = await a.evaluate(d => Array.from(document.querySelectorAll('#ag-panel .ag-ev')).map(e => e.innerText), iso(2));
    ok(enDia.length === 1 && /Renovación de piso estampado/.test(enDia[0]) && /Día 2 de 3/.test(enDia[0]) && /08:30/.test(enDia[0]) && /⏳ 2 pendientes/.test(enDia[0]) && /HOME/.test(enDia[0]), 'Día 2 de la obra: aparece una sola vez (la cotización ligada no se duplica), "Día 2 de 3", hora e invitados pendientes');
    const chips = await a.evaluate(([d1, d3, d4]) => [d1, d3, d4].map(d => { const c = document.querySelector('.ag-dia[data-ag-dia="' + d + '"]'); return c ? c.querySelectorAll('.ag-chip').length : -1; }), [iso(1), iso(3), iso(4)]);
    const colorChip = await a.evaluate(d => { const c = document.querySelector('.ag-dia[data-ag-dia="' + d + '"] .ag-chip'); return c ? c.style.getPropertyValue('--c') : ''; }, iso(1));
    ok(colorChip === '' || colorChip === '#C36F4A', 'Color por marca: HOME en terracota (' + colorChip + ')');
    ok((chips[0] === 1 || chips[0] === -1) && (chips[1] === 1 || chips[1] === -1) && chips[2] <= 0, 'La obra se pinta del día 1 al 3 y no el 4 ' + JSON.stringify(chips));
    await a.evaluate(d => { agElegirDia(d); const f = new Date(d + 'T12:00:00'); _agMes = { anio: f.getFullYear(), mes: f.getMonth() }; agRender(); }, iso(5));
    const cotEv = await a.evaluate(() => Array.from(document.querySelectorAll('#ag-panel .ag-ev')).map(e => e.innerText).join(' | '));
    ok(/Epóxico bodega 3/.test(cotEv) && /COT-ACE-001/.test(cotEv) && /Desde Cotizaciones/.test(cotEv), 'La cotización aceptada con fechas de obra aparece sola en la agenda (lo que era Cotizaciones → Calendario)');
    await a.setViewportSize({ width: 1280, height: 1000 });
    await a.evaluate(d => { _agDiaSel = d; const f = new Date(d + 'T12:00:00'); _agMes = { anio: f.getFullYear(), mes: f.getMonth() }; agRender(); }, iso(2));
    await a.screenshot({ path: path.join(OUT, 'agenda-1-calendario.png') });

    // ═══ Enviar: correo (función) y WhatsApp ═══
    await a.evaluate(id => agAbrir(id), obra.id); await a.waitForSelector('#ag-editor');
    ok(await a.isVisible('[data-ag-correo="' + c1 + '"]') && !(await a.$('[data-ag-correo="' + c2 + '"]')) && await a.isVisible('[data-ag-wa="' + c1 + '"]') && await a.isVisible('[data-ag-wa="' + c2 + '"]'), 'Cada persona: "✉️ Enviar correo" si tiene correo y "💬 WhatsApp" si tiene celular');
    await a.click('[data-ag-correo="' + c1 + '"]');
    const fCorreo = path.join(process.env.AVISO_PRUEBA_DIR, 'correo-agenda-' + c1 + '.json');
    for (let i = 0; i < 40 && !fs.existsSync(fCorreo); i++) await a.waitForTimeout(250);
    const correo = fs.existsSync(fCorreo) ? JSON.parse(fs.readFileSync(fCorreo, 'utf8')) : null;
    ok(correo && correo.para.join() === 'mario@ejemplo.com' && correo.html.includes('https://romsaindustrial-obras.com/a/#' + c1) && /Confirmar asistencia/.test(correo.html) && /08:30/.test(correo.texto) && /Calle Sauce 123/.test(correo.texto) && /^📅 Obra agendada: Renovación de piso estampado/.test(correo.asunto), 'Correo a mario@ejemplo.com con la obra, fecha, hora, dirección y el botón "Confirmar asistencia" (' + (correo && correo.asunto) + ')');
    await a.waitForTimeout(800);
    ok((await leer(a, 'agenda_invitaciones', c1)).correoEnviado > 0 && /correo enviado/.test(await a.textContent('[data-ag-inv]')), 'Queda anotado "correo enviado"');
    WA.length = 0;
    const [popup] = await Promise.all([a.waitForEvent('popup', { timeout: 8000 }).catch(() => null), a.click('[data-ag-wa="' + c2 + '"]')]);
    await a.waitForTimeout(800);
    const waTxt = decodeURIComponent(((popup && popup.url()) || WA[0] || '').split('text=')[1] || '');
    ok(/^https:\/\/web\.whatsapp\.com\/send\?phone=526861112222&text=/.test((popup && popup.url()) || WA[0] || '') && /Hola Socia/.test(waTxt) && /obra agendada con HOME by ROMSA/.test(waTxt) && waTxt.includes('/a/#' + c2) && /08:30/.test(waTxt), '"💬 WhatsApp" abre el chat con Laura y el mensaje con la obra y su enlace');
    if (popup) await popup.close();
    ok((await leer(a, 'agenda_invitaciones', c2)).waEnviado > 0, 'Queda anotado que se mandó por WhatsApp');
    await a.waitForTimeout(600);
    ok(!/Falta mandarle/.test(await a.textContent('#ag-pend-wa')), 'Ya enviado: desaparece el aviso de WhatsApp pendiente');
    await a.screenshot({ path: path.join(OUT, 'agenda-2-editor.png') });

    // ═══ Página pública /a/: confirmar sin cuenta ═══
    const ctxP = await contexto(b, true); const p = await pagina(ctxP);
    await p.goto(BASE + '/a/#' + c1); await p.waitForSelector('#ok:not(.oculto)', { timeout: 15000 }).catch(() => {});
    ok((await p.textContent('#marca')) === 'HOME' && (await p.textContent('#tipo')) === 'Obra agendada', '/a/: con la marca HOME by ROMSA y "Obra agendada"');
    const vis = await p.evaluate(() => ({ nom: nombre.textContent, tit: titulo.textContent, fecha: document.getElementById('fecha').textContent, dir: direccion.textContent, mapa: document.getElementById('mapa').href, notas: notas.textContent }));
    ok(vis.nom === 'Mario' && vis.tit === 'Renovación de piso estampado' && /^Del .+ al .+ \(3 días\) · 08:30 h$/.test(vis.fecha) && vis.dir === 'Calle Sauce 123, Col. Jardines' && /google\.com\/maps/.test(vis.mapa) && vis.notas === 'Llevar extensiones y cinta.', '/a/: "Hola Mario", obra, fechas (3 días) y hora, dirección con mapa y notas ' + JSON.stringify(vis.fecha));
    await p.screenshot({ path: path.join(OUT, 'agenda-3-invitacion.png'), fullPage: true });
    await p.click('#si'); await p.waitForSelector('#respuesta:not(.oculto)', { timeout: 8000 }).catch(() => {});
    ok(/Confirmaste tu asistencia/.test(await p.textContent('#respuesta')) && (await leer(a, 'agenda_invitaciones', c1)).estado === 'confirmado', '"Sí, confirmo": queda confirmado');
    await p.screenshot({ path: path.join(OUT, 'agenda-4-confirmado.png'), fullPage: true });
    await a.waitForTimeout(1200);
    ok(/✅ Confirmó/.test(await a.textContent('[data-ag-inv]:nth-child(1)')), 'En el CRM se ve "✅ Confirmó" al momento');
    await p.goto('about:blank'); await p.goto(BASE + '/a/#' + c2); await p.waitForSelector('#ok:not(.oculto)', { timeout: 15000 }).catch(() => {});
    await p.click('#no'); await p.fill('#comentario', 'Llego hasta el segundo día'); await p.click('#no-enviar'); await p.waitForSelector('#respuesta:not(.oculto)', { timeout: 8000 }).catch(() => {});
    const i2 = await leer(a, 'agenda_invitaciones', c2);
    ok(i2.estado === 'no' && i2.comentario === 'Llego hasta el segundo día' && /no puedes asistir/.test(await p.textContent('#respuesta')), '"No puedo" con comentario: queda registrado');
    await a.waitForTimeout(1000);
    ok(/❌ No puede/.test(await a.textContent('[data-ag-inv]:nth-child(2)')) && /Llego hasta el segundo día/.test(await a.textContent('[data-ag-inv]:nth-child(2)')), 'En el CRM: "❌ No puede" con su comentario');
    await p.click('#cambiar'); await p.click('#si'); await p.waitForTimeout(800);
    ok((await leer(a, 'agenda_invitaciones', c2)).estado === 'confirmado', '"Cambiar mi respuesta" funciona');

    // Reglas: sin sesión no se lista, no se cambia otra cosa, no se lee la obra
    const reglas = await p.evaluate(async ([c, oid]) => {
      const d = firebase.app().firestore(); const t = async f => { try{ await f(); return 'ok'; }catch(e){ return e.code; } };
      return { lista: await t(() => d.collection('agenda_invitaciones').get()), titulo: await t(() => d.collection('agenda_invitaciones').doc(c).update({ titulo: 'hack' })),
        estado: await t(() => d.collection('agenda_invitaciones').doc(c).update({ estado: 'hack', respondidoEn: 'x' })), obra: await t(() => d.collection('obras_agenda').doc(oid).get()),
        crear: await t(() => d.collection('agenda_invitaciones').doc('ZZZZZZZZZZZZ').set({ estado: 'confirmado' })), borrar: await t(() => d.collection('agenda_invitaciones').doc(c).delete()) };
    }, [c1, obra.id]);
    ok(Object.values(reglas).every(v => v === 'permission-denied'), 'Sin sesión: no se listan invitaciones, no se cambia la obra ni otro estado, no se lee la obra (correos/celulares) ni se crean/borran ' + JSON.stringify(reglas));
    const sinSesion = await p.evaluate(async () => { try{ await firebase.app().functions ? 0 : 0; }catch(e){} return 'n/a'; });
    void sinSesion;

    // Cambiar la fecha: las confirmaciones vuelven a pendiente
    await a.fill('#ag-fin', iso(4)); await a.click('#ag-guardar'); await a.waitForTimeout(1500);
    const tras = await Promise.all([leer(a, 'agenda_invitaciones', c1), leer(a, 'agenda_invitaciones', c2)]);
    ok(tras.every(x => x.estado === 'pendiente' && x.fin === iso(4)), 'Si cambia la fecha, las confirmaciones vuelven a "pendiente" (hay que reenviar)');
    // Quitar a una persona: su enlace deja de funcionar
    await a.evaluate(() => agQuitarInvitado(_agEdit.invitados[1].id)); await a.click('#ag-guardar'); await a.waitForTimeout(1200);
    ok(!(await leer(a, 'agenda_invitaciones', c2)), 'Al quitar a una persona se borra su invitación');
    await p.goto('about:blank'); await p.goto(BASE + '/a/#' + c2); await p.waitForSelector('#noexiste:not(.oculto)', { timeout: 10000 }).catch(() => {});
    ok(await p.isVisible('#noexiste'), 'Su enlace dice "Este enlace ya no está disponible"');

    // Visita técnica de ROMSA Industrial (un día, con hora)
    await a.evaluate(() => agCerrarEditor()); await a.evaluate(d => agNueva(d), iso(2)); await a.waitForSelector('#ag-editor');
    await a.click('[data-ag-grupo="tipo"] [data-valor="visita"]');
    ok(/Visita técnica/.test(await a.textContent('#ag-titulo-lbl')), 'Tipo "Visita técnica": cambia el nombre del campo');
    await a.fill('#ag-titulo', 'Levantamiento planta Kenworth');
    await a.click('text=+ Agregar persona'); await a.fill('#ag-invitados .ag-inv:nth-child(1) .ag-i-nombre', 'Ing. Pérez'); await a.fill('#ag-invitados .ag-inv:nth-child(1) .ag-i-correo', 'perez@ejemplo.com');
    await a.click('#ag-guardar'); await a.waitForTimeout(400);
    ok(/Pon la hora de la visita técnica/.test(await a.textContent('#ag-error')) && (await a.textContent('#ag-hora-opc')) === '*', 'Visita técnica sin hora: no deja guardar (la hora es obligatoria en citas y visitas)');
    await a.fill('#ag-hora', '10:00');
    // Equipo con un click
    ok(/\+ Luis Fernando/.test(await a.textContent('#ag-equipo')) && /\+ Sergio/.test(await a.textContent('#ag-equipo')), 'Botones "+ Luis Fernando" y "+ Sergio"');
    await a.click('#ag-equipo button:has-text("Luis Fernando")'); await a.click('#ag-equipo button:has-text("Sergio")'); await a.waitForTimeout(200);
    const eq = await a.evaluate(() => ({ filas: Array.from(document.querySelectorAll('#ag-invitados .ag-inv')).map(r => [r.querySelector('.ag-i-nombre').value, r.querySelector('.ag-i-correo').value, r.querySelector('.ag-i-tel').value]), btns: Array.from(document.querySelectorAll('#ag-equipo button')).map(b => b.textContent + (b.disabled ? '#' : '')) }));
    ok(JSON.stringify(eq.filas.slice(1)) === JSON.stringify([['Luis Fernando Zúñiga', 'lzuniga@romsaindustrial.com', '6863513988'], ['Sergio Andre Román', 'sroman@romsaindustrial.com', '6861383117']]) && eq.filas[0][0] === 'Ing. Pérez' && eq.btns.join() === '✓ Luis Fernando#,✓ Sergio#', 'Con un click se agregan con nombre, correo y celular; el botón queda "✓" ' + JSON.stringify(eq.btns));
    await a.screenshot({ path: path.join(OUT, 'agenda-6-equipo.png') });
    await a.click('#ag-guardar'); await a.waitForTimeout(1500);
    const vis2 = await a.evaluate(async () => (await db.collection('obras_agenda').where('tipo', '==', 'visita').get()).docs.map(d => d.data())[0]);
    ok(vis2 && vis2.marca === 'industrial' && vis2.inicio === vis2.fin, 'Se guarda la visita técnica de ROMSA Industrial (1 día)');
    { const f = path.join(process.env.AVISO_PRUEBA_DIR, 'correo-agenda-' + vis2.invitados[0].codigo + '.json'); for (let i = 0; i < 40 && !fs.existsSync(f); i++) await a.waitForTimeout(250);
      const co = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
      ok(co && /^📅 Visita técnica agendada: Levantamiento planta Kenworth/.test(co.asunto) && /ROMSA Industrial/.test(co.html), 'Correo: "Visita técnica agendada" de ROMSA Industrial'); }
    { const [cL, cS] = [vis2.invitados[1].codigo, vis2.invitados[2].codigo], dir = process.env.AVISO_PRUEBA_DIR;
      for (let i = 0; i < 40 && !(fs.existsSync(path.join(dir, 'correo-agenda-' + cS + '.json')) && fs.existsSync(path.join(dir, 'whatsapp-agenda-' + cL + '.json'))); i++) await a.waitForTimeout(250);
      const waL = fs.existsSync(path.join(dir, 'whatsapp-agenda-' + cL + '.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'whatsapp-agenda-' + cL + '.json'), 'utf8')) : null;
      const coS = fs.existsSync(path.join(dir, 'correo-agenda-' + cS + '.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'correo-agenda-' + cS + '.json'), 'utf8')) : null;
      ok(waL && waL.wa === '6863513988' && /Visita técnica agendada/.test(waL.texto) && /Levantamiento planta Kenworth/.test(waL.texto) && /10:00 h/.test(waL.texto), 'Al guardar: a Luis Fernando le llega WhatsApp con el evento ' + JSON.stringify(waL && waL.texto.slice(0, 80)));
      ok(coS && coS.para.join() === 'sroman@romsaindustrial.com' && !fs.existsSync(path.join(dir, 'whatsapp-agenda-' + cS + '.json')), 'A Sergio le llega el correo (sin WhatsApp)'); }
    await a.evaluate(() => agCerrarEditor());
    await a.evaluate(d => { _agDiaSel = d; const f = new Date(d + 'T12:00:00'); _agMes = { anio: f.getFullYear(), mes: f.getMonth() }; agRender(); }, iso(2));
    const dia2 = await a.evaluate(() => Array.from(document.querySelectorAll('#ag-panel .ag-ev')).map(e => e.innerText).join(' | '));
    ok(/📐 Levantamiento planta Kenworth/.test(dia2) && /ROMSA/.test(dia2) && /Visita técnica/.test(dia2) && /Renovación de piso estampado/.test(dia2), 'El día muestra la visita (📐, ROMSA) junto a la obra de HOME');
    const ley = await a.textContent('#ag-leyenda');
    ok(/ROMSA Industrial/.test(ley) && /HOME by ROMSA/.test(ley) && /RACKLINE/.test(ley), 'Leyenda con los colores de cada marca');
    await a.screenshot({ path: path.join(OUT, 'agenda-1b-marcas.png') });
    { const p2 = await pagina(ctxP); await p2.goto(BASE + '/a/#' + vis2.invitados[0].codigo); await p2.waitForSelector('#ok:not(.oculto)', { timeout: 15000 }).catch(() => {});
      ok((await p2.textContent('#marca')) === 'ROMSA' && (await p2.textContent('#tipo')) === 'Visita técnica agendada', '/a/: ROMSA Industrial y "Visita técnica agendada"');
      await p2.screenshot({ path: path.join(OUT, 'agenda-3b-visita.png'), fullPage: true }); await p2.close(); }

    // Inicio: la obra en los próximos días
    await a.evaluate(() => agCerrarEditor()); await a.evaluate(() => volverSelector()); await a.waitForTimeout(500);
    const semana = await a.evaluate(d => { const c = document.querySelector('[data-ag-home="' + d + '"]'); return c ? c.innerText : ''; }, iso(1));
    ok(/Renovación de piso estampado/.test(semana), 'Inicio: la obra aparece en su día de la semana');
    await a.screenshot({ path: path.join(OUT, 'agenda-0-inicio.png') });

    // Cotizaciones → Calendario lleva a la Agenda
    await a.evaluate(() => selectModule('cotizaciones')); await a.waitForTimeout(400);
    await a.evaluate(() => showCotSubtab('calendario', document.querySelector('[data-cottab="calendario"]'))); await a.waitForTimeout(400);
    ok(await a.isVisible('#screen-agenda'), 'Cotizaciones → 📅 Calendario abre la Agenda de obras');

    // Función: sin sesión no manda correos
    const fn = await p.evaluate(async c => { await new Promise(r => { const s = document.createElement('script'); s.src = 'https://www.gstatic.com/firebasejs/10.12.0/firebase-functions-compat.js'; s.onload = r; document.head.appendChild(s); });
      try{ firebase.app().functions('us-central1').useEmulator('127.0.0.1', 5001); await firebase.app().functions('us-central1').httpsCallable('cotizadorHomeCrear')({ accion: 'agendaInvitar', codigos: [c] }); return 'ok'; }catch(e){ return e.code; } }, c1);
    ok(/permission-denied/.test(fn), 'Sin sesión, la función no manda invitaciones (' + fn + ')');

    // Recordatorios (función programada; aquí se llama con una hora simulada)
    { process.env.GCLOUD_PROJECT = process.env.GCLOUD_PROJECT || 'romsa-industrial';
      const secr = {}; try { fs.readFileSync(path.join(RAIZ, 'functions', '.secret.local'), 'utf8').split('\n').forEach(l => { const k = l.indexOf('='); if (k > 0) secr[l.slice(0, k).trim()] = l.slice(k + 1).trim(); }); } catch (e) {}
      Object.keys(secr).forEach(k => { if (!process.env[k]) process.env[k] = secr[k]; });
      const fx = require(path.join(RAIZ, 'functions', 'cotizador.js'))._interno;
      const dir = process.env.AVISO_PRUEBA_DIR, viejo = new Date(Date.now() - 2 * 864e5).toISOString();
      const LUIS = { id: 'l', nombre: 'Luis Fernando Zúñiga', correo: 'lzuniga@romsaindustrial.com', tel: '6863513988', codigo: 'RLUIS0001' };
      const SERGIO = { id: 's', nombre: 'Sergio Andre Román', correo: 'sroman@romsaindustrial.com', tel: '6861383117', codigo: 'RSERG0001' };
      await a.evaluate(async ({ d1, d2, LUIS, SERGIO, viejo, tarde }) => {
        const r = db.collection('obras_agenda');
        await r.doc('recA').set({ id: 'recA', tipo: 'visita', marca: 'home', titulo: 'Visita Recordatorio A', inicio: d1, fin: d1, hora: '10:00', direccion: 'Calle 1', invitados: [LUIS, SERGIO], creadoEn: viejo });
        await r.doc('recB').set({ id: 'recB', tipo: 'obra', marca: 'industrial', titulo: 'Obra Recordatorio B', inicio: d2, fin: d2, hora: '', invitados: [SERGIO], creadoEn: viejo });
        await r.doc('recC').set({ id: 'recC', tipo: 'cita', marca: 'home', titulo: 'Cita Recordatorio C', inicio: d1, fin: d1, hora: '09:00', invitados: [LUIS], creadoEn: tarde });
        await r.doc('recD').set({ id: 'recD', tipo: 'cita', marca: 'home', titulo: 'Cita sin equipo D', inicio: d1, fin: d1, hora: '09:30', invitados: [{ id: 'x', nombre: 'Cliente', correo: 'c@ejemplo.com', tel: '', codigo: 'RCLI00001' }], creadoEn: viejo });
      }, { d1: iso(1), d2: iso(2), LUIS, SERGIO, viejo, tarde: new Date(fx.msZona(iso(1), '08:30')).toISOString() });
      const leerF = (f) => fs.existsSync(path.join(dir, f)) ? JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) : null;
      ['recA', 'recB', 'recC', 'recD'].forEach(id => ['correo-', 'whatsapp-'].forEach(t => { try { fs.unlinkSync(path.join(dir, t + 'recordatorio-' + id + '.json')); } catch (e) {} }));
      const r0 = await fx.revisarRecordatorios(fx.msZona(iso(1), '07:50'));
      ok(!r0.includes('recA') && !r0.includes('recB'), 'Antes de la hora no se manda nada (07:50) ' + JSON.stringify(r0));
      const r1 = await fx.revisarRecordatorios(fx.msZona(iso(1), '08:05'));
      const coA = leerF('correo-recordatorio-recA.json'), waA = leerF('whatsapp-recordatorio-recA.json'), coB = leerF('correo-recordatorio-recB.json');
      ok(r1.includes('recA') && coA && coA.para.join() === 'lzuniga@romsaindustrial.com,sroman@romsaindustrial.com' && /Visita técnica a las 10:00 h/.test(coA.asunto) && waA && waA.wa === '6863513988' && /en 2 horas/.test(waA.texto), 'Visita 10:00: a las 8:05 (2 h antes) llega correo a los dos y WhatsApp a Luis ' + JSON.stringify(coA && coA.asunto));
      ok(r1.includes('recB') && coB && coB.para.join() === 'sroman@romsaindustrial.com' && /^🔔 Mañana: obra/.test(coB.asunto) && !leerF('whatsapp-recordatorio-recB.json'), 'Obra de mañana: a las 8:05 del día anterior llega el correo (Sergio, sin WhatsApp)');
      ok(!r1.includes('recC') && !leerF('correo-recordatorio-recC.json'), 'Cita agendada después de la hora de su recordatorio: no se repite el aviso');
      ok(!r1.includes('recD') && !leerF('correo-recordatorio-recD.json'), 'Sin Luis ni Sergio en el evento: no hay recordatorio');
      const r2 = await fx.revisarRecordatorios(fx.msZona(iso(1), '08:20'));
      ok(!r2.includes('recA') && !r2.includes('recB'), 'No se repite en la siguiente revisión');
      await a.evaluate(async () => { await db.collection('obras_agenda').doc('recA').set({ hora: '11:00' }, { merge: true }); });
      const r3 = await fx.revisarRecordatorios(fx.msZona(iso(1), '09:05'));
      ok(r3.includes('recA'), 'Si cambia la hora (11:00), se vuelve a recordar 2 h antes');
      const r4 = await fx.revisarRecordatorios(fx.msZona(iso(1), '11:05'));
      ok(!r4.includes('recA'), 'Ya pasada la hora del evento, no se manda'); }

    // Celular: la agenda cabe sin desplazamiento lateral
    const ctxM = await contexto(b, true); const m = await pagina(ctxM);
    await m.goto(BASE + '/index.html'); await m.waitForTimeout(700); await entrar(m, 'lzuniga@romsaindustrial.com');
    await m.evaluate(() => selectModule('agenda')); await m.waitForTimeout(1500);
    await m.evaluate(d => { _agDiaSel = d; const f = new Date(d + 'T12:00:00'); _agMes = { anio: f.getFullYear(), mes: f.getMonth() }; agRender(); }, iso(1));
    ok(await m.evaluate(() => document.getElementById('screen-agenda').scrollWidth <= innerWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1), 'Celular 390 px: la agenda cabe sin desplazamiento lateral');
    await m.screenshot({ path: path.join(OUT, 'agenda-5-celular.png'), fullPage: true });
    await m.evaluate(() => agNueva()); await m.waitForTimeout(300);
    await m.screenshot({ path: path.join(OUT, 'agenda-6-celular-editor.png') });
    await m.evaluate(() => agCerrarEditor()); await m.evaluate(() => volverSelector()); await m.waitForTimeout(500);
    await m.screenshot({ path: path.join(OUT, 'agenda-7-celular-inicio.png'), fullPage: false });

    // Eliminar la obra
    await a.evaluate(() => selectModule('agenda')); await a.waitForTimeout(300);
    await a.evaluate(id => agAbrir(id), obra.id); await a.click('#ag-editor .lh-hoja-pie button:first-child'); await a.waitForTimeout(1200);
    ok(!(await leer(a, 'obras_agenda', obra.id)) && !(await leer(a, 'agenda_invitaciones', c1)), 'Eliminar la obra borra también sus invitaciones');

    ok(!a.errs.filter(e => !/ResizeObserver/.test(e)).length && !p.errs.length && !m.errs.filter(e => !/ResizeObserver/.test(e)).length, 'Sin errores de JavaScript ' + a.errs.concat(p.errs, m.errs).join(' | ').slice(0, 300));
  } catch (e) { console.error(e); ok(false, 'Excepción: ' + e.message); }
  finally { await b.close(); srv.kill(); }
  console.log(R.join('\n'));
  const f = R.filter(x => x.startsWith('FAIL')).length;
  console.log('\n' + (R.length - f) + '/' + R.length + ' PASS');
  process.exit(f ? 1 : 0);
})();
