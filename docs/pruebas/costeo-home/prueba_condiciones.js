const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const { contexto, pagina } = require('./_arnes');
const HTML = process.argv[2];
const R = []; const ok = (c, l) => R.push((c ? 'PASS' : 'FAIL') + ' - ' + l);
const IMG = {
"cot-precio-cond":"El precio de la cotización está contemplado como paquete y cualquier modificación podría afectar el precio final.",
"cot-pago":"El esquema de pago será 60% anticipo y 40% contra entrega de área finalizada. Los pagos deberán realizarse en las fechas estipuladas. En caso de retraso en el pago por parte del cliente, se generará un cargo moratorio equivalente al 0.1% del saldo pendiente por cada día natural de atraso.",
"cot-tiempo":"El tiempo de ejecución está considerado para 2-3 días en área libre y continua. Sujeto a disponibilidad de inventario.",
"cot-alcances":"La propuesta se formula con base en la información proporcionada por el cliente y en las condiciones visibles del área al momento de la visita técnica. Cualquier condición no prevista, defecto oculto en la losa o requerimiento adicional (humedad ascendente, contaminantes químicos, variaciones en el sustrato, etc.) no está contemplado y será cotizado como trabajo adicional. El cliente deberá asegurar que las áreas estén libres de obstrucciones, humedad excesiva, filtraciones, aceites, grasas u otros contaminantes antes de la aplicación.",
"cot-responsabilidad":"Nuestra responsabilidad se limita estrictamente al área aplicada bajo contrato y hasta por el monto total del valor de la obra. ROMSA Industrial no se hace responsable por fallas derivadas de: deficiencias estructurales de la losa, humedad ascendente no declarada, contaminación química del sustrato, movimientos sísmicos, sobrecargas no previstas, o mantenimiento inadecuado por parte del cliente.",
"cot-garantia":"ROMSA Industrial otorga garantía por un periodo de doce (12) meses a partir de la fecha de entrega formal del área, que cubre exclusivamente defectos de aplicación atribuibles a ROMSA Industrial, bajo las siguientes condiciones: (a) El cliente debe dar aviso por escrito dentro de los 30 días naturales posteriores a la detección del defecto. (b) La garantía queda sin efecto en caso de: humedad ascendente, fallas en la losa base, uso inadecuado del recubrimiento, modificaciones realizadas por terceros, o falta de mantenimiento. (c) La garantía no aplica sobre áreas donde el cliente no haya cumplido con las condiciones previas de preparación.",
"cot-entrega":"Al término de los trabajos, se realizará una entrega formal del área aplicada junto con la factura final. La recepción por parte del cliente confirmará la aceptación de los trabajos realizados."};
const TIT = ['Precio del proyecto','Forma de pago','Tiempo de ejecución','Alcances y exclusiones','Limitación de responsabilidad','Garantía','Entrega y recepción'];

