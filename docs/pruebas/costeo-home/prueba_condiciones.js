const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const { contexto, pagina } = require('./_arnes');
const HTML = process.argv[2];
const R = []; const ok = (c, l) => R.push((c ? 'PASS' : 'FAIL') + ' - ' + l);
const IMG = {
"cot-precio-cond":"El precio de la cotización está contemplado como paquete y cualquier modificación podría afectar el precio final.",
"cot-pago":"El esquema de pago será 60% anticipo y 40% contra entrega de área finalizada. Los pagos deberán realizarse en las fechas estipuladas. En caso de retraso en el pago por parte del cliente, se generará un cargo moratorio equivalente al 0.1% del saldo pendiente por cada día natural de atraso.",
"cot-tiempo":"El tiempo de ejecución está considerado para 1-2 días en área libre y continua. Sujeto a disponibilidad de inventario.",
"cot-alcances":"La propuesta se formula con base en la información proporcionada por el cliente y en las condiciones visibles del área al momento de la visita técnica. Cualquier condición no prevista, defecto oculto en la losa o requerimiento adicional (humedad ascendente, contaminantes químicos, variaciones en el sustrato, etc.) no está contemplado y será cotizado como trabajo adicional. El cliente deberá asegurar que las áreas estén libres de obstrucciones, humedad excesiva, filtraciones, aceites, grasas u otros contaminantes antes de la aplicación.",
"cot-responsabilidad":"Nuestra responsabilidad se limita estrictamente al área aplicada bajo contrato y hasta por el monto total del valor de la obra. ROMSA Industrial no se hace responsable por fallas derivadas de: deficiencias estructurales de la losa, humedad ascendente no declarada, contaminación química del sustrato, movimientos sísmicos, sobrecargas no previstas, o mantenimiento inadecuado por parte del cliente.",
"cot-garantia":"ROMSA Industrial otorga garantía por un periodo de doce (12) meses a partir de la fecha de entrega formal del área, que cubre exclusivamente defectos de aplicación atribuibles a ROMSA Industrial, bajo las siguientes condiciones: (a) El cliente debe dar aviso por escrito dentro de los 30 días naturales posteriores a la detección del defecto. (b) La garantía queda sin efecto en caso de: humedad ascendente, fallas en la losa base, uso inadecuado del recubrimiento, modificaciones realizadas por terceros, o falta de mantenimiento. (c) La garantía no aplica sobre áreas donde el cliente no haya cumplido con las condiciones previas de preparación.",
"cot-entrega":"Al término de los trabajos, se realizará una entrega formal del área aplicada junto con la factura final. La recepción por parte del cliente confirmará la aceptación de los trabajos realizados."};
const TIT = ['Precio del proyecto','Forma de pago','Tiempo de ejecución','Alcances y exclusiones','Limitación de responsabilidad','Garantía','Entrega y recepción'];
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await contexto(b);
  const p = await pagina(ctx, HTML, 'lzuniga@romsaindustrial.com');
  const leerForm = () => p.evaluate(ids => { const o = {}; ids.forEach(id => { const el = document.getElementById(id); o[id] = { v: el.value, vis: document.getElementById('fg-' + id).style.display !== 'none' }; }); o._nota = document.getElementById('cot-nota').value; o._salto = document.getElementById('cot-page-break').value; o._tit = COT_CLAUSULAS_STD.map(c => c.titulo); return o; }, Object.keys(IMG));
  const igual = f => Object.keys(IMG).every(k => f[k].v === IMG[k] && f[k].vis);
  for (const mod of ['industrial', 'home', 'rackline']) {
    await p.evaluate(m => { selectModule('cotizaciones'); showNuevaCot(); cambiarModalidadCot(m); }, mod); await p.waitForTimeout(400);
    const f = await leerForm();
    ok(igual(f) && f._nota === '' && f._salto === 'condiciones' && JSON.stringify(f._tit) === JSON.stringify(TIT), 'Cotización nueva (' + mod + '): las 7 cláusulas idénticas a la imagen, en orden, nota vacía, salto en "Condiciones generales"');
  }
  // Ensuciar y aplicar plantilla Default
  await p.evaluate(() => { document.getElementById('cot-pago').value = 'x'; document.getElementById('cot-tiempo').value = 'y'; aplicarPlantillaACotizacion ? 0 : 0; });
  const nombreFn = await p.evaluate(() => ['aplicarPlantillaACotizacion','_aplicarPlantilla','aplicarPlantillaCot','seleccionarPlantillaCot'].find(n => typeof window[n] === 'function') || Object.keys(window).find(k => /plantilla/i.test(k) && /aplic/i.test(k) && typeof window[k] === 'function'));
  await p.evaluate(n => window[n]('__default__'), nombreFn); await p.waitForTimeout(300);
  ok(igual(await leerForm()), 'Aplicar plantilla "Default" (' + nombreFn + '): vuelve a dejar los textos de la imagen');
  // Plantilla Default en la pestaña Condiciones
  ok(await p.evaluate(t => { const d = _getPlantillaDefault(); return d.clausulas.length === 7 && d.clausulas[1].texto === t.pago && d.clausulas[2].texto === t.tiempo; }, { pago: IMG['cot-pago'], tiempo: IMG['cot-tiempo'] }), 'Plantilla "Default" de la pestaña Condiciones con los textos nuevos');
  // Desde un costeo: 60% → texto idéntico; 50% → mismo texto con 50/50
  const desdeCosteo = pct => p.evaluate(async pct => { showNuevaCot(); await new Promise(r => setTimeout(r, 200)); _llenarCotizacionDesdeCosteo({ id: 'c_x', folio: 'COS-X', proyecto: 'P', cliente: 'C', sistemas: [{ nombre: 'Epóxico 100% sólidos', cantidad: 10, unidad: 'm²', partidas: [] }], anticipo: { pct } }, true); return document.getElementById('cot-pago').value; }, pct);
  ok(await desdeCosteo(60) === IMG['cot-pago'], 'Cotización desde costeo (anticipo 60%): "Forma de pago" igual a la imagen');
  ok(await desdeCosteo(50) === IMG['cot-pago'].replace('60% anticipo y 40%', '50% anticipo y 50%'), 'Desde costeo con 50%: mismo texto con 50% / 50%');
  // Cotización vieja guardada: conserva su texto
  await p.evaluate(async () => { await db.collection('cotizaciones').doc('cot_vieja').set({ id: 'cot_vieja', folio: 'COT-VIEJA-1', ts: 1, modalidad: 'industrial', proyecto: 'Vieja', atencion: 'A', empresa: 'E', fecha: '2025-01-01', partidas: [{ servicio: 'Otro', desc: 'x', qty: 1, unit: 'lote', precio: 10 }], condPago: 'Texto viejo de pago 0.03%', condTiempo: 'Texto viejo de tiempo', estado: 'pendiente' }); });
  await p.waitForTimeout(1500);
  await p.evaluate(() => { _cotConfirmarSalida = () => true; abrirCot('cot_vieja'); }); await p.waitForTimeout(800);
  const v = await p.evaluate(() => [document.getElementById('cot-pago').value, document.getElementById('cot-tiempo').value]);
  ok(v[0] === 'Texto viejo de pago 0.03%' && v[1] === 'Texto viejo de tiempo', 'Una cotización ya guardada conserva sus condiciones (no se reescribe)');
  // PDF de una cotización nueva
  await p.evaluate(() => { _cotConfirmarSalida = () => true; showNuevaCot(); });
  await p.fill('#cot-atencion', 'Sr. A'); await p.fill('#cot-empresa', 'Empresa A'); await p.fill('#cot-proyecto', 'Proyecto A');
  await p.evaluate(() => { _cotPartidas[0].qty = 10; _cotPartidas[0].precio = 100; });
  await p.evaluate(() => guardarCot()); await p.waitForTimeout(2000);
  const d = await p.evaluate(async () => (await db.collection('cotizaciones').doc(cotActivaId).get({ source: 'server' })).data());
  ok(d.condPago === IMG['cot-pago'] && d.condTiempo === IMG['cot-tiempo'] && d.condGarantia === IMG['cot-garantia'], 'Guardada en Firestore con las condiciones de la imagen');
  await p.evaluate(() => { window.__pdfHtml = null; window._inyectarPdf = h => { window.__pdfHtml = h; }; _generarPdfConVentana(cotizaciones.find(c => c.id === cotActivaId), null); });
  await p.waitForTimeout(500);
  const pdf = await p.evaluate(() => (window.__pdfHtml || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
  ok(pdf.includes('1-2 días en área libre y continua') && pdf.includes('0.1% del saldo pendiente') && !pdf.includes('recepción de factura final') && !pdf.includes('0.03%'), 'PDF con los textos nuevos');
  ok(p.errs.length === 0, 'Sin errores JS (' + p.errs.join(' | ') + ')');
  await b.close(); console.log(R.join('\n')); console.log(R.filter(x => x.startsWith('PASS')).length + '/' + R.length + ' PASS');
})().catch(e => { console.error(e); console.log(R.join('\n')); process.exit(1); });
