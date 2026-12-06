// Sistemas HOME predeterminados "Renovación de piso estampado - Brillo / Color":
// receta de 5 elementos por tramo de m². Emuladores; nunca producción.
// Uso: firebase emulators:exec --project romsa-industrial "node prueba_receta_estampado.js <index.html>"
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const path = require('path');
const { contexto, pagina } = require('./_arnes');
const HTML = process.argv[2] || '/home/user/romsa-seg/index.html';
const R = []; const ok = (c, l) => { R.push((c ? 'PASS' : 'FAIL') + ' - ' + l); if (!c) console.error('FAIL:', l); };
const BRILLO = 'Renovación de piso estampado - Brillo', COLOR = 'Renovación de piso estampado - Color';

(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await contexto(b);
  const p = await pagina(ctx, HTML, 'lzuniga@romsaindustrial.com');
  await p.evaluate(async () => { selectModule('costeo'); await new Promise(r => setTimeout(r, 800)); if (!_costeoMateriales.length) await seedCosteoMateriales(); if (!_costeoMO.length) await seedCosteoMO(); });
  await p.waitForFunction(() => _costeoMateriales.length && _costeoMO.length && _cotCatalogoCargado, null, { timeout: 20000 }).catch(() => {});
  // Catálogo como el del usuario: MO y Easy en catálogo; el diluyente no (en su captura sale CUSTOM)
  await p.evaluate(async () => {
    await costeoMoRef.doc('mo_pol2').set({ id: 'mo_pol2', nombre: 'POLIURETANO 2 MANOS - PISO ESTAMPADO', costoPorUnidad: 160, unidad: 'm²', utilSug: 100 });
    await costeoMaterialesRef.doc('mat_easy_clear').set({ id: 'mat_easy_clear', nombre: 'EASY CLEAR GALON', precio: 1204, presentacion: 'galón', notas: '', rendimientos: [] });
    await costeoMaterialesRef.doc('mat_easy_color').set({ id: 'mat_easy_color', nombre: 'Easy Color Galón', precio: 1204, presentacion: 'galón', notas: '', rendimientos: [] });
  });
  await p.waitForFunction(() => _costeoMateriales.some(m => m.id === 'mat_easy_color') && _costeoMO.some(m => m.id === 'mo_pol2'), null, { timeout: 10000 }).catch(() => {});

  const nuevo = mod => p.evaluate(async mod => {
    selectModule('costeo'); nuevoCosteo(); await new Promise(r => setTimeout(r, 300)); cambiarModalidadCosteo(mod);
    const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input')); };
    set('ce-proyecto', 'Renovación Lara'); set('ce-cliente', 'Familia Lara'); set('ce-atencion', 'Sr. Lara'); set('ce-prefijo', 'LAR');
    agregarSistema(); _renderSistemas();
  }, mod);
  const lineas = () => p.evaluate(() => _ceCosteo.sistemas[0].partidas.map(x => ({ t: x.tipo, d: x.descripcion, q: x.cantidad, c: x.costoUnit, pu: x.precioUnit, u: x.utilPct, rol: x.autoReceta && x.autoReceta.rol, cat: x.matId || x.moId, custom: !!x.custom })));
  const tot = () => p.evaluate(() => { const t = _calcSistema(_ceCosteo.sistemas[0]); return { costo: Math.round(t.costo * 100) / 100, precio: Math.round(t.precio * 100) / 100, util: Math.round(t.utilidad * 100) / 100 }; });
  const rol = (ls, r) => ls.find(x => x.rol === r);

  // ═══ Selector ═══
  await nuevo('home');
  let ops = await p.evaluate(() => [...document.querySelectorAll('#ce-sistemas-wrap select option')].map(o => o.value));
  ok(ops[0] === BRILLO && ops[1] === COLOR && ops[2] === 'Sistema Grind and Seal - Brillo' && ops[3] === 'Renovación de brillo - Poliuretano clear', 'HOME: los 4 sistemas predeterminados salen primero en el selector');
  await p.evaluate(() => { _ceMarcarLimpio(); _ceCosteo = null; });
  await nuevo('industrial');
  ops = await p.evaluate(() => [...document.querySelectorAll('#ce-sistemas-wrap select option')].map(o => o.value));
  ok(!ops.includes(BRILLO), 'Industrial: no aparecen');
  await p.evaluate(() => { _ceCosteo.sistemas[0].cantidad = 68; onSistemaNombreSelect(0, '__custom__'); updSistema(0, 'nombre', 'Renovación de piso estampado - Brillo'); });
  ok((await lineas()).length === 0, 'Industrial: escribir el nombre a mano no carga la receta');
  await p.evaluate(() => { _ceMarcarLimpio(); _ceCosteo = null; });

  // ═══ Las capturas: 68 m² Brillo ═══
  await nuevo('home');
  await p.evaluate(() => { updSistema(0, 'cantidad', 68); onSistemaNombreSelect(0, 'Renovación de piso estampado - Brillo'); });
  let ls = await lineas(), t = await tot();
  ok(ls.length === 5 && ls.map(x => x.rol).join() === 'mo,easy,diluyente,consumibles,supervisor', 'Brillo 68 m²: se cargan solos los 5 elementos, en orden');
  const mo = rol(ls, 'mo'), easy = rol(ls, 'easy'), dil = rol(ls, 'diluyente'), con = rol(ls, 'consumibles'), sup = rol(ls, 'supervisor');
  ok(mo.t === 'mo' && mo.d === 'POLIURETANO 2 MANOS - PISO ESTAMPADO' && mo.q === 68 && mo.c === 135 && mo.u === 100 && mo.pu === 270 && mo.cat === 'mo_pol2', 'MO: 68 × $135, 100% → $270 aunque el catálogo diga $160 (ligada al catálogo por nombre)');
  ok(easy.t === 'material' && easy.d === 'EASY CLEAR GALON' && easy.q === 3 && easy.c === 1204 && easy.u === 70 && easy.pu === 2046.8 && easy.cat === 'mat_easy_clear', 'Easy Clear: 3 galones × $1,204, 70% (41–80 m²) → $2,046.80');
  ok(dil.d === 'DILUYENTE ESTANDAR GALON' && dil.q === 1 && dil.c === 324 && dil.u === 70 && dil.pu === 550.8 && dil.custom, 'Diluyente: 1 galón × $324, 70% → $550.80 (no está en el catálogo: CUSTOM, se puede guardar)');
  ok(con.t === 'indirecto' && con.q === 1 && con.c === 800 && con.pu === 800 && sup.d === 'Supervisor de obra' && sup.q === 2 && sup.c === 1000 && sup.pu === 1000, 'Consumibles $800 y supervisor 2 × $1,000, al costo');
  ok(t.costo === 15916 && t.precio === 27851.2 && t.util === 11935.2, 'Totales con la tabla nueva: costo $15,916 · precio $27,851.20 · utilidad $11,935.20 (' + JSON.stringify(t) + ')');
  await p.locator('#ce-sistemas-wrap .cos-sistema').first().screenshot({ path: path.join(__dirname, 'capturas/receta-brillo-68m2.png') }).catch(e => console.log('captura', e.message));
  const ui = await p.evaluate(() => ({ html: document.getElementById('ce-sistemas-wrap').textContent, precio: document.querySelector('input[data-sidx="0"][data-pidx="1"][data-campo="precioUnit"]').value }));
  ok(/409\.58/.test(ui.html) && (ui.html.match(/RECETA/g) || []).length === 5, 'Precio por m² $409.58; las 5 líneas marcadas "RECETA"');
  ok(ui.precio === '2046.8', 'El precio unitario se ve "2046.8" (sin decimales de más)');
  // Volver a elegir: sin duplicados
  await p.evaluate(() => onSistemaNombreSelect(0, 'Renovación de piso estampado - Brillo'));
  ok((await lineas()).length === 5, 'Volver a elegir Brillo: sin duplicados');

  // ═══ Tramos ═══
  const casos = [
    [1, { easyQ: 1, mat: 100, con: 500, sup: 1 }], [19, { easyQ: 1, mat: 100, con: 500, sup: 1 }], [20, { easyQ: 1, mat: 80, con: 800, sup: 2 }],
    [26, { easyQ: 2, mat: 80, con: 800, sup: 2 }], [40, { easyQ: 2, mat: 80, con: 800, sup: 2 }], [41, { easyQ: 2, mat: 70, con: 800, sup: 2 }],
    [80, { easyQ: 4, mat: 70, con: 800, sup: 2 }], [81, { easyQ: 4, mat: 50, con: 1000, sup: 3 }], [149, { easyQ: 6, mat: 50, con: 1000, sup: 3 }]
  ];
  for (const [m2, e] of casos) {
    await p.evaluate(m2 => updSistema(0, 'cantidad', m2), m2);
    ls = await lineas();
    const E = rol(ls, 'easy'), D = rol(ls, 'diluyente'), M = rol(ls, 'mo'), C = rol(ls, 'consumibles'), S = rol(ls, 'supervisor');
    ok(M.q === m2 && M.u === 100 && E.q === e.easyQ && E.u === e.mat && E.pu === Math.round(1204 * (1 + e.mat / 100) * 100) / 100 && D.q === 1 && D.u === e.mat && C.c === e.con && C.pu === e.con && S.q === e.sup && ls.length === 5,
      m2 + ' m²: MO ' + M.q + ' al 100% · Easy ' + E.q + ' gal al ' + E.u + '% · diluyente 1 al ' + D.u + '% · consumibles $' + C.c + ' · supervisor ' + S.q + ' día(s)');
  }
  p.dialogos.length = 0;
  await p.evaluate(() => updSistema(0, 'cantidad', 150));
  ls = await lineas();
  const nota = await p.evaluate(() => document.getElementById('ce-sistemas-wrap').textContent);
  ok(rol(ls, 'easy').q === 6 && rol(ls, 'easy').u === 50 && rol(ls, 'consumibles').c === 1000 && rol(ls, 'supervisor').q === 3 && /fuera de los rangos de la receta/.test(nota) && /81–149/.test(nota), '150 m²: valores de 81–149 + aviso de fuera de rango en el sistema');

  // ═══ Ediciones ═══
  await p.evaluate(() => updSistema(0, 'cantidad', 68));
  // Precio del Easy editado a mano (+50%): al cambiar m² se queda el precio, la cantidad sí sigue
  await p.evaluate(() => { const s = _ceCosteo.sistemas[0]; const i = s.partidas.findIndex(x => x.autoReceta && x.autoReceta.rol === 'easy'); onUtilChange(0, i, 50); });
  await p.evaluate(() => updSistema(0, 'cantidad', 10));
  ls = await lineas();
  ok(rol(ls, 'easy').u === 50 && rol(ls, 'easy').q === 1 && rol(ls, 'diluyente').u === 100, 'Easy con % editado (50%): al pasar a 10 m² conserva su 50%, la cantidad baja a 1 y el diluyente sí pasa a 100%');
  // Cantidad del supervisor editada: se queda
  await p.evaluate(() => { const s = _ceCosteo.sistemas[0]; const i = s.partidas.findIndex(x => x.autoReceta && x.autoReceta.rol === 'supervisor'); updPartida(0, i, 'cantidad', 3); });
  await p.evaluate(() => updSistema(0, 'cantidad', 45));
  ls = await lineas();
  ok(rol(ls, 'supervisor').q === 3 && rol(ls, 'consumibles').c === 800, 'Supervisor con cantidad editada (3): no la cambia el tramo; consumibles sí pasa a $800');
  // Brillo → Color: se cambia el Easy; los editados se quedan sin duplicarse
  await p.evaluate(() => onSistemaNombreSelect(0, 'Renovación de piso estampado - Color'));
  ls = await lineas();
  const ds = ls.map(x => x.d);
  ok(ls.length === 6 && ds.includes('Easy Color Galón') && ds.includes('EASY CLEAR GALON') && ds.filter(d => d === 'Supervisor de obra').length === 1 && ds.filter(d => /POLIURETANO/.test(d)).length === 1,
    'Brillo → Color: entra Easy Color; el Easy Clear editado se queda (para que lo quites si quieres); supervisor editado y MO no se duplican');
  ok(rol(ls.filter(x => x.d === 'Easy Color Galón'), 'easy').q === 2 && rol(ls.filter(x => x.d === 'Easy Color Galón'), 'easy').u === 70, 'Easy Color con los valores del tramo (45 m² → 2 galones, 70%)');
  // Recargar la receta desde "⚡ Kit / plantilla"
  await p.evaluate(() => abrirKitsYPlantillas(0));
  ok(await p.evaluate(() => /Volver a cargar los 5 elementos/.test(document.querySelector('.cos-modal-ov').textContent)), '"⚡ Kit / plantilla" ofrece volver a cargar los 5 elementos');
  await p.click('.cos-modal-ov .cos-modal-opt >> text=Volver a cargar los 5 elementos'); await p.waitForTimeout(300);
  ls = await lineas();
  ok(ls.length === 5 && ls.every(x => x.rol) && rol(ls, 'supervisor').q === 2 && rol(ls, 'easy').d === 'Easy Color Galón' && !ls.some(x => x.d === 'EASY CLEAR GALON') && p.dialogos.some(m => /que editaste/.test(m)),
    'Recargar (con confirmación por los editados): quedan exactamente los 5 de Color con valores de la receta (supervisor vuelve a 2, sale el Easy Clear)');
  ls = await lineas();
  // Cambiar a un sistema sin receta: se quitan los no editados
  await p.evaluate(() => onSistemaNombreSelect(0, 'Pintura industrial'));
  ls = await lineas();
  ok(ls.every(x => !x.rol), 'Cambiar a un sistema sin receta: se quitan los elementos de receta no editados (' + ls.map(x => x.d).join(', ') + ')');
  await p.evaluate(() => { _ceMarcarLimpio(); _ceCosteo = null; });

  // ═══ Guardar, reabrir, costeo viejo ═══
  await nuevo('home');
  await p.evaluate(() => { updSistema(0, 'cantidad', 68); onSistemaNombreSelect(0, 'Renovación de piso estampado - Color'); });
  await p.evaluate(() => guardarCosteoActual()); await p.waitForTimeout(2000);
  const cid = await p.evaluate(() => _ceCosteo.id);
  const guardado = await p.evaluate(async id => (await db.collection('costeos').doc(id).get({ source: 'server' })).data(), cid);
  ok(guardado.sistemas[0].partidas.length === 5 && Math.abs(guardado.costoTotal - 15916) < 0.01 && Math.abs(guardado.precioTotal - 27851.2) < 0.01, 'Costeo Color guardado: 5 líneas, costo $15,916, precio $27,851.20');
  // Simula un costeo guardado con otra regla (Easy al 60%) y lo abre: no cambia
  await p.evaluate(async id => {
    const ref = db.collection('costeos').doc(id); const d = (await ref.get()).data();
    const e = d.sistemas[0].partidas.find(x => x.autoReceta && x.autoReceta.rol === 'easy');
    e.utilPct = 60; e.precioUnit = 1926.4; e.autoRecetaBase.utilPct = 60; e.autoRecetaBase.precioUnit = 1926.4; d.ts = 5;
    await ref.set(d);
  }, cid);
  await p.waitForTimeout(1500);
  await p.evaluate(() => { _ceCosteo = null; goScreen('costeo'); });
  await p.evaluate(id => abrirCosteo(id), cid); await p.waitForTimeout(1500);
  const ab = await p.evaluate(() => ({ e: _ceCosteo.sistemas[0].partidas.find(x => x.autoReceta && x.autoReceta.rol === 'easy'), n: _ceCosteo.sistemas[0].partidas.length, sucio: _ceHayCambios() }));
  ok(ab.e.utilPct === 60 && ab.e.precioUnit === 1926.4 && ab.n === 5 && !ab.sucio, 'Abrir un costeo guardado: no se recalcula con la regla actual (se queda en 60%) ni se agrega nada');

  // ═══ Cotización ═══
  await p.evaluate(async id => { const ref = db.collection('costeos').doc(id); const d = (await ref.get()).data(); const e = d.sistemas[0].partidas.find(x => x.autoReceta && x.autoReceta.rol === 'easy'); e.utilPct = 70; e.precioUnit = 2046.8; e.autoRecetaBase.utilPct = 70; e.autoRecetaBase.precioUnit = 2046.8; d.ts = 6; await ref.set(d); }, cid);
  await p.waitForTimeout(1500);
  await p.evaluate(() => { _ceCosteo = null; goScreen('costeo'); });
  await p.evaluate(id => abrirCosteo(id), cid); await p.waitForTimeout(1500);
  await p.evaluate(() => generarCotizacionDesdeCosteo()); await p.waitForTimeout(2000);
  const cot = await p.evaluate(() => ({ s: _cotPartidas[0].servicio, q: _cotPartidas[0].qty, u: _cotPartidas[0].unit, pr: _cotPartidas[0].precio, mostrado: _cotPrecioMostrado(_cotPartidas[0], _cotIvaInclActivo()), mod: _cotModalidad, sub: getComputedStyle(document.getElementById('cot-fila-subtotal')).display }));
  ok(cot.s === 'Renovación de Piso Estampado - Color de elección' && cot.q === 68 && cot.u === 'm²' && cot.pr === 409.58 && cot.mod === 'home', 'Cotización: "' + cot.s + '", 68 m², $409.58 sin IVA');
  ok(cot.mostrado === Math.round(409.58 * 1.08 * 100) / 100 && cot.sub === 'none', 'HOME: precio mostrado $' + cot.mostrado + ' (8% incluido), solo Gran Total');

  const errs = p.errs.filter(e => !/ResizeObserver/.test(e));
  ok(errs.length === 0, 'Sin errores de JavaScript (' + errs.join(' | ') + ')');
  await b.close();
  console.log(R.join('\n'));
  console.log('\n' + R.filter(x => x.startsWith('PASS')).length + '/' + R.length + ' PASS');
  process.exit(R.some(x => x.startsWith('FAIL')) ? 1 : 0);
})().catch(e => { console.error(e); console.log(R.join('\n')); process.exit(1); });