const IND_PAGO = "El esquema de pago será 60% anticipo y 40% contra entrega de área finalizada y recepción de factura final. Los pagos deberán realizarse en las fechas estipuladas. En caso de retraso en el pago por parte del cliente, se generará un cargo moratorio equivalente al 0.03% del saldo pendiente por cada día natural de atraso.";
const IND_TIEMPO = "El tiempo de ejecución está considerado para 2 días por cada 100 m², en área libre y continua. El área mínima por evento es de 100 m². Favor de considerar 2 semanas para entrega de materiales en planta, una vez recibido el anticipo, orden de compra y firma de contrato. Sujeto a disponibilidad de inventario.";
const IND = Object.assign({}, IMG, { 'cot-pago': IND_PAGO, 'cot-tiempo': IND_TIEMPO });
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const ctx = await contexto(b);
  const p = await pagina(ctx, HTML, 'lzuniga@romsaindustrial.com');
  const leerForm = () => p.evaluate(ids => { const o = {}; ids.forEach(id => { o[id] = { v: document.getElementById(id).value, vis: document.getElementById('fg-' + id).style.display !== 'none' }; }); o._nota = document.getElementById('cot-nota').value; o._salto = document.getElementById('cot-page-break').value; o._tit = COT_CLAUSULAS_STD.map(c => c.titulo); return o; }, Object.keys(IMG));
  const igual = (f, ref) => Object.keys(ref).every(k => f[k].v === ref[k] && f[k].vis);
  const nueva = mod => p.evaluate(async m => { _cotConfirmarSalida = () => true; selectModule('cotizaciones'); showNuevaCot(); await new Promise(r => setTimeout(r, 250)); cambiarModalidadCot(m); }, mod).then(() => p.waitForTimeout(300));
  const pdfDe = id => p.evaluate(id => { window.__pdfHtml = null; window._inyectarPdf = h => { window.__pdfHtml = h; }; _generarPdfConVentana(cotizaciones.find(c => c.id === id), null); return (window.__pdfHtml || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); }, id);

  await nueva('home');
  let f = await leerForm();
  ok(igual(f, IMG) && f._nota === '' && f._salto === 'condiciones' && JSON.stringify(f._tit) === JSON.stringify(TIT), 'Cotización nueva HOME: las 7 cláusulas idénticas a la imagen, en orden, nota vacía, salto en "Condiciones generales"');
  await nueva('industrial');
  ok(igual(await leerForm(), IND), 'Cotización nueva industrial: condiciones de siempre (sin cambios)');
  await nueva('rackline');
  ok(igual(await leerForm(), IND), 'Rackline sin plantilla "RACKLINE": condiciones de siempre, no las de HOME');
  // Ir y venir de modalidad en una nueva
  await nueva('industrial'); await p.evaluate(() => cambiarModalidadCot('home'));
  ok(igual(await leerForm(), IMG), 'Nueva: industrial → HOME cambia a las condiciones HOME');
  await p.evaluate(() => { document.getElementById('cot-tiempo').value = 'Tiempo editado a mano'; cambiarModalidadCot('industrial'); });
  f = await leerForm();
  ok(f['cot-pago'].v === IND_PAGO && f['cot-tiempo'].v === 'Tiempo editado a mano', 'HOME → industrial: vuelven las estándar; una cláusula editada a mano se respeta');
  // Restaurar todo y plantilla Default respetan la modalidad
  await nueva('home');
  await p.evaluate(() => { document.getElementById('cot-pago').value = 'x'; resetCondicionesCot(); });
  ok(igual(await leerForm(), IMG), 'HOME: "Restaurar todo" deja las condiciones HOME');
  await p.evaluate(() => { document.getElementById('cot-pago').value = 'x'; aplicarPlantillaACotizacion('__default__'); });
  ok(igual(await leerForm(), IMG), 'HOME: "Aplicar plantilla → Default" deja las condiciones HOME');
  await nueva('industrial');
  await p.evaluate(() => { document.getElementById('cot-pago').value = 'x'; aplicarPlantillaACotizacion('__default__'); });
  ok(igual(await leerForm(), IND), 'Industrial: "Aplicar plantilla → Default" sigue con las estándar');
  // Desde costeo
  const desdeCosteo = (pct, mod, nota) => p.evaluate(async ([pct, mod, nota]) => { _cotConfirmarSalida = () => true; showNuevaCot(); await new Promise(r => setTimeout(r, 200)); _llenarCotizacionDesdeCosteo({ id: 'c_x', folio: 'COS-X', modalidad: mod, proyecto: 'P', cliente: 'C', sistemas: [{ nombre: 'Epóxico 100% sólidos', cantidad: 10, unidad: 'm²', partidas: [] }], anticipo: { pct, nota } }, true); return [document.getElementById('cot-pago').value, document.getElementById('cot-tiempo').value]; }, [pct, mod, nota]);
  let dc = await desdeCosteo(60, 'home');
  ok(dc[0] === IMG['cot-pago'] && dc[1] === IMG['cot-tiempo'], 'Desde costeo HOME (60%): Forma de pago y Tiempo iguales a la imagen');
  dc = await desdeCosteo(50, 'home', 'Pago con transferencia');
  ok(dc[0] === IMG['cot-pago'].replace('60% anticipo y 40%', '50% anticipo y 50%') + '\n\nNota adicional: Pago con transferencia', 'Desde costeo HOME (50% + nota): texto HOME con 50/50 y la nota');
  dc = await desdeCosteo(60, 'industrial');
  ok(dc[0] === IND_PAGO && dc[1] === IND_TIEMPO, 'Desde costeo industrial: textos de siempre');
  // Guardadas
  const base = { modalidad: 'home', ts: 1, atencion: 'A', empresa: 'E', fecha: '2025-01-01', proyecto: 'P', partidas: [{ servicio: 'Otro', desc: 'x', qty: 1, unit: 'lote', precio: 10 }], ivaIncluido: true, ivaTasa: 0.08,
    condPrecioCond: IND['cot-precio-cond'], condAlcances: IND['cot-alcances'], condResponsabilidad: IND['cot-responsabilidad'], condGarantia: IND['cot-garantia'], condEntrega: IND['cot-entrega'] };
  const pagoViejoNota = IND_PAGO.replace('60% anticipo y 40%', '70% anticipo y 30%') + '\n\nNota adicional: Nota del costeo';
  await p.evaluate(async ([base, pv, it, ip]) => {
    const set = (id, extra) => db.collection('cotizaciones').doc(id).set(Object.assign({ id, folio: 'HOME-' + id }, base, extra));
    await set('h_pend', { estado: 'pendiente', condPago: pv, condTiempo: it });
    await set('h_acep', { estado: 'aceptada', condPago: ip, condTiempo: it, montoGanado: 10, fechaGanada: '2025-01-02' });
    await set('h_edit', { estado: 'pendiente', condPago: 'Pago acordado: 3 exhibiciones.', condTiempo: it });
    await db.collection('cotizaciones').doc('i_pend').set(Object.assign({ id: 'i_pend', folio: 'COT-I-1' }, base, { modalidad: 'industrial', ivaIncluido: null, estado: 'pendiente', condPago: ip, condTiempo: it }));
  }, [base, pagoViejoNota, IND_TIEMPO, IND_PAGO]);
  await p.waitForFunction(() => ['h_pend','h_acep','h_edit','i_pend'].every(id => cotizaciones.some(c => c.id === id)), null, { timeout: 10000 }).catch(() => {});
  // PDF sin abrirlas
  let pdf = await pdfDe('h_pend');
  ok(pdf.includes('70% anticipo y 30% contra entrega de área finalizada. Los pagos') && pdf.includes('0.1% del saldo') && pdf.includes('Nota del costeo') && pdf.includes('2-3 días en área libre') && !pdf.includes('0.03%') && !pdf.includes('2 días por cada 100'),
    'PDF de una HOME pendiente guardada con los textos viejos: sale con las condiciones HOME (conserva su 70/30 y su nota)');
  pdf = await pdfDe('h_acep');
  ok(pdf.includes('0.03%') && pdf.includes('2 días por cada 100 m²'), 'PDF de una HOME aceptada: conserva las condiciones pactadas');
  pdf = await pdfDe('h_edit');
  ok(pdf.includes('Pago acordado: 3 exhibiciones.') && pdf.includes('2-3 días en área libre'), 'PDF de una HOME con Forma de pago editada: respeta la editada; el Tiempo default pasa a HOME');
  pdf = await pdfDe('i_pend');
  ok(pdf.includes('0.03%') && pdf.includes('2 días por cada 100 m²'), 'PDF industrial: sin cambios');
  // HOME pendiente con el texto HOME anterior (1-2 días) → pasa a 2-3 días; uno editado no
  await p.evaluate(async ([base, ip]) => {
    const viejo = 'El tiempo de ejecución está considerado para 1-2 días en área libre y continua. Sujeto a disponibilidad de inventario.';
    await db.collection('cotizaciones').doc('h_12').set(Object.assign({ id: 'h_12', folio: 'HOME-h_12' }, base, { estado: 'pendiente', condPago: ip, condTiempo: viejo }));
  }, [base, IMG['cot-pago']]);
  await p.waitForFunction(() => cotizaciones.some(c => c.id === 'h_12'), null, { timeout: 10000 }).catch(() => {});
  pdf = await pdfDe('h_12');
  ok(pdf.includes('2-3 días en área libre') && !pdf.includes('1-2 días'), 'HOME pendiente con el texto anterior "1-2 días": sale con "2-3 días"');
  // Abrirlas en el editor
  const abrir = id => p.evaluate(id => { _cotConfirmarSalida = () => true; abrirCot(id); }, id).then(() => p.waitForTimeout(900));
  await abrir('h_pend');
  f = await leerForm();
  ok(f['cot-pago'].v === IMG['cot-pago'].replace('60% anticipo y 40%', '70% anticipo y 30%') + '\n\nNota adicional: Nota del costeo' && f['cot-tiempo'].v === IMG['cot-tiempo'], 'Abrir HOME pendiente con textos viejos: el editor muestra las condiciones HOME');
  await p.evaluate(() => guardarCot()); await p.waitForTimeout(1500);
  const g = await p.evaluate(async () => (await db.collection('cotizaciones').doc('h_pend').get({ source: 'server' })).data());
  ok(g.condTiempo === IMG['cot-tiempo'] && /0\.1%/.test(g.condPago), 'Al guardarla quedan las condiciones HOME en Firestore');
  await abrir('h_acep');
  f = await leerForm();
  ok(f['cot-pago'].v === IND_PAGO && f['cot-tiempo'].v === IND_TIEMPO, 'Abrir HOME aceptada: no se cambian sus condiciones');
  await abrir('i_pend');
  f = await leerForm();
  ok(f['cot-pago'].v === IND_PAGO, 'Abrir industrial: sin cambios');
  // Nueva HOME guardada + PDF
  await nueva('home');
  await p.fill('#cot-atencion', 'Sr. A'); await p.fill('#cot-empresa', 'Empresa A'); await p.fill('#cot-proyecto', 'Proyecto A');
  await p.evaluate(() => { _cotPartidas[0].qty = 10; _cotPartidas[0].precio = 100; guardarCot(); }); await p.waitForTimeout(2000);
  const id = await p.evaluate(() => cotActivaId);
  const d = await p.evaluate(async id => (await db.collection('cotizaciones').doc(id).get({ source: 'server' })).data(), id);
  ok(Object.keys(IMG).every(k => d[{ 'cot-precio-cond': 'condPrecioCond', 'cot-pago': 'condPago', 'cot-tiempo': 'condTiempo', 'cot-alcances': 'condAlcances', 'cot-responsabilidad': 'condResponsabilidad', 'cot-garantia': 'condGarantia', 'cot-entrega': 'condEntrega' }[k]] === IMG[k]), 'Nueva HOME guardada en Firestore con las 7 condiciones de la imagen');
  pdf = await pdfDe(id);
  ok(pdf.includes('2-3 días en área libre y continua') && pdf.includes('0.1% del saldo pendiente') && !pdf.includes('0.03%'), 'PDF HOME con las condiciones de la imagen');
  // Desde Leads HOME
  await p.evaluate(async () => { _cotConfirmarSalida = () => true; _lhLeads.push({ id: 'lead_x', nombre: 'Lead Prueba', servicio: 'Piso estampado', telefono: '6861234567' }); lhCrearCotizacion('lead_x'); });
  await p.waitForTimeout(1200);
  ok(igual(await leerForm(), IMG) && await p.evaluate(() => _cotModalidad) === 'home', 'Cotización desde Leads HOME: condiciones HOME');
  ok(p.errs.length === 0, 'Sin errores JS (' + p.errs.join(' | ') + ')');
  await b.close(); console.log(R.join('\n')); console.log(R.filter(x => x.startsWith('PASS')).length + '/' + R.length + ' PASS');
})().catch(e => { console.error(e); console.log(R.join('\n')); process.exit(1); });
