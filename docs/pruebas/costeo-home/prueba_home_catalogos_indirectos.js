// Costeo HOME: catálogos guardados (conceptos, plantillas, materiales/MO) que
// llegan al costeo y a la cotización + indirectos por defecto por sistema.
// Emuladores (Auth + Firestore con las reglas del repo) y SDK real; nunca producción.
// Uso: firebase emulators:exec --project romsa-industrial "node prueba_home_catalogos_indirectos.js <index.html>"
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const path = require('path');
const { contexto, pagina } = require('./_arnes');
const HTML = process.argv[2] || '/home/user/romsa-seg/index.html';
const R = []; const ok = (c, l) => { R.push((c ? 'PASS' : 'FAIL') + ' - ' + l); if (!c) console.error('FAIL:', l); };
const ADMIN = 'lzuniga@romsaindustrial.com';

(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await contexto(b);
  await ctx.addInitScript(() => {
    window.__pdfs = [];
    window.open = () => ({ closed: false, document: { _h: '', open(){ this._h = ''; }, write(h){ this._h += h; }, close(){ window.__pdfs.push(this._h); } }, close(){}, focus(){}, print(){}, addEventListener(){}, location: {} });
  });
  let p = await pagina(ctx, HTML, ADMIN);
  const leer = (col, id) => p.evaluate(async ([col, id]) => { const s = await db.collection(col).doc(id).get({ source: 'server' }); return s.exists ? s.data() : null; }, [col, id]);
  const listar = col => p.evaluate(async col => (await db.collection(col).get({ source: 'server' })).docs.map(d => Object.assign({ _id: d.id }, d.data())), col);
  const cambiar = async (sel, val) => { await p.fill(sel, String(val)); await p.dispatchEvent(sel, 'change'); await p.waitForTimeout(500); };
  const recargar = async () => { await p.close(); p = await pagina(ctx, HTML, ADMIN); await prepararCosteo(); };
  const prepararCosteo = async () => {
    await p.evaluate(async () => { selectModule('costeo'); await new Promise(r => setTimeout(r, 800)); if (!_costeoMateriales.length) await seedCosteoMateriales(); if (!_costeoMO.length) await seedCosteoMO(); });
    await p.waitForFunction(() => _costeoMateriales.length && _costeoMO.length && _cotCatalogoCargado && _indSisConfig, null, { timeout: 20000 }).catch(() => {});
  };
  await prepararCosteo();

  // ═══ A) Guardar concepto, material, MO y plantilla HOME; recargar ═══
  // Concepto en la pestaña Conceptos (con unidad) — el de "Piso estampado" y uno por metro lineal
  const altaConcepto = async (nombre, cat, desc, unidad) => {
    await p.evaluate(() => { selectModule('cotizaciones'); showCotSubtab('conceptos', document.querySelector('#cot-subtabs-bar .cot-subtab[data-cottab="conceptos"]')); });
    await p.waitForTimeout(500);
    await p.evaluate(() => abrirEditorConcepto());
    await p.fill('#conc-nombre', nombre); await p.fill('#conc-cat', cat); await p.fill('#conc-desc', desc);
    await p.selectOption('#conc-unidad', unidad);
    await p.click('button[onclick="guardarConcepto()"]'); await p.waitForTimeout(800);
  };
  await altaConcepto('Piso estampado', 'Piso estampado', 'Suministro y colado de concreto estampado con color integral y sellador.', 'm²');
  await altaConcepto('Cenefa estampada', 'Piso estampado', 'Cenefa perimetral de concreto estampado.', 'ml');

  // Costeo HOME nuevo, editor abierto
  const nuevoHome = async (mod) => p.evaluate(async (mod) => {
    selectModule('costeo'); nuevoCosteo(); await new Promise(r => setTimeout(r, 300)); cambiarModalidadCosteo(mod || 'home');
    const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input')); };
    set('ce-proyecto', 'Cochera Lara'); set('ce-cliente', 'Familia Lara'); set('ce-atencion', 'Sr. Lara');
  }, mod);
  await nuevoHome();
  // Concepto que otro usuario guarda mientras el editor está abierto → aparece sin recargar
  await p.evaluate(async () => { agregarSistema(); await db.collection('cotizacion_catalogo_conceptos').add({ nombre: 'Rampa estampada', descripcion: 'Rampa de acceso estampada.', procedimiento: '', categoria: 'Piso estampado', unidad: 'm²', precioBase: 0, activo: true, ts: Date.now() }); });
  await p.waitForTimeout(1500);
  ok(await p.evaluate(() => [...document.querySelectorAll('#ce-sistemas-wrap select option')].some(o => o.value === 'Rampa estampada')), 'Concepto guardado desde otra sesión: aparece en el selector de sistema del costeo abierto, sin recargar');
  await p.evaluate(() => { _ceCosteo.sistemas = []; _renderSistemas(); });

  // Sistema "Piso estampado" (concepto guardado) con material y MO personalizados guardados al catálogo
  await p.evaluate(() => { agregarSistema(); onSistemaNombreSelect(0, 'Piso estampado'); updSistema(0, 'cantidad', 50); });
  await p.evaluate(() => agregarPartidaMat(0)); await p.waitForTimeout(200);
  await p.click('.cos-modal-ov .cos-modal-opt >> text=Crear material personalizado'); await p.waitForTimeout(200);
  ok(await p.isChecked('#cm-catalogo'), 'Material personalizado: la casilla "Guardar también en el catálogo" viene marcada');
  await p.fill('#cm-nombre', 'Color endurecedor HOME'); await p.fill('#cm-precio', '500'); await p.selectOption('#cm-present', 'saco'); await p.fill('#cm-cant', '4');
  await p.click('.cos-modal-ov button[onclick^="_agregarMaterialCustom"]'); await p.waitForTimeout(1500);
  await p.evaluate(() => agregarPartidaMO(0)); await p.waitForTimeout(200);
  await p.click('.cos-modal-ov .cos-modal-opt >> text=Crear mano de obra personalizada'); await p.waitForTimeout(200);
  await p.fill('#cmo-nombre', 'Colado y estampado HOME'); await p.fill('#cmo-costo', '200'); await p.fill('#cmo-util', '80');
  await p.click('.cos-modal-ov button[onclick^="_agregarMOCustom"]'); await p.waitForTimeout(1500);
  let mats = await listar('costeo_catalogo_materiales'), mos = await listar('costeo_catalogo_mo');
  const matCat = mats.find(m => m.nombre === 'Color endurecedor HOME'), moCat = mos.find(m => m.nombre === 'Colado y estampado HOME');
  ok(matCat && matCat.precio === 500 && matCat.presentacion === 'saco' && matCat.id === matCat._id, 'Material personalizado: guardado en el catálogo de materiales (precio, presentación, id)');
  ok(moCat && moCat.costoPorUnidad === 200 && moCat.utilSug === 80, 'Mano de obra personalizada: guardada en el catálogo de MO');
  ok(mats.length >= 6, 'Los materiales base siguen ahí (' + mats.length + ' en el catálogo)');
  ok(await p.evaluate(() => _ceCosteo.sistemas[0].partidas.some(x => x.tipo === 'material' && !x.custom && x.matId && x.matId.indexOf('mat_') === 0)), 'La línea del costeo queda ligada al material del catálogo');
  // Plantilla
  await p.evaluate(() => { window.prompt = () => 'Piso estampado básico'; });
  await p.evaluate(() => _guardarPlantillaSistema(0)); await p.waitForTimeout(1200);
  let plas = await listar('costeo_plantillas');
  ok(plas.length === 1 && plas[0].nombre === 'Piso estampado básico' && plas[0].sistema === 'Piso estampado' && plas[0].partidas.length === 2, 'Plantilla guardada en Firestore (sistema "Piso estampado", 2 líneas)');
  await p.evaluate(() => _guardarPlantillaSistema(0)); await p.waitForTimeout(1200);
  ok((await listar('costeo_plantillas')).length === 1, 'Volver a guardar con el mismo nombre la reemplaza, no la duplica');
  await p.evaluate(() => _ceMarcarLimpio());

  await recargar();
  ok(await p.evaluate(() => _costeoMateriales.some(m => m.nombre === 'Color endurecedor HOME') && _costeoMO.some(m => m.nombre === 'Colado y estampado HOME') && _costeoPlantillas.some(x => x.nombre === 'Piso estampado básico')), 'Tras recargar: material, MO y plantilla siguen cargados');
  await nuevoHome();
  await p.evaluate(() => { agregarSistema(); updSistema(0, 'cantidad', 40); });
  const selSis = await p.evaluate(() => [...document.querySelectorAll('#ce-sistemas-wrap select option')].map(o => o.value));
  ok(selSis.includes('Piso estampado') && selSis.includes('Cenefa estampada') && selSis.includes('Rampa estampada'), 'Selector de sistema del costeo: conceptos guardados (' + selSis.join(' | ') + ')');
  await p.evaluate(() => agregarPartidaMat(0)); await p.waitForTimeout(200);
  ok(await p.evaluate(() => /Color endurecedor HOME/.test(document.querySelector('.cos-modal-ov').textContent)), 'Selector de materiales del costeo: el material guardado');
  await p.evaluate(() => document.querySelectorAll('.cos-modal-ov').forEach(x => x.remove()));
  await p.evaluate(() => agregarPartidaMO(0)); await p.waitForTimeout(200);
  ok(await p.evaluate(() => /Colado y estampado HOME/.test(document.querySelector('.cos-modal-ov').textContent)), 'Selector de mano de obra del costeo: la MO guardada');
  await p.evaluate(() => document.querySelectorAll('.cos-modal-ov').forEach(x => x.remove()));
  await p.evaluate(() => onSistemaNombreSelect(0, 'Piso estampado'));
  await p.evaluate(() => abrirKitsYPlantillas(0)); await p.waitForTimeout(200);
  ok(await p.evaluate(() => /Piso estampado básico/.test(document.querySelector('.cos-modal-ov').textContent)), '"⚡ Kit / plantilla": ofrece la plantilla guardada');
  await p.click('.cos-modal-ov .cos-modal-opt >> text=Piso estampado básico'); await p.waitForTimeout(400);
  const trasPla = await p.evaluate(() => _ceCosteo.sistemas[0].partidas.map(x => [x.descripcion, x.cantidad]));
  ok(trasPla.length === 2 && trasPla.some(([d, c]) => d === 'Colado y estampado HOME' && c === 40) && trasPla.some(([d, c]) => d === 'Color endurecedor HOME' && c === 4), 'Aplicar plantilla: trae sus líneas; la MO toma la cantidad del sistema (40), el material fijo conserva la suya');
  await p.evaluate(() => { _ceCosteo = null; goScreen('costeo'); });

  // ═══ B) Indirectos por sistema: configuración ═══
  let cfg = await leer('crm_config', 'costeo_indirectos_sistema');
  ok(cfg && cfg.sistemas && cfg.sistemas['Piso estampado'] && Array.isArray(cfg.sistemas['Piso estampado'].indirectos) && cfg.sistemas['Piso estampado'].indirectos.length === 0, 'Se creó la entrada vacía de "Piso estampado" en crm_config/costeo_indirectos_sistema');
  // Con la entrada vacía no se agrega nada
  await nuevoHome();
  await p.evaluate(() => { agregarSistema(); updSistema(0, 'cantidad', 50); onSistemaNombreSelect(0, 'Piso estampado'); });
  ok(await p.evaluate(() => _ceCosteo.sistemas[0].partidas.length === 0), 'Sin indirectos configurados: elegir "Piso estampado" no agrega nada');
  await p.evaluate(() => { _ceCosteo = null; goScreen('costeo'); switchCosteoTab('catalogos'); });
  // Pantalla (admin)
  await p.click('#cos-cat-tab-indsis'); await p.waitForTimeout(300);
  ok(await p.isVisible('#cat-panel-indsis [data-indsis-sistema="Piso estampado"]'), 'Pantalla "Indirectos por sistema" visible para admin, con la entrada de Piso estampado');
  const card = '#cat-panel-indsis [data-indsis-sistema="Piso estampado"]';
  const agregarInd = async (nombre, tipo, valor) => {
    await p.click(card + ' button:has-text("+ Indirecto")'); await p.waitForTimeout(400);
    const n = await p.locator(card + ' [data-indsis-nombre]').count();
    const fila = i => card + ' > div:nth-of-type(' + (i + 2) + ')';
    await cambiar(fila(n - 1) + ' [data-indsis-nombre]', nombre);
    await p.selectOption(fila(n - 1) + ' select', tipo); await p.waitForTimeout(500);
    await cambiar(fila(n - 1) + ' input[type="number"]', valor);
  };
  await agregarInd('Renta de cortadora', 'fijo', 1200);
  await agregarInd('Desmoldante', 'm2', 15);
  await agregarInd('Imprevistos', 'pct', 5);
  // Otro sistema en la configuración (para verificar que editar uno no pisa al otro)
  await p.fill('#indsis-nuevo', 'Cenefa estampada'); await p.click('button[onclick="indSisNuevoSistema()"]'); await p.waitForTimeout(800);
  cfg = await leer('crm_config', 'costeo_indirectos_sistema');
  const ind = (cfg.sistemas['Piso estampado'] || {}).indirectos || [];
  ok(ind.length === 3 && ind[0].nombre === 'Renta de cortadora' && ind[0].tipo === 'fijo' && ind[0].valor === 1200 && ind[1].tipo === 'm2' && ind[1].valor === 15 && ind[2].tipo === 'pct' && ind[2].valor === 5 && ind.every(x => x.id),
    'Pantalla: 3 indirectos guardados (monto fijo, por m², % sobre costo directo) con nombre, tipo, valor e id');
  await p.evaluate(() => renderIndirectosPorSistema(true)); await p.waitForTimeout(300);
  await p.locator('#cos-tab-catalogos').screenshot({ path: path.join(__dirname, 'capturas/indirectos-por-sistema.png') }).catch(e => console.log('captura', e.message));
  ok(cfg.sistemas['Cenefa estampada'] && cfg.sistemas['Piso estampado'], 'Agregar otro sistema no borra la entrada de Piso estampado (guardado por sistema, con merge)');
  // Editar un valor
  await cambiar(card + ' > div:nth-of-type(2) input[type="number"]', 1300);
  cfg = await leer('crm_config', 'costeo_indirectos_sistema');
  ok(cfg.sistemas['Piso estampado'].indirectos[0].valor === 1300 && cfg.sistemas['Cenefa estampada'], 'Editar un valor se guarda y no toca a los otros sistemas');
  await cambiar(card + ' > div:nth-of-type(2) input[type="number"]', 1200);

  // Reglas: un usuario que no es admin la lee pero no la modifica
  // Usuario técnico (con perfil, no admin)
  // Contexto aparte: la sesión de Firebase se comparte entre pestañas del mismo contexto
  const ctx2 = await contexto(b);
  const p2 = await ctx2.newPage(); p2.errs = []; p2.on('dialog', d => d.accept());
  await p2.goto('file://' + HTML); await p2.waitForTimeout(700);
  const uid2 = await p2.evaluate(async () => { const c = await firebase.auth().createUserWithEmailAndPassword('vendedor.prueba@example.com', 'secreta123'); const u = c.user.uid; await firebase.auth().signOut(); return u; });
  await p.evaluate(async uid => { await db.collection('usuarios').doc(uid).set({ uid, nombre: 'Vendedor Prueba', email: 'vendedor.prueba@example.com', rol: 'tecnico', activo: true, creadoEn: Date.now() }); }, uid2);
  await p2.evaluate(async () => { await firebase.auth().signInWithEmailAndPassword('vendedor.prueba@example.com', 'secreta123'); });
  await p2.waitForFunction(() => getComputedStyle(document.getElementById('login-screen')).display === 'none', null, { timeout: 25000 }).catch(() => {});
  await p2.waitForTimeout(2000);
  const r2 = await p2.evaluate(async () => {
    const ref = db.collection('crm_config').doc('costeo_indirectos_sistema');
    const out = {};
    try { out.lee = !!(await ref.get({ source: 'server' })).exists; } catch (e) { out.lee = 'ERR ' + e.code; }
    try { await ref.set({ sistemas: { X: { indirectos: [] } } }, { merge: true }); out.escribe = true; } catch (e) { out.escribe = e.code; }
    try { await db.collection('crm_config').doc('home_contacto_prueba').set({ a: 1 }, { merge: true }); out.otroDoc = true; } catch (e) { out.otroDoc = e.code; }
    return out;
  });
  ok(r2.lee === true && r2.escribe === 'permission-denied' && r2.otroDoc === true, 'Reglas: un usuario no admin lee la configuración pero no la modifica; el resto de crm_config sigue igual (' + JSON.stringify(r2) + ')');
  ok(await p2.evaluate(() => getComputedStyle(document.getElementById('cos-cat-tab-indsis')).display === 'none'), 'La pestaña "Indirectos por sistema" no aparece a quien no es admin');
  await p2.close(); await ctx2.close();
  ok(await p.evaluate(() => firebase.auth().currentUser.email) === 'lzuniga@romsaindustrial.com', 'La sesión de admin sigue activa en su pestaña');

  // ═══ C) Costeo nuevo HOME: indirectos automáticos, cálculo, sin duplicados ═══
  await nuevoHome();
  await p.evaluate(() => { agregarSistema(); updSistema(0, 'cantidad', 50); onSistemaNombreSelect(0, 'Piso estampado'); });
  let lin = await p.evaluate(() => _ceCosteo.sistemas[0].partidas.map(x => ({ d: x.descripcion, c: x.cantidad, cu: x.costoUnit, pu: x.precioUnit, t: x.tipo, auto: !!x.autoIndSis })));
  ok(lin.length === 3 && lin.every(x => x.t === 'indirecto' && x.auto), 'Al elegir "Piso estampado" en un costeo HOME nuevo se cargan sus 3 indirectos como líneas del costeo');
  ok(await p.evaluate(() => (document.getElementById('ce-sistemas-wrap').textContent.match(/AUTO SISTEMA/g) || []).length === 3), 'Se ven en el editor (marcadas "AUTO SISTEMA")');
  // Material y MO del catálogo guardado → costo directo
  await p.evaluate(() => {
    const mo = _costeoMO.find(m => m.nombre === 'Colado y estampado HOME'); _seleccionarMO(mo.id, 0);
    const mat = _costeoMateriales.find(m => m.nombre === 'Color endurecedor HOME'); _seleccionarMaterial(mat.id, 0);
    const s = _ceCosteo.sistemas[0]; const pi = s.partidas.findIndex(x => x.tipo === 'material'); updPartida(0, pi, 'cantidad', 4); _renderSistemas();
  });
  const calc = await p.evaluate(() => { const s = _ceCosteo.sistemas[0]; const t = _calcSistema(s); const g = n => s.partidas.find(x => x.descripcion === n);
    return { t, fijo: g('Renta de cortadora'), m2: g('Desmoldante'), pct: g('Imprevistos'), costoUI: document.getElementById('ce-global-costo').textContent, utilUI: document.getElementById('ce-global-utilidad').textContent }; });
  // Directo: MO 200×50 = 10,000 + material 500×4 = 2,000 → 12,000
  ok(calc.fijo.cantidad === 1 && calc.fijo.costoUnit === 1200 && calc.m2.cantidad === 50 && calc.m2.costoUnit === 15 && calc.pct.cantidad === 1 && calc.pct.costoUnit === 600,
    'Valores: fijo 1 × $1,200 · por m² 50 × $15 · 5% de $12,000 directo = $600');
  ok(Math.abs(calc.t.costo - 14550) < 0.01 && Math.abs(calc.t.precio - 23550) < 0.01 && Math.abs(calc.t.utilidad - 9000) < 0.01, 'Costo $14,550 = 12,000 directo + 2,550 indirectos; precio $23,550 (indirectos al costo); utilidad $9,000 (' + JSON.stringify(calc.t) + ')');
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.locator('#ce-sistemas-wrap .cos-sistema').first().screenshot({ path: path.join(__dirname, 'capturas/costeo-home-indirectos.png') }).catch(e => console.log('captura', e.message));
  ok(/14,550\.00/.test(calc.costoUI) && /9,000\.00/.test(calc.utilUI), 'Resumen del costeo: costo total ' + calc.costoUI + ', utilidad ' + calc.utilUI);
  // Volver a seleccionar el mismo sistema: sin duplicados
  await p.evaluate(() => onSistemaNombreSelect(0, 'Piso estampado'));
  ok(await p.evaluate(() => _ceCosteo.sistemas[0].partidas.filter(x => x.autoIndSis).length === 3), 'Volver a seleccionar "Piso estampado": sin duplicados');
  // Cambiar la cantidad: el de m² se recalcula
  await p.evaluate(() => updSistema(0, 'cantidad', 60));
  ok(await p.evaluate(() => { const s = _ceCosteo.sistemas[0]; const m2 = s.partidas.find(x => x.descripcion === 'Desmoldante'); return m2.cantidad === 60; }), 'Cambiar la cantidad del sistema a 60 m²: el indirecto por m² pasa a 60');
  // Editar el fijo y cambiar de sistema: se quitan solo los automáticos no editados
  await p.evaluate(() => { const s = _ceCosteo.sistemas[0]; const i = s.partidas.findIndex(x => x.descripcion === 'Renta de cortadora'); updPartida(0, i, 'costoUnit', 1500); });
  await p.evaluate(() => onSistemaNombreSelect(0, 'Epóxico 100% sólidos'));
  lin = await p.evaluate(() => _ceCosteo.sistemas[0].partidas.map(x => x.descripcion));
  ok(lin.includes('Renta de cortadora') && !lin.includes('Desmoldante') && !lin.includes('Imprevistos') && lin.includes('Colado y estampado HOME') && lin.includes('Color endurecedor HOME'),
    'Cambiar a otro sistema: se quitan los indirectos automáticos no editados; se quedan el editado y las líneas normales');
  await p.evaluate(() => onSistemaNombreSelect(0, 'Piso estampado'));
  lin = await p.evaluate(() => _ceCosteo.sistemas[0].partidas.map(x => [x.descripcion, x.costoUnit]));
  ok(lin.filter(([d]) => d === 'Renta de cortadora').length === 1 && lin.find(([d]) => d === 'Renta de cortadora')[1] === 1500 && lin.filter(([d]) => d === 'Desmoldante').length === 1 && lin.filter(([d]) => d === 'Imprevistos').length === 1,
    'Volver a "Piso estampado": regresan los quitados, el editado no se duplica y conserva $1,500');
  // Un indirecto quitado a mano no regresa solo al recalcular
  await p.evaluate(() => { const s = _ceCosteo.sistemas[0]; const i = s.partidas.findIndex(x => x.descripcion === 'Imprevistos'); s.partidas.splice(i, 1); _renderSistemas(); });
  ok(await p.evaluate(() => !_ceCosteo.sistemas[0].partidas.some(x => x.descripcion === 'Imprevistos')), 'Un indirecto automático eliminado por el usuario no reaparece al repintar');
  // Costeo industrial: no aplica
  await p.evaluate(() => { _ceMarcarLimpio(); _ceCosteo = null; });
  await nuevoHome('industrial');
  await p.evaluate(() => { agregarSistema(); updSistema(0, 'cantidad', 50); onSistemaNombreSelect(0, 'Piso estampado'); });
  ok(await p.evaluate(() => _ceCosteo.sistemas[0].partidas.length === 0), 'Costeo industrial: elegir el mismo sistema no agrega indirectos');
  await p.evaluate(() => { _ceMarcarLimpio(); _ceCosteo = null; });

  // ═══ D) Generar la cotización desde el costeo HOME ═══
  await nuevoHome();
  await p.evaluate(() => {
    agregarSistema(); updSistema(0, 'cantidad', 50); onSistemaNombreSelect(0, 'Piso estampado');
    _aplicarPlantilla(_costeoPlantillas.find(x => x.nombre === 'Piso estampado básico').id, 0);
    agregarSistema(); onSistemaNombreSelect(1, 'Cenefa estampada'); updSistema(1, 'cantidad', 20);
    const mo = _costeoMO.find(m => m.nombre === 'Colado y estampado HOME'); _seleccionarMO(mo.id, 1);
  });
  const sis = await p.evaluate(() => _ceCosteo.sistemas.map(s => { const t = _calcSistema(s); return { n: s.nombre, u: s.unidad, q: s.cantidad, pu: Math.round(t.precio / s.cantidad * 100) / 100, lin: s.partidas.length }; }));
  ok(sis[0].lin === 5 && sis[1].u === 'm.l.', 'Sistema 1 con plantilla + 3 indirectos (5 líneas); sistema 2 toma la unidad del concepto ("' + sis[1].u + '")');
  await p.evaluate(() => _ceMarcarLimpio());
  await p.evaluate(() => { const el = document.getElementById('ce-atencion'); el.value = 'Sr. Lara Jr.'; el.dispatchEvent(new Event('input')); });
  p.dialogos = [];
  await p.evaluate(() => generarCotizacionDesdeCosteo()); await p.waitForTimeout(3500);
  ok(p.dialogos.some(m => /no está guardado|cambios sin guardar/.test(m)), 'Generar con cambios sin guardar: pregunta y guarda el costeo primero');
  const gen = await p.evaluate(() => ({
    parts: _cotPartidas.map(x => ({ s: x.servicio, d: x.desc, q: x.qty, u: x.unit, p: x.precio })),
    unitSel: [...document.querySelectorAll('#cot-partidas-wrap select[id^="cot-p-unit-"]')].map(s => s.value),
    precioMostrado: _cotPartidas.map(x => _cotPrecioMostrado(x, _cotIvaInclActivo())),
    total: document.getElementById('cot-total').textContent, mod: _cotModalidad,
    sub: getComputedStyle(document.getElementById('cot-fila-subtotal')).display, iva: getComputedStyle(document.getElementById('cot-fila-iva')).display }));
  const [g1, g2] = gen.parts;
  ok(g1.s === 'Piso estampado' && /concreto estampado con color integral/.test(g1.d), 'Cotización: el sistema con concepto guardado trae ese concepto (título "' + g1.s + '") y su descripción para PDF ("' + g1.d + '")');
  console.log('PANTALLA', await p.evaluate(() => [...document.querySelectorAll('.screen.active')].map(s => s.id).join(',') + ' | ' + [...document.querySelectorAll('button[onclick="guardarCot()"]')].map(b => b.offsetParent ? 'vis' : 'oculto').join(',')));
  ok(g1.q === 50 && g1.u === 'm²' && g1.p === sis[0].pu, 'Cantidad 50, unidad m², precio unitario sin IVA del costeo ($' + g1.p + ')');
  ok(g2.s === 'Cenefa estampada' && /Cenefa perimetral/.test(g2.d) && g2.q === 20 && g2.u === 'm.l.' && g2.p === sis[1].pu && gen.unitSel[1] === 'm.l.', 'Segundo concepto: título, descripción, 20 m.l. (el selector de unidad muestra "m.l."), precio $' + g2.p);
  const esperado = Math.round(g1.p * 1.08 * 100) / 100;
  ok(gen.mod === 'home' && gen.precioMostrado[0] === esperado, 'HOME: el precio unitario mostrado lleva el 8% ($' + gen.precioMostrado[0] + ' = ' + g1.p + ' × 1.08)');
  const totalEsperado = 50 * esperado + 20 * Math.round(g2.p * 1.08 * 100) / 100;
  ok(gen.sub === 'none' && gen.iva === 'none' && Math.abs(parseFloat(gen.total.replace(/[$,]/g, '')) - totalEsperado) < 0.01, 'Solo Gran Total (' + gen.total + '), sin filas de Subtotal ni IVA');
  await p.click('button[onclick="guardarCot()"]'); await p.waitForTimeout(2500);
  const cotId = await p.evaluate(() => cotActivaId);
  const dc = await leer('cotizaciones', cotId);
  ok(dc.partidas.length === 2 && dc.partidas[0].servicio === 'Piso estampado' && dc.partidas[0].unit === 'm²' && dc.partidas[1].unit === 'm.l.' && dc.partidas[0].precio === g1.p && dc.ivaIncluido === true, 'Cotización guardada en Firestore con concepto, descripción, cantidad, unidad y precio sin IVA (ivaIncluido)');
  await p.evaluate(() => { window.__pdfHtml = null; const o = window._inyectarPdf; window._inyectarPdf = h => { window.__pdfHtml = h; }; _generarPdfConVentana(cotizaciones.find(c => c.id === cotActivaId), null); window._inyectarPdf = o; });
  const pdf = await p.evaluate(() => (window.__pdfHtml || window.__pdfs.join('')).replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').replace(/IVA\s+incluido/gi, ''));
  ok(pdf.length > 200 && /Piso estampado/.test(pdf) && /concreto estampado con color integral/.test(pdf) && !/\bSubtotal\b/i.test(pdf) && !/\bIVA\b/.test(pdf), 'PDF HOME: trae el concepto y su descripción; sin Subtotal ni IVA desglosado');

  // ═══ E) Abrir un costeo viejo: sin cambios ═══
  const viejo = { id: 'cos_viejo_1', folio: 'HOME-20250101-001', modalidad: 'home', proyecto: 'Patio viejo', cliente: 'Familia Vieja', prefijo: '', fecha: '2025-01-01', atencion: '', estado: 'borrador', ts: 1000,
    sistemas: [{ id: 1, nombre: 'Piso estampado', cantidad: 30, unidad: 'm²', partidas: [{ tipo: 'mo', descripcion: 'Colado', cantidad: 30, costoUnit: 180, precioUnit: 300, utilPct: 66.7 }, { tipo: 'indirecto', descripcion: 'Flete', cantidad: 1, costoUnit: 900, precioUnit: 900, utilPct: 0 }] }],
    costoTotal: 6300, precioTotal: 9900, utilidadTotal: 3600 };
  await p.evaluate(async v => { await db.collection('costeos').doc(v.id).set(v); }, viejo);
  await p.waitForTimeout(1500);
  await p.evaluate(() => abrirCosteo('cos_viejo_1')); await p.waitForTimeout(1500);
  const abierto = await p.evaluate(() => ({ sis: JSON.parse(JSON.stringify(_ceCosteo.sistemas)), sucio: _ceHayCambios(), html: document.getElementById('ce-sistemas-wrap').textContent }));
  ok(abierto.sis[0].partidas.length === 2 && !abierto.sis[0].partidas.some(x => x.autoIndSis) && !/AUTO SISTEMA/.test(abierto.html) && !abierto.sucio, 'Abrir un costeo viejo HOME de "Piso estampado": no agrega ni cambia nada (2 líneas, sin cambios pendientes)');
  const viejoDb = await leer('costeos', 'cos_viejo_1');
  ok(JSON.stringify(viejoDb.sistemas) === JSON.stringify(viejo.sistemas) && viejoDb.ts === 1000, 'El documento del costeo viejo en Firestore no se tocó');
  // Abrir el costeo nuevo guardado (con indirectos): igual a lo guardado
  const cosNuevoId = dc.costeoIdOrigen;
  const antes = await leer('costeos', cosNuevoId);
  await p.evaluate(() => { _ceCosteo = null; goScreen('costeo'); });
  await p.evaluate(id => abrirCosteo(id), cosNuevoId); await p.waitForTimeout(1500);
  const reab = await p.evaluate(() => ({ n: _ceCosteo.sistemas.map(s => s.partidas.length), costo: _ceCosteo.sistemas.reduce((a, s) => a + _calcSistema(s).costo, 0), sucio: _ceHayCambios() }));
  ok(reab.n.join() === antes.sistemas.map(s => s.partidas.length).join() && Math.abs(reab.costo - antes.costoTotal) < 0.01 && !reab.sucio, 'Reabrir el costeo guardado con indirectos automáticos: mismas líneas y costo, sin cambios pendientes');

  // ═══ F) Nada se pisa ═══
  // Material del catálogo con un campo extra: editar el precio desde Catálogos lo conserva
  await p.evaluate(async id => { await db.collection('costeo_catalogo_materiales').doc(id).set({ proveedor: 'Proveedor X' }, { merge: true }); }, matCat._id);
  await p.waitForTimeout(800);
  await p.evaluate(id => updMaterial(id, 'precio', 520), matCat._id); await p.waitForTimeout(800);
  const m2 = await leer('costeo_catalogo_materiales', matCat._id);
  ok(m2.precio === 520 && m2.proveedor === 'Proveedor X', 'Editar un material del catálogo hace merge: conserva campos que el CRM no maneja');

  const errs = p.errs.filter(e => !/ResizeObserver/.test(e));
  ok(errs.length === 0, 'Sin errores de JavaScript (' + errs.join(' | ') + ')');
  await b.close();
  console.log(R.join('\n'));
  console.log('\n' + R.filter(x => x.startsWith('PASS')).length + '/' + R.length + ' PASS');
  process.exit(R.some(x => x.startsWith('FAIL')) ? 1 : 0);
})().catch(e => { console.error(e); console.log(R.join('\n')); process.exit(1); });
