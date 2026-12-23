// Reparto HOME (RP-15): utilidad por obra y reparto entre socios.
// Emuladores de Auth y Firestore; nunca producción.
// Uso: firebase emulators:exec --only auth,firestore --config firebase_cotizador.json --project romsa-industrial "TZ=America/Tijuana node prueba_reparto.js <raíz del repo>"
// (desde la carpeta de pruebas con node_modules: firebase y jspdf; las reglas del emulador
// deben ser una copia de firestore.rules del repo)
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const path = require('path'), fs = require('fs');
const RAIZ = process.argv[2] || '/home/user/romsa-seg';
const NM = path.join(process.env.REGR_DIR || __dirname, 'node_modules');
const OUT = path.join(__dirname, 'capturas'); fs.mkdirSync(OUT, { recursive: true });
const BASE = 'http://127.0.0.1:8766';
const R = []; const ok = (c, l) => { R.push((c ? 'PASS' : 'FAIL') + ' - ' + l); if (!c) console.error('FAIL:', l); };
// El dueño del módulo se lee del propio CRM (no se escribe aquí)
const DUENO = (fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8').match(/const REPARTO_DUENO = "([^"]+)"/) || [])[1];
const OTRO = 'socio.prueba@ejemplo.test';
const TECNICO = 'tecnico.prueba@ejemplo.test';
const ADMIN_ROL = 'admin.rol.prueba@ejemplo.test';

async function contexto(b, ancho){
  const ctx = await b.newContext(ancho < 700 ? { viewport: { width: ancho, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, acceptDownloads: true } : { viewport: { width: ancho, height: 1000 }, acceptDownloads: true });
  await ctx.route('**/*', r => { const u = r.request().url(); const m = u.match(/gstatic\.com\/firebasejs\/[\d.]+\/(firebase-[\w-]+\.js)/);
    if (m) return r.fulfill({ path: path.join(NM, 'firebase', m[1]), contentType: 'application/javascript' });
    if (/jspdf\.umd\.min\.js$/.test(u)) return r.fulfill({ path: path.join(NM, 'jspdf/dist/jspdf.umd.min.js'), contentType: 'application/javascript' });
    if (/^(file|data|blob):/.test(u) || /^http:\/\/(127\.0\.0\.1|localhost):(9099|8085|9199|8766|5001)\//.test(u)) return r.continue(); return r.abort(); });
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
  await p.waitForTimeout(1800);
}
const sinScroll = p => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && (document.getElementById('screen-repartohome').scrollWidth <= document.getElementById('screen-repartohome').clientWidth + 1));
const cardVisible = p => p.evaluate(() => { const c = document.getElementById('mod-card-repartohome'); return !!c && getComputedStyle(c).display !== 'none'; });
const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
const dinero = n => (n < 0 ? '-$' : '$') + Math.abs(r2(n)).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

(async () => {
  const srv = require('child_process').spawn('python3', ['-m', 'http.server', '8766', '--bind', '127.0.0.1'], { cwd: RAIZ, stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 1200));
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  try {
    ok(!!DUENO, 'Dueño del módulo definido en el CRM');
    const ctx = await contexto(b, 1440);
    const a = await pagina(ctx);
    await a.goto(BASE + '/index.html'); await a.waitForTimeout(700); await entrar(a, DUENO);
    // Cotizaciones y costeo de prueba (solo en el emulador)
    await a.evaluate(async () => {
      const C = (id, d) => db.collection('cotizaciones').doc(id).set(Object.assign({ id, ts: Date.now(), creadoPorUid: firebase.auth().currentUser.uid, partidas: [{ servicio: 'Piso estampado', qty: 85, unit: 'm²', precio: 740.74 }] }, d));
      await db.collection('costeos').doc('pr_costeo1').set({ id: 'pr_costeo1', modalidad: 'home', proyecto: 'PRUEBA Costeo', anticipo: { pct: 60 }, costoTotal: 32450,
        sistemas: [{ id: 's1', nombre: 'Estampado', partidas: [
          { tipo: 'material', descripcion: 'Concreto premezclado', cantidad: 8.5, costoUnit: 2100 },
          { tipo: 'material', descripcion: 'Color y endurecedor', cantidad: 1, costoUnit: 4000 },
          { tipo: 'mo', descripcion: 'Cuadrilla', cantidad: 3, costoUnit: 3200 },
          { tipo: 'indirecto', descripcion: 'Gasolina', cantidad: 1, costoUnit: 1000 },
          { tipo: 'material', descripcion: 'Sin costo', cantidad: 0, costoUnit: 50 } ] }] });
      await C('pr_cot_home', { folio: 'HOME-20261212-904', modalidad: 'home', proyecto: 'PRUEBA Piso estampado', atencion: 'PRUEBA Fam. Ramírez', subtotal: 62962.96, iva: 5037.04, granTotal: 68000, estado: 'aceptada', fechaGanada: '2026-12-10', costeoIdOrigen: 'pr_costeo1' });
      await C('pr_cot_home_rech', { folio: 'HOME-20261201-905', modalidad: 'home', proyecto: 'PRUEBA Rechazada', atencion: 'PRUEBA Sr. Rechazo', subtotal: 1000, iva: 80, granTotal: 1080, estado: 'rechazada' });
      await C('pr_cot_ind', { folio: 'ELM-001', modalidad: 'industrial', proyecto: 'PRUEBA Industrial', subtotal: 1000, iva: 80, granTotal: 1080, estado: 'aceptada' });
    });
    await a.waitForTimeout(1200);
    ok(await cardVisible(a), 'Dueño: ve la tarjeta "Reparto HOME" en el menú');
    await a.evaluate(() => selectModule('repartohome')); await a.waitForTimeout(800);
    ok(await a.evaluate(() => document.getElementById('screen-repartohome').classList.contains('active') && /Sin repartos en/.test(document.getElementById('rp-raiz').innerText)), 'Abre el módulo vacío con el mes actual');

    // Nuevo reparto: solo cotizaciones HOME aceptadas (las demás, buscando)
    await a.click('#rp-nuevo'); await a.waitForTimeout(400);
    const opc = await a.evaluate(() => Array.from(document.querySelectorAll('.rp-opc')).map(o => o.innerText.replace(/\s+/g, ' ')));
    ok(opc.length === 1 && /PRUEBA Piso estampado/.test(opc[0]) && /HOME-20261212-904 · 85 m² · aceptada 10 dic/.test(opc[0]) && /\$68,000/.test(opc[0]) && /con costeo/.test(opc[0]), 'Nuevo reparto: lista solo la cotización HOME aceptada, con folio, m², monto y "con costeo" ' + JSON.stringify(opc));
    await a.fill('#rp-buscar', 'rechaz'); await a.waitForTimeout(300);
    ok(await a.evaluate(() => document.querySelectorAll('.rp-opc').length === 1 && /PRUEBA Rechazada/.test(document.querySelector('.rp-opc').innerText)), 'Buscando aparecen las demás cotizaciones HOME (no las industriales)');
    await a.fill('#rp-buscar', ''); await a.waitForTimeout(300);
    ok(await a.evaluate(() => document.getElementById('rp-crear').disabled), '"Crear reparto" desactivado hasta elegir una cotización');
    await a.click('.rp-opc'); await a.click('#rp-crear'); await a.waitForTimeout(1500);
    const pre = await a.evaluate(() => ({ venta: _rpEdit.venta, cobros: _rpEdit.cobros.map(c => [c.tipo, c.monto, c.recibio]), gastos: _rpEdit.gastos.map(g => [g.cat, g.concepto, g.monto, g.estimado, g.pago]), romsa: _rpEdit.romsaPct, sergio: _rpEdit.sergioPct, iva: _rpEdit.conIva, folio: _rpEdit.folio }));
    ok(pre.venta === 68000 && JSON.stringify(pre.cobros) === JSON.stringify([['Anticipo', 40800, ''], ['Finiquito', 27200, '']]) && pre.folio === 'HOME-20261212-904' && pre.iva === false,
      'Se trae la venta ($68,000), IVA apagado de entrada, y arma anticipo 60% / finiquito 40% sin "lo recibió" ' + JSON.stringify(pre.cobros));
    ok(JSON.stringify(pre.gastos) === JSON.stringify([['consumible', 'Concreto premezclado', 17850, 17850, ''], ['consumible', 'Color y endurecedor', 4000, 4000, ''], ['mo', 'Cuadrilla', 9600, 9600, ''], ['indirecto', 'Gasolina', 1000, 1000, '']]),
      'Gastos prellenados del costeo por tipo (material → consumibles, MO → mano de obra, indirecto → indirectos); se omiten líneas en $0 ' + JSON.stringify(pre.gastos));
    ok(pre.romsa === 20 && pre.sergio === 60, 'De entrada: ROMSA 20% y Sergio 60 / Luis 40');
    ok(await a.evaluate(() => /Falta quién lo recibió/.test(document.querySelector('.rp-cobro').innerText) && /Captura en Cobros/.test(document.getElementById('rp-res').innerText)), 'Sin "lo recibió" no cuenta como cobrado y lo avisa');

    // Cobros: anticipo a la empresa por transferencia; finiquito a Luis en efectivo
    const cobro = i => a.locator('.rp-cobro[data-rp-cobro="' + i + '"]');
    await cobro(0).locator('button', { hasText: 'Empresa' }).click(); await a.waitForTimeout(150);
    await cobro(0).locator('button', { hasText: 'Transferencia' }).click(); await a.waitForTimeout(150);
    await cobro(1).locator('button', { hasText: 'Luis' }).click(); await a.waitForTimeout(150);
    await cobro(1).locator('button', { hasText: 'Efectivo' }).click(); await a.waitForTimeout(300);
    const cob = await a.evaluate(() => _rpEdit.cobros.map(c => [c.recibio, c.forma]));
    ok(JSON.stringify(cob) === JSON.stringify([['empresa', 'transferencia'], ['luis', 'efectivo']]) && await a.evaluate(() => document.querySelectorAll('.rp-cobro .rp-e-pagado').length === 2), 'Cobros: quién lo recibió y forma de pago se marcan con un toque ' + JSON.stringify(cob));
    ok(await a.evaluate(() => /\$68,000/.test(document.getElementById('rp-k-cobrado').textContent) && /completo/.test(document.getElementById('rp-k-cobrado-n').textContent)), 'Cobrado $68,000 completo');
    ok(await a.evaluate(() => !document.querySelector('.rp-iva input').checked && /Agregar IVA 8% \(solo si la obra se facturó\)/.test(document.querySelector('.rp-iva').innerText) && !/IVA 8%/.test(document.getElementById('rp-res').innerText) && /lo que paga el cliente/.test(document.getElementById('rp-raiz').innerText)),
      'IVA opcional: apagado de entrada (pago en efectivo), no se desglosa');
    await a.click('.rp-iva input'); await a.waitForTimeout(300);
    ok(await a.evaluate(() => _rpEdit.conIva === true && /IVA 8% \(para el SAT\)/.test(document.getElementById('rp-res').innerText) && /con IVA · \$62,962\.96 sin IVA/.test(document.getElementById('rp-raiz').innerText)), 'Al marcar "Agregar IVA" se aparta el IVA');
    ok(await a.evaluate(() => !!document.getElementById('rp-factura') && /¿Quién facturó\?/i.test(document.getElementById('rp-factura').innerText) && /Elige quién facturó/.test(document.getElementById('rp-factura').innerText)), 'Con IVA pregunta "¿Quién facturó?" (ROMSA / Luis / Sergio)');

    // Gastos: corregir montos reales y quién pagó; agregar uno
    await a.click('.rp-tabs button:has-text("Gastos")'); await a.waitForTimeout(300);
    ok(await a.evaluate(() => document.querySelectorAll('.rp-gt .rp-falta').length === 4 && Array.from(document.querySelectorAll('.rp-gt .c-pago')).every(td => !/Empresa/.test(td.innerText) && /Luis/.test(td.innerText) && /Sergio/.test(td.innerText)) && /Falta elegir quién pagó/.test(document.getElementById('rp-res').innerText) && document.querySelectorAll('#rp-res .rp-mov').length === 0 && /Materiales/i.test(document.querySelector('.rp-sec h3').innerText) && /"Lo pagó" = quién sacó el dinero/.test(document.getElementById('rp-raiz').innerText)),
      'Gastos: primera sección "Materiales"; "Lo pagó" solo Luis o Sergio; sin elegir quién pagó no muestra movimientos y lo avisa');
    const monto = i => a.locator('#rp-g-mon-' + i);
    ok(await a.evaluate(() => { const g = _rpEdit.gastos[0]; return g.cant === 8.5 && g.pu === 2100 && g.detalle === '' && document.getElementById('rp-g-cant-0').value === '8.5' && document.getElementById('rp-g-pu-0').value === '2,100' && document.getElementById('rp-g-mon-0').value === '17,850'; }),
      'Del costeo: cantidad 8.5 × precio unitario $2,100 = $17,850 en sus propias columnas');
    const fila = i => a.locator('tr', { has: monto(i) });
    await fila(0).locator('button', { hasText: 'Luis' }).click(); await a.waitForTimeout(200);
    await fila(2).locator('button', { hasText: 'Sergio' }).click(); await a.waitForTimeout(200);
    await monto(1).fill('4,200'); await a.waitForTimeout(150);
    await fila(1).locator('button', { hasText: 'Luis' }).click(); await a.waitForTimeout(200);
    await monto(3).fill('1200'); await a.waitForTimeout(150);
    await fila(3).locator('button', { hasText: 'Sergio' }).click(); await a.waitForTimeout(200);
    await a.click('button:has-text("+ Agregar material")'); await a.waitForTimeout(300);
    ok(await a.evaluate(() => document.activeElement && document.activeElement.getAttribute('oninput') === "rpGasto(4, 'concepto', this.value, true)"), 'Al agregar un material el cursor queda en su concepto');
    await a.keyboard.type('Sellador acrílico');
    await a.locator('input[oninput^="rpGasto(4, \'detalle\'"]').fill('Ferremateriales');
    await monto(4).fill('2300'); await a.waitForTimeout(150);
    await fila(4).locator('button', { hasText: 'Sergio' }).click(); await a.waitForTimeout(300);
    ok(await a.evaluate(() => document.querySelectorAll('.rp-gt .rp-falta').length === 0 && !document.getElementById('rp-aviso-pago')), 'Con todos los "lo pagó" elegidos ya no hay avisos');
    ok(await a.evaluate(() => /\$24,350/.test(document.getElementById('rp-cat-consumible').textContent) && /\$9,600/.test(document.getElementById('rp-cat-mo').textContent) && /\$1,200/.test(document.getElementById('rp-cat-indirecto').textContent)), 'Totales por sección al escribir: consumibles $24,350, mano de obra $9,600, indirectos $1,200');

    // Cálculo esperado (independiente del CRM)
    const cobrado = 68000, iva = r2(cobrado - cobrado / 1.08), ingreso = r2(cobrado - iva), gastos = 24350 + 9600 + 1200;
    const utilidad = r2(ingreso - gastos), romsa = r2(utilidad * 0.2), repartir = r2(utilidad - romsa), sergio = r2(repartir * 0.6), luis = r2(repartir - sergio);
    const leToca = { empresa: r2(romsa + iva), luis: luis, sergio: sergio };
    const recibio = { empresa: 40800, luis: 27200, sergio: 0 };
    const tiene = { empresa: 40800, luis: r2(27200 - 17850 - 4200), sergio: r2(0 - 9600 - 1200 - 2300) };
    const res = await a.evaluate(() => ({ txt: document.getElementById('rp-res').innerText.replace(/\s+/g, ' '), movs: Array.from(document.querySelectorAll('.rp-mov')).map(m => m.innerText.replace('le pasa a', '').replace(/\s+/g, ' ').trim()), c: _rpCalc(_rpEdit) }));
    ok(res.txt.includes('IVA 8% (para el SAT) - ' + dinero(iva).replace('.04', '.04')) && res.txt.includes('Utilidad ' + dinero(utilidad)) && Math.abs(res.c.romsa - romsa) < 0.01,
      'Reparto: aparta el IVA, utilidad ' + dinero(utilidad) + ' y ROMSA 20% ' + dinero(romsa));
    ok(Math.abs(res.c.sergio - sergio) < 0.01 && Math.abs(res.c.luis - luis) < 0.01 && res.txt.includes('60% de lo que queda después de ROMSA (' + dinero(sergio) + ')') && res.txt.includes('40% de lo que queda después de ROMSA (' + dinero(luis) + ')'),
      'Socios 60/40: Sergio ' + dinero(sergio) + ', Luis ' + dinero(luis));
    {
      const cta = await a.evaluate(() => Object.fromEntries(['sergio', 'luis', 'empresa'].map(k => [k, document.getElementById('rp-cta-' + k).innerText.replace(/\s+/g, ' ')])));
      ok(cta.sergio.includes('Cobró del cliente $0.00') && cta.sergio.includes('Pagó gastos de la obra - $13,100.00') && cta.sergio.includes('Tiene de la obra -$13,100.00') && cta.sergio.includes('Le toca ' + dinero(sergio)) && cta.sergio.includes('Recibe ' + dinero(sergio + 13100))
        && cta.luis.includes('Cobró del cliente $27,200.00') && cta.luis.includes('Pagó gastos de la obra - $22,050.00') && cta.luis.includes('Tiene de la obra $5,150.00') && cta.luis.includes('Le toca ' + dinero(luis)) && cta.luis.includes('Recibe ' + dinero(r2(luis - 5150)))
        && cta.empresa.includes('Tiene de la obra $40,800.00') && cta.empresa.includes('Le toca ' + dinero(r2(romsa + iva))) && cta.empresa.includes('Entrega ' + dinero(r2(40800 - romsa - iva))) && !/se le regresan|de su bolsa/.test(res.txt),
        'Cada quien: cobró − pagó gastos (dinero de la obra) = tiene; le toca su parte; entrega o recibe la diferencia ' + JSON.stringify(cta));
    }
    ok(Object.keys(leToca).every(k => Math.abs(res.c.leToca[k] - leToca[k]) < 0.01) && /Cuánto le toca a cada quien/i.test(res.txt) && res.txt.includes('Parte de Sergio: ' + dinero(leToca.sergio)) && res.txt.includes('Parte de Luis: ' + dinero(leToca.luis)) && res.txt.includes('Parte de ROMSA (la empresa): ' + dinero(romsa)) && res.txt.includes('IVA 8% para el SAT: ' + dinero(iva)) && /ROMSA \(se guarda\)/.test(res.txt) && !/Empresa \(cuenta\)/.test(res.txt),
      'Al final: "Parte de Sergio ' + dinero(leToca.sergio) + ' / Parte de Luis ' + dinero(leToca.luis) + ' / Parte de ROMSA (la empresa) ' + dinero(r2(romsa + iva)) + '", cuenta "ROMSA (se guarda)"');
    const saldos = Object.keys(tiene).map(k => r2(tiene[k] - leToca[k]));
    ok(Math.abs(saldos.reduce((s, x) => s + x, 0)) < 0.02, 'Las cuentas cuadran (lo que sobra = lo que falta)');
    const esperadoMovs = [];
    // Luis tiene de más; Sergio y la empresa quedan como estén
    const deu = Object.keys(tiene).filter(k => tiene[k] - leToca[k] > 0.004).map(k => ({ k, m: r2(tiene[k] - leToca[k]) }));
    const acr = Object.keys(tiene).filter(k => tiene[k] - leToca[k] < -0.004).map(k => ({ k, m: r2(leToca[k] - tiene[k]) }));
    ok(res.movs.length >= 1 && res.movs.length <= 2 && res.movs.every(m => /^(ROMSA \(se guarda\)|Luis|Sergio) → (ROMSA \(se guarda\)|Luis|Sergio) \$[\d,]+\.\d\d$/.test(m)),
      'Cómo quedan las cuentas: movimientos "quién → a quién $monto" ' + JSON.stringify(res.movs) + ' (sobra: ' + JSON.stringify(deu) + ', falta: ' + JSON.stringify(acr) + ')');
    const sumaMovs = res.movs.reduce((s, m) => s + parseFloat(m.replace(/.*\$/, '').replace(/,/g, '')), 0);
    ok(Math.abs(sumaMovs - acr.reduce((s, x) => s + x.m, 0)) < 0.02, 'Los movimientos cubren justo lo que le falta a quien no recibió suficiente');
    // Facturó Luis: el IVA lo guarda él (se le suma a lo que le toca, no a su parte)
    await a.click('.rp-tabs button:has-text("Cobros")'); await a.waitForTimeout(300);
    await a.click('#rp-factura button:has-text("Luis")'); await a.waitForTimeout(400);
    {
      const f = await a.evaluate(() => ({ c: _rpCalc(_rpEdit), txt: document.getElementById('rp-res').innerText.replace(/\s+/g, ' '), nota: document.getElementById('rp-factura').innerText.replace(/\s+/g, ' '), luis: document.getElementById('rp-cta-luis').innerText.replace(/\s+/g, ' '), movs: Array.from(document.querySelectorAll('.rp-mov')).map(m => m.innerText.replace('le pasa a', '').replace(/\s+/g, ' ').trim()) }));
      const sum = f.movs.reduce((s2, m) => s2 + parseFloat(m.replace(/.*\$/, '').replace(/,/g, '')), 0);
      const falta = ['empresa', 'luis', 'sergio'].reduce((s2, k) => s2 + Math.max(0, f.c.leToca[k] - f.c.tiene[k]), 0);
      ok(f.c.factura === 'luis' && Math.abs(f.c.leToca.luis - r2(luis + iva)) < 0.01 && Math.abs(f.c.leToca.empresa - romsa) < 0.01 && Math.abs(f.c.parte.luis - luis) < 0.01
        && f.txt.includes('Parte de Luis: ' + dinero(luis)) && /lo guarda Luis \(facturó\) para pagarlo al SAT/.test(f.txt) && f.luis.includes('su parte ' + dinero(luis) + ' + IVA para el SAT ' + dinero(iva))
        && /Luis guarda el IVA/.test(f.nota) && Math.abs(sum - falta) < 0.02,
        'Facturó Luis: el IVA (' + dinero(iva) + ') se le suma a lo que le toca a Luis, no a ROMSA; su parte de utilidad no cambia ' + JSON.stringify(f.movs));
    }
    await a.click('#rp-factura button:has-text("ROMSA")'); await a.waitForTimeout(400);
    ok(await a.evaluate(() => _rpEdit.factura === 'empresa'), 'Facturó ROMSA: el IVA lo guarda la empresa');
    await a.click('.rp-tabs button:has-text("Gastos")'); await a.waitForTimeout(300);

    // ROMSA va primero: su % sale de la utilidad y lo que queda se reparte entre Sergio y Luis
    ok(await a.evaluate(() => {
      const c = _rpCalc({ venta: 20000, romsaPct: 10, sergioPct: 60, cobros: [{ monto: 20000, recibio: 'luis' }], gastos: [] });
      const partes = Array.from(document.querySelectorAll('#rp-partes .rp-parte span')).map(x => x.textContent);
      const ctas = Array.from(document.querySelectorAll('.rp-cta')).map(x => x.id);
      const txt = document.getElementById('rp-res').innerText.replace(/\s+/g, ' ');
      return c.utilidad === 20000 && c.romsa === 2000 && c.repartir === 18000 && c.sergio === 10800 && c.luis === 7200
        && partes[0] === 'Parte de ROMSA (la empresa):' && ctas[0] === 'rp-cta-empresa' && /1\. Primero ROMSA/i.test(txt) && /Queda para Sergio y Luis/.test(txt) && /2\. Después Sergio y Luis/i.test(txt);
    }), 'ROMSA primero: utilidad $20,000 → ROMSA 10% $2,000 → quedan $18,000 → Sergio 60% $10,800, Luis 40% $7,200; ROMSA aparece primero');
    // % ROMSA y reparto entre socios
    await a.click('#rp-res .rp-pcts button:has-text("15%")'); await a.waitForTimeout(300);
    ok(await a.evaluate(() => _rpEdit.romsaPct === 15 && /Parte de ROMSA \(la empresa\): \$[\d,.]+ 15% de la utilidad/.test(document.getElementById('rp-res').innerText.replace(/\s+/g, ' '))), 'Atajo 15% cambia lo de ROMSA');
    await a.fill('#rp-romsa-pct', '17.5'); await a.press('#rp-romsa-pct', 'Tab'); await a.waitForTimeout(300);
    ok(await a.evaluate(() => _rpEdit.romsaPct === 17.5), '% de ROMSA libre (17.5%)');
    await a.fill('#rp-pct-l', '50'); await a.press('#rp-pct-l', 'Tab'); await a.waitForTimeout(300);
    ok(await a.evaluate(() => _rpEdit.sergioPct === 50 && document.getElementById('rp-pct-s').value === '50'), 'Cambiar el % de Luis ajusta el de Sergio (50/50)');
    await a.fill('#rp-pct-s', '60'); await a.press('#rp-pct-s', 'Tab'); await a.click('#rp-res .rp-pcts button:has-text("20%")'); await a.waitForTimeout(300);

    // IVA: sin factura no se aparta
    await a.click('.rp-tabs button:has-text("Cobros")'); await a.waitForTimeout(300);
    await a.click('.rp-iva input'); await a.waitForTimeout(300);
    ok(await a.evaluate(() => !/IVA 8%/.test(document.getElementById('rp-res').innerText) && Math.abs(_rpCalc(_rpEdit).utilidad - (68000 - 35150)) < 0.01), 'Sin factura: no se aparta IVA y la utilidad es cobrado - gastos');
    await a.click('.rp-iva input'); await a.waitForTimeout(300);

    // Guardado automático
    await a.waitForTimeout(1500);
    const guardado = await a.evaluate(async () => { const d = await db.collection('home_repartos').doc(_rpEdit.id).get(); const x = d.data(); return { n: x.gastos.length, sellador: (x.gastos.find(g => g.concepto === 'Sellador acrílico') || {}).monto, recibio: x.cobros.map(c => c.recibio), romsa: x.romsaPct, sergio: x.sergioPct, iva: x.conIva, txt: document.getElementById('rp-guardado').textContent }; });
    ok(guardado.n === 5 && guardado.sellador === 2300 && JSON.stringify(guardado.recibio) === '["empresa","luis"]' && guardado.romsa === 20 && guardado.sergio === 60 && guardado.iva === true && guardado.txt === 'Guardado', 'Se guarda solo en Firestore mientras se edita ' + JSON.stringify(guardado));
    await a.screenshot({ path: path.join(OUT, 'reparto_detalle_cobros.png'), fullPage: true });
    await a.click('.rp-tabs button:has-text("Gastos")'); await a.waitForTimeout(300);
    await a.screenshot({ path: path.join(OUT, 'reparto_detalle_gastos.png'), fullPage: true });

    // PDF
    const [dl] = await Promise.all([a.waitForEvent('download', { timeout: 15000 }).catch(() => null), a.click('#rp-res button:has-text("Descargar PDF")')]);
    let pdfOk = false;
    if (dl) { const f = path.join(OUT, 'reparto.pdf'); await dl.saveAs(f); const buf = fs.readFileSync(f); pdfOk = buf.slice(0, 5).toString() === '%PDF-' && buf.length > 3000 && /HOME-20261212-904/.test(dl.suggestedFilename()); }
    ok(pdfOk, 'Descargar PDF genera el archivo ' + (dl ? dl.suggestedFilename() : '(sin descarga)'));

    // Cerrar: queda de solo lectura; la lista muestra totales
    await a.click('#rp-res button:has-text("Cerrar reparto")'); await a.waitForTimeout(1200);
    ok(await a.evaluate(() => _rpEdit.estado === 'cerrado' && document.querySelectorAll('#rp-raiz input:not([disabled])').length === 0 && !document.querySelector('.rp-add') && /Marcar como pagado/.test(document.getElementById('rp-res').innerText)), 'Cerrar reparto: todo queda de solo lectura y ofrece "Marcar como pagado"');
    await a.evaluate(() => document.getElementById('rp-raiz').scrollIntoView()); await a.waitForTimeout(200); await a.screenshot({ path: path.join(OUT, 'reparto_cerrado.png') });
    await a.locator('.rp-cuentas').screenshot({ path: path.join(OUT, 'reparto_cuentas.png') });
    await a.locator('#rp-partes').screenshot({ path: path.join(OUT, 'reparto_partes.png') });
    ok(await a.evaluate(() => { const b = document.getElementById('rp-cerrado'); return !!b && /Este reparto está cerrado, por eso no se puede editar/.test(b.innerText) && /Reabrir para editar/.test(b.innerText); }), 'Cerrado: aviso arriba "está cerrado, por eso no se puede editar" con botón Reabrir');
    await a.click('#rp-cerrado button'); await a.waitForTimeout(800);
    ok(await a.evaluate(() => _rpEdit.estado === 'abierto' && !document.getElementById('rp-cerrado') && !document.getElementById('rp-romsa-pct').disabled), 'Reabrir desde el aviso: se puede volver a cambiar el %');
    await a.click('#rp-res button:has-text("Cerrar reparto")'); await a.waitForTimeout(1200);
    await a.click('#rp-raiz .mod-header-back'); await a.waitForTimeout(600);
    const lista = await a.evaluate(() => ({ fila: (document.querySelector('.rp-tabla tbody tr') || {}).innerText, kpis: Array.from(document.querySelectorAll('.rp-kpi .v')).map(v => v.textContent), badge: document.getElementById('mod-badge-repartohome').style.display }));
    ok(/PRUEBA Piso estampado/.test(lista.fila) && /Cerrado/.test(lista.fila) && /HOME-20261212-904 · 85 m² · terminada/.test(lista.fila), 'La lista muestra la obra cerrada con folio, m² y fecha ' + JSON.stringify(lista.fila));
    const util0 = Math.round(utilidad).toLocaleString('es-MX');
    ok(lista.kpis[0] === '$' + util0 && lista.kpis[2] === '$' + Math.round(sergio).toLocaleString('es-MX') && lista.kpis[3] === '$' + Math.round(luis).toLocaleString('es-MX'), 'KPIs del mes: utilidad, ROMSA, Sergio y Luis ' + JSON.stringify(lista.kpis));
    ok(lista.badge === 'none', 'Sin repartos abiertos no hay aviso en la tarjeta del menú');
    await a.screenshot({ path: path.join(OUT, 'reparto_lista.png') });
    await a.evaluate(() => rpMoverMes(-1)); await a.waitForTimeout(300);
    ok(await a.evaluate(() => /Sin repartos en/.test(document.getElementById('rp-raiz').innerText)), 'Mes anterior: sin repartos');
    await a.evaluate(() => rpMoverMes(1)); await a.waitForTimeout(300);
    // Ya no se puede crear otro reparto con la misma cotización
    await a.click('#rp-nuevo'); await a.waitForTimeout(400);
    ok(await a.evaluate(() => { const o = document.querySelector('.rp-opc'); return !!o && o.disabled && /ya tiene reparto/.test(o.innerText); }), 'La cotización con reparto aparece desactivada ("ya tiene reparto")');
    // Manual
    await a.click('.rp-manual'); await a.waitForTimeout(1200);
    ok(await a.evaluate(() => !!_rpEdit && !_rpEdit.cotizacionId && _rpEdit.gastos.length === 0 && _rpEdit.cobros.length === 2 && !!document.getElementById('rp-titulo')), 'Sin cotización: reparto en blanco con nombre de obra editable');
    await a.fill('#rp-titulo', 'PRUEBA Obra manual'); await a.fill('#rp-venta', '10000'); await a.waitForTimeout(1200);
    // Supervisión de obra: para Luis (se le suma) y para Gael (gasto que pagó Sergio)
    await a.locator('input[oninput^="rpCobro(0, \'monto\'"]').fill('6000');
    await a.locator('.rp-cobro[data-rp-cobro="0"] button', { hasText: 'Empresa' }).click(); await a.waitForTimeout(150);
    await a.locator('input[oninput^="rpCobro(1, \'monto\'"]').fill('4000');
    await a.locator('.rp-cobro[data-rp-cobro="1"] button', { hasText: 'Sergio' }).click(); await a.waitForTimeout(200);
    await a.click('.rp-tabs button:has-text("Gastos")'); await a.waitForTimeout(300);
    await a.click('button:has-text("+ Agregar supervisión")'); await a.waitForTimeout(300);
    ok(await a.evaluate(() => document.activeElement && document.activeElement.id === 'rp-g-pu-0' && _rpEdit.gastos[0].concepto === 'Supervisión de obra'), 'Agregar supervisión: concepto "Supervisión de obra" y el cursor en el precio unitario');
    await a.keyboard.type('1000'); await a.waitForTimeout(300);
    ok(await a.evaluate(() => /Elige para quién es/.test(document.getElementById('rp-raiz').innerText) && /de supervisión sin "para quién"/.test(document.getElementById('rp-res').innerText)), 'Supervisión sin "para quién": lo avisa en la fila y en el reparto');
    const supFila = i => a.locator('tr', { has: a.locator('#rp-g-mon-' + i) });
    await supFila(0).locator('.c-pago > .rp-seg button', { hasText: 'Luis' }).click(); await a.waitForTimeout(250);
    await a.click('button:has-text("+ Agregar supervisión")'); await a.waitForTimeout(300);
    await a.keyboard.type('500'); await a.waitForTimeout(200);
    await supFila(1).locator('.c-pago > .rp-seg button', { hasText: 'Gael' }).click(); await a.waitForTimeout(250);
    ok(await a.evaluate(() => !!document.querySelector('.rp-sub-pago')), 'Para Gael aparece "Se lo pagó"');
    ok(await a.evaluate(() => !/Empresa/.test(document.querySelector('.rp-sub-pago').innerText) && /Elige quién lo pagó/.test(document.querySelector('.rp-sub-pago').innerText)), '"Se lo pagó" de Gael: solo Luis o Sergio, y avisa si falta');
    await supFila(1).locator('.rp-sub-pago button', { hasText: 'Sergio' }).click(); await a.waitForTimeout(400);
    {
      const cob = 10000, iva = 0, util = r2(cob - iva - 1500), rom = r2(util * 0.2), rep = r2(util - rom), se = r2(rep * 0.6), lu = r2(rep - se);
      const toca = { empresa: r2(rom + iva), luis: r2(lu + 1000), sergio: se }, rec = { empresa: 6000, luis: 0, sergio: 4000 };
      const x = await a.evaluate(() => ({ c: _rpCalc(_rpEdit), txt: document.getElementById('rp-res').innerText.replace(/\s+/g, ' '), movs: Array.from(document.querySelectorAll('.rp-mov')).map(m => m.innerText.replace('le pasa a', '').replace(/\s+/g, ' ').trim()), g: _rpEdit.gastos.map(g => [g.cat, g.para, g.pago, g.monto]) }));
      ok(JSON.stringify(x.g) === JSON.stringify([['supervision', 'luis', '', 1000], ['supervision', 'gael', 'sergio', 500]]), 'Se guardan para quién y quién le pagó a Gael ' + JSON.stringify(x.g));
      ok(Math.abs(x.c.utilidad - util) < 0.01 && x.txt.includes('Supervisión de obra - $1,500') && x.txt.includes('Utilidad ' + dinero(util).replace(/\.00$/, '')), 'La supervisión ($1,500) se resta de la utilidad');
      ok(x.txt.includes('Parte de Luis: ' + dinero(lu + 1000)) && x.txt.includes('+ supervisión $1,000.00') && x.txt.includes('Gael (supervisión): $500.00') && x.txt.includes('Parte de Sergio: ' + dinero(se)) && /Pagó gastos de la obra - \$500\.00/.test(x.txt) && !/se le regresan/.test(x.txt),
        'Luis: su parte + supervisión ' + dinero(lu + 1000) + '; Gael $500 como gasto que pagó Sergio con dinero de la obra');
      ok(Object.keys(toca).every(k => Math.abs(x.c.leToca[k] - toca[k]) < 0.01) && Object.keys(rec).every(k => Math.abs(x.c.recibio[k] - rec[k]) < 0.01), 'Le toca a cada quien con supervisión ' + JSON.stringify(x.c.leToca));
      const esperados = ['ROMSA (se guarda) → Luis ' + dinero(toca.luis), 'ROMSA (se guarda) → Sergio ' + dinero(r2(toca.sergio - (4000 - 500)))];
      ok(JSON.stringify(x.movs) === JSON.stringify(esperados), 'Movimientos con supervisión ' + JSON.stringify(x.movs));
    }
    await a.screenshot({ path: path.join(OUT, 'reparto_supervision.png'), fullPage: true });
    // Conceptos del catálogo de Costeo (y de los costeos) para elegir
    await a.evaluate(() => {
      _costeoMateriales = [{ id: 'm1', nombre: 'Sellador PRUEBA catálogo', presentacion: 'Cubeta 19 L', precio: 850 }];
      _costeoMO = [{ id: 'mo1', nombre: 'Oficial PRUEBA', costoPorUnidad: 95, unidad: 'm²' }];
      _costeoIndirectos = { supervisorDia: 1500, fleteDefault: 1800, gasolinaSug: 2000, comidasSug: 750, casetasSug: 1200 };
      _costeoCosteos = [{ id: 'cx', sistemas: [{ partidas: [{ tipo: 'material', descripcion: 'Concreto premezclado', costoUnit: 2100 }, { tipo: 'mo', descripcion: 'Cuadrilla', costoUnit: 3200 }] }] }];
    });
    await a.click('button:has-text("+ Agregar material")'); await a.waitForTimeout(300);
    const dlc = await a.evaluate(() => ({ c: Array.from(document.querySelectorAll('#rp-dl-consumible option')).map(o => o.value), mo: Array.from(document.querySelectorAll('#rp-dl-mo option')).map(o => o.value), ind: Array.from(document.querySelectorAll('#rp-dl-indirecto option')).map(o => o.value), sup: Array.from(document.querySelectorAll('#rp-dl-supervision option')).map(o => o.value), lista: document.activeElement.getAttribute('list'), ph: document.activeElement.placeholder }));
    ok(JSON.stringify(dlc.c) === JSON.stringify(['Sellador PRUEBA catálogo', 'Concreto premezclado']) && JSON.stringify(dlc.mo) === JSON.stringify(['Oficial PRUEBA', 'Cuadrilla']) && JSON.stringify(dlc.ind) === JSON.stringify(['Flete', 'Gasolina', 'Comidas', 'Casetas']) && JSON.stringify(dlc.sup) === JSON.stringify(['Supervisor de obra']) && dlc.lista === 'rp-dl-consumible' && dlc.ph === 'Escribe o elige del catálogo',
      'Conceptos para elegir: catálogo de Costeo + conceptos de los costeos ' + JSON.stringify(dlc));
    {
      const idx = await a.evaluate(() => _rpEdit.gastos.length - 1);
      const con = a.locator('input[oninput^="rpGasto(' + idx + ', \'concepto\'"]');
      await con.fill('Sellador PRUEBA catálogo'); await con.dispatchEvent('change'); await a.waitForTimeout(400);
      ok(await a.evaluate(i => _rpEdit.gastos[i].concepto === 'Sellador PRUEBA catálogo' && _rpEdit.gastos[i].monto === 850 && _rpEdit.gastos[i].pu === 850 && _rpEdit.gastos[i].detalle === '', idx), 'Al elegir un concepto del catálogo se llena el precio unitario y el monto ($850)');
      await a.locator('#rp-g-cant-' + idx).fill('3'); await a.waitForTimeout(300);
      ok(await a.evaluate(i => _rpEdit.gastos[i].monto === 2550 && document.getElementById('rp-g-mon-' + i).value === '2,550' && /\$2,550/.test(document.getElementById('rp-cat-consumible').textContent) && document.activeElement.id === 'rp-g-cant-' + i, idx),
        'Cambiar la cantidad multiplica solo: 3 × $850 = $2,550 (y el cursor sigue en la cantidad)');
      await a.locator('#rp-g-pu-' + idx).fill('900'); await a.waitForTimeout(300);
      ok(await a.evaluate(i => _rpEdit.gastos[i].monto === 2700 && document.getElementById('rp-g-mon-' + i).value === '2,700', idx), 'Cambiar el precio unitario: 3 × $900 = $2,700');
      await a.locator('#rp-g-mon-' + idx).fill('3000'); await a.waitForTimeout(300);
      ok(await a.evaluate(i => _rpEdit.gastos[i].pu === 1000 && document.getElementById('rp-g-pu-' + i).value === '1,000', idx), 'Si se escribe el monto directo, se ajusta el precio unitario ($3,000 / 3 = $1,000)');
      ok(await a.evaluate(() => { const r = _rpNormGastos({ gastos: [{ detalle: '125 × $135', monto: 16875 }, { detalle: '2 × $1,000', monto: 2000 }, { detalle: 'Ferremateriales', monto: 324 }, { detalle: '125 × $135', monto: 16775 }] }); const g = r.gastos; return g[0].cant === 125 && g[0].pu === 135 && g[0].detalle === '' && g[0].monto === 16875 && g[3].cant === 125 && g[3].monto === 16775 && g[3].pu === 134.2 && g[1].cant === 2 && g[1].pu === 1000 && g[2].cant === 1 && g[2].pu === 324 && g[2].detalle === 'Ferremateriales'; }),
        'Repartos de antes: "125 × $135" del detalle pasa a cantidad y precio unitario; si el monto se había cambiado ($16,775) se respeta y el precio queda $134.20');
      await a.click('button:has-text("+ Agregar mano de obra")'); await a.waitForTimeout(300);
      const con2 = a.locator('input[oninput^="rpGasto(' + (idx + 1) + ', \'concepto\'"]');
      await con2.fill('Oficial PRUEBA'); await con2.dispatchEvent('change'); await a.waitForTimeout(400);
      ok(await a.evaluate(i => _rpEdit.gastos[i].monto === 95 && _rpEdit.gastos[i].detalle === 'por m²', idx + 1), 'Mano de obra del catálogo: monto y unidad');
      await a.screenshot({ path: path.join(OUT, 'reparto_catalogo.png'), fullPage: true });
    }
    await a.waitForTimeout(1200);
    await a.click('#rp-raiz .mod-header-back'); await a.waitForTimeout(600);
    const supMes = await a.evaluate(() => (document.getElementById('rp-sup-mes') || {}).innerText || '');
    ok(/Supervisión de obra del mes/i.test(supMes) && /Luis \$1,000/.test(supMes) && /Gael \$500/.test(supMes) && !/Sergio/.test(supMes) && /\+ \$1,000 supervisión/.test(await a.evaluate(() => document.querySelector('.rp-c-luis .n').textContent)),
      'Lista del mes: total de supervisión por persona (Luis $1,000, Gael $500) ' + JSON.stringify(supMes.replace(/\s+/g, ' ')));
    await a.click('.rp-tabla tbody tr:has-text("PRUEBA Obra manual")'); await a.waitForTimeout(500);
    ok(await a.evaluate(() => {
      const g = _rpGastosDeCosteo({ sistemas: [{ partidas: [{ tipo: 'indirecto', descripcion: 'Supervisor de obra', cantidad: 3, costoUnit: 800 }, { tipo: 'indirecto', descripcion: 'Viáticos', cantidad: 1, costoUnit: 300 }] }] });
      return g.length === 2 && g[0].cat === 'supervision' && g[0].para === '' && g[0].monto === 2400 && g[1].cat === 'indirecto';
    }), 'Del costeo, "Supervisor de obra" entra a Supervisión de obra (sin "para quién" todavía)');
    await a.click('#rp-res button:has-text("Eliminar reparto")'); await a.waitForTimeout(1000);
    ok(await a.evaluate(async () => !_rpEdit && (await db.collection('home_repartos').get()).size === 1), 'Eliminar reparto lo borra (queda solo el de la cotización)');
    ok(a.errs.length === 0, 'Sin errores de JavaScript (dueño) ' + a.errs.join(' | '));

    // Celular
    const ctxM = await contexto(b, 390);
    const m = await pagina(ctxM);
    await m.goto(BASE + '/index.html'); await m.waitForTimeout(700); await entrar(m, DUENO);
    await m.evaluate(() => selectModule('repartohome')); await m.waitForTimeout(900);
    ok(await sinScroll(m) && await m.evaluate(() => Array.from(document.querySelectorAll('.rp-tabla tbody tr td.rp-m')).map(td => getComputedStyle(td, '::before').content).join(',') === '"Utilidad","Sergio","Luis"'), 'Celular 390 px: lista sin desplazamiento lateral, cada obra con utilidad / Sergio / Luis');
    await m.screenshot({ path: path.join(OUT, 'reparto_lista_cel.png') });
    await m.click('.rp-tabla tbody tr'); await m.waitForTimeout(600);
    ok(await sinScroll(m), 'Celular 390 px: detalle (cobros) sin desplazamiento lateral');
    await m.screenshot({ path: path.join(OUT, 'reparto_cobros_cel.png'), fullPage: true });
    await m.click('.rp-tabs button:has-text("Gastos")'); await m.waitForTimeout(400);
    ok(await sinScroll(m), 'Celular 390 px: gastos sin desplazamiento lateral');
    await m.screenshot({ path: path.join(OUT, 'reparto_gastos_cel.png'), fullPage: true });
    await m.locator('.rp-sec').first().screenshot({ path: path.join(OUT, 'reparto_gastos_cel_tabla.png') });
    ok(m.errs.length === 0, 'Sin errores de JavaScript (celular) ' + m.errs.join(' | '));
    await ctxM.close();

    // Acceso: un técnico y un admin por rol NO lo ven ni pueden leer los datos
    for (const [email, rol] of [[TECNICO, 'tecnico'], [ADMIN_ROL, 'admin']]) {
      const c2 = await contexto(b, 1280); const p2 = await pagina(c2);
      await p2.goto(BASE + '/index.html'); await p2.waitForTimeout(700);
      await p2.evaluate(async email => { await firebase.auth().createUserWithEmailAndPassword(email, 'secreta123').catch(() => {}); }, email);
      const uid = await p2.evaluate(() => firebase.auth().currentUser && firebase.auth().currentUser.uid);
      if (uid) await a.evaluate(async ([uid, rol, email]) => { await db.collection('usuarios').doc(uid).set({ nombre: 'PRUEBA ' + rol, email, rol, activo: true }); }, [uid, rol, email]);
      await p2.evaluate(() => firebase.auth().signOut()); await p2.waitForTimeout(500);
      await entrar(p2, email);
      const r = await p2.evaluate(async () => { let lee = true, escribe = true; try { await db.collection('home_repartos').get(); } catch(e){ lee = false; } try { await db.collection('home_repartos').doc('x').set({ a: 1 }); } catch(e){ escribe = false; } return { lee, escribe, card: getComputedStyle(document.getElementById('mod-card-repartohome')).display, acceso: window._repartoAcceso }; });
      ok(r.card === 'none' && r.acceso === false && !r.lee && !r.escribe, (rol === 'admin' ? 'Admin por rol' : 'Técnico') + ': no ve la tarjeta y las reglas le niegan leer y escribir ' + JSON.stringify(r));
      await p2.evaluate(() => selectModule('repartohome')); await p2.waitForTimeout(400);
      ok(await p2.evaluate(() => !document.getElementById('screen-repartohome').classList.contains('active')), (rol === 'admin' ? 'Admin por rol' : 'Técnico') + ': entrar directo al módulo lo regresa al menú');
      await c2.close();
    }

    // El dueño da acceso a otro correo → ese correo ya lo ve
    await a.evaluate(() => { selectModule('repartohome'); }); await a.waitForTimeout(400);
    await a.click('#rp-raiz button:has-text("Acceso")'); await a.waitForTimeout(800);
    await a.fill('#rp-acceso-correo', OTRO.toUpperCase()); await a.click('button:has-text("Dar acceso")'); await a.waitForTimeout(1200);
    ok(await a.evaluate(email => document.querySelector('.rp-modal').innerText.includes(email), OTRO), 'Acceso: el dueño agrega un correo (se guarda en minúsculas)');
    await a.screenshot({ path: path.join(OUT, 'reparto_acceso.png') });
    await a.click('.rp-modal button:has-text("Listo")');
    const c3 = await contexto(b, 1280); const p3 = await pagina(c3);
    await p3.goto(BASE + '/index.html'); await p3.waitForTimeout(700);
    // El socio ya tiene usuario en el CRM (perfil de técnico): sin perfil no entra a nada
    await p3.evaluate(async email => { await firebase.auth().createUserWithEmailAndPassword(email, 'secreta123').catch(() => {}); }, OTRO);
    const uid3 = await p3.evaluate(() => firebase.auth().currentUser && firebase.auth().currentUser.uid);
    if (uid3) await a.evaluate(async ([uid, email]) => { await db.collection('usuarios').doc(uid).set({ nombre: 'PRUEBA Socio', email, rol: 'tecnico', activo: true }); }, [uid3, OTRO]);
    await p3.evaluate(() => firebase.auth().signOut()); await p3.waitForTimeout(500);
    await entrar(p3, OTRO);
    const r3 = await p3.evaluate(async () => { let n = -1; try { n = (await db.collection('home_repartos').get()).size; } catch(e){} let lista = true; try { await db.collection('home_reparto_acceso').get(); } catch(e){ lista = false; } return { n, lista, card: getComputedStyle(document.getElementById('mod-card-repartohome')).display}; });
    await p3.evaluate(() => selectModule('repartohome')); await p3.waitForTimeout(700);
    const sinBotonAcceso = await p3.evaluate(() => !Array.from(document.querySelectorAll('#rp-raiz button')).some(x => x.textContent.trim() === 'Acceso') && document.querySelectorAll('.rp-tabla tbody tr').length === 1);
    ok(r3.card !== 'none' && r3.n === 1 && !r3.lista && sinBotonAcceso, 'Socio con acceso: ve el módulo y los repartos, pero no la lista de acceso ' + JSON.stringify(r3));
    ok(p3.errs.length === 0, 'Sin errores de JavaScript (socio) ' + p3.errs.join(' | '));
    await c3.close();
    // Quitar acceso
    await a.click('#rp-raiz button:has-text("Acceso")'); await a.waitForTimeout(800);
    await a.click('.rp-acceso-fila button:has-text("Quitar")'); await a.waitForTimeout(1000);
    const c4 = await contexto(b, 1280); const p4 = await pagina(c4);
    await p4.goto(BASE + '/index.html'); await p4.waitForTimeout(700); await entrar(p4, OTRO);
    ok(await p4.evaluate(async () => { try { await db.collection('home_repartos').get(); return false; } catch(e){ return getComputedStyle(document.getElementById('mod-card-repartohome')).display === 'none'; } }), 'Al quitarle el acceso ya no lo ve ni puede leerlo');
    await c4.close();

    // Cerrar sesión
    await a.evaluate(() => firebase.auth().signOut()); await a.waitForTimeout(1200);
    ok(await a.evaluate(() => window._repartoAcceso === false && getComputedStyle(document.getElementById('mod-card-repartohome')).display === 'none' && !_rpEdit && _rpLista.length === 0), 'Al cerrar sesión se oculta la tarjeta y se limpian los datos');
  } catch (e) { ok(false, 'Error: ' + (e && e.stack || e)); }
  finally { await b.close(); srv.kill(); }
  console.log(R.join('\n'));
  const f = R.filter(x => x.startsWith('FAIL')).length;
  console.log((R.length - f) + '/' + R.length + ' PASS');
  process.exit(f ? 1 : 0);
})();
