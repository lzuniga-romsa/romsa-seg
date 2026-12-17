// ═══════════════════════════════════════════════════════════════
// COTIZADOR WEB HOME (página pública /cotiza/)
// El cliente escribe nombre, dirección, WhatsApp y m², y elige el cambio
// que quiere para su piso. Esta función hace, del lado del servidor, lo
// mismo que "Cotización automática" del CRM con reparaciones = no y
// preparación = baja:
//   costeo HOME (receta de 5 elementos) → cotización HOME vinculada →
//   enlace /c/#CÓDIGO → lead en Leads HOME (canal "Cotizador web").
// Los costos y la utilidad nunca salen al navegador: el cliente solo
// recibe lo que imprime la cotización.
//
// El PDF lo arma la página del cliente con el mismo generador del CRM y lo
// manda a cotizadorHomePdf con un token de un solo uso.
//
// Las constantes de la receta son copia de index.html (RECETAS_HOME,
// RECETA_HOME_TRAMOS, RECETA_HOME_REF, COT_CLAUSULAS_*). Si cambian allá,
// hay que cambiarlas aquí; la prueba docs/pruebas/cotizador-web compara
// el resultado de esta función con el de la Cotización automática.
// ═══════════════════════════════════════════════════════════════
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { defineSecret } = require("firebase-functions/params");
const logger = require("firebase-functions/logger");
const crypto = require("crypto");
const { initializeApp, getApps } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getStorage } = require("firebase-admin/storage");

// Mismo motivo que en index.js: la app de admin se inicializa al llamar.
// Se busca la app DEFAULT por nombre: cuando la llamada trae sesión del CRM,
// firebase-functions crea su propia app interna para validar el token, y
// getApps() ya no viene vacío aunque la DEFAULT no exista.
function db() {
  if (!getApps().some((a) => a.name === "[DEFAULT]")) initializeApp();
  return getFirestore();
}

const ZONA = "America/Tijuana";
const ORIGEN = "Cotizador web";
const OPCIONES_CORS = [
  "https://romsaindustrial-obras.com",
  "https://www.romsaindustrial-obras.com",
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/,
];
// Sin "invoker": la organización de Google no permite dar acceso a allUsers
// (Domain restricted sharing). Las 3 funciones se abrieron al público una
// sola vez con Cloud Shell:
//   gcloud run services update <servicio> --region=us-central1 --no-invoker-iam-check
// Un deploy que no pide "invoker" ya no intenta cambiar ese acceso.
// cotizadorHomeCrear también recibe las hojas (accion "hojas") y la agenda
// (accion "agendar"): todo cae en la misma instancia ya encendida.
const OPCIONES = { region: "us-central1", cors: OPCIONES_CORS, maxInstances: 5, memory: "512MiB", cpu: 1 };

// ── Avisos de cotización nueva (correo + WhatsApp) ──
// Correo: cuenta de Google de ROMSA con una "contraseña de aplicación".
// WhatsApp: CallMeBot (gratis, no oficial; la llave se saca desde el
// WhatsApp que recibe los avisos). Un secreto con "-" apaga ese canal.
// Destinatarios: crm_config/cotizador_avisos (se cambian en el CRM).
const AVISO_CORREO_USUARIO = defineSecret("AVISO_CORREO_USUARIO");
const AVISO_CORREO_CLAVE = defineSecret("AVISO_CORREO_CLAVE");
const CALLMEBOT_APIKEY = defineSecret("CALLMEBOT_APIKEY");
const AVISO_WA_DEFAULT = "6863513988";
const OPCIONES_CREAR = Object.assign({}, OPCIONES, { secrets: [AVISO_CORREO_USUARIO, AVISO_CORREO_CLAVE, CALLMEBOT_APIKEY] });

// ── Receta (copia de index.html) ──
const RECETA_HOME_TRAMOS = [
  { hasta: 19,  utilMO: 100, utilMat: 100, consumibles: 500,  supervisorDias: 1 },
  { hasta: 40,  utilMO: 100, utilMat: 80,  consumibles: 800,  supervisorDias: 2 },
  { hasta: 80,  utilMO: 100, utilMat: 70,  consumibles: 800,  supervisorDias: 2 },
  { hasta: 149, utilMO: 100, utilMat: 50,  consumibles: 1000, supervisorDias: 3 },
];
const RECETA_HOME_M2_POR_GALON = 25;
const RECETA_HOME_SUPERVISOR_DIA = 1000;
const RECETA_HOME_REF = {
  mo:        { nombre: "POLIURETANO 2 MANOS - PISO ESTAMPADO", costo: 135, precio: 270 },
  diluyente: { nombre: "DILUYENTE ESTANDAR GALON", costo: 324 },
};
const RECETAS_HOME = {
  "Renovación de piso estampado - Brillo": { easy: { nombre: "EASY CLEAR GALON", costo: 1204 },
    cot: { titulo: "Renovación de Piso Estampado - Brillo",
           desc: "Renovación de piso estampado - Aplicación de 2 capas de poliuretano alifático transparente, resistente a rayos UV y exteriores.\n\n* Incluye preparación de superficie, limpieza y todo lo necesario para su correcta ejecución." } },
  "Renovación de piso estampado - Color": { easy: { nombre: "EASY COLOR GALON", costo: 1204 },
    cot: { titulo: "Renovación de Piso Estampado - Color de elección",
           desc: "Renovación de piso estampado - Aplicación de 2 capas de poliuretano alifático pigmentado, resistente a rayos UV y exteriores.\n\n* Incluye preparación de superficie, limpieza y todo lo necesario para su correcta ejecución." } },
  "Sistema Grind and Seal - Brillo": { easy: { nombre: "EASY CLEAR GALON", costo: 1204 },
    cot: { titulo: "Sistema Grind and Seal - Brillo",
           desc: "Aplicación de poliuretano transparente a 2 capas; resistente a rayos UV y exterior.\n\n- Incluye preparación de superficie, limpieza y todo lo necesario para su correcta ejecución." } },
  "Renovación de brillo - Poliuretano clear": { easy: { nombre: "EASY CLEAR GALON", costo: 1204 },
    cot: { titulo: "Renovación de brillo - Poliuretano clear",
           desc: "Aplicación de poliuretano transparente a 2 capas; resistente a rayos UV y exterior.\n\n- Incluye preparación de superficie, limpieza y todo lo necesario para su correcta ejecución." } },
};
const RECETA_ROLES = ["mo", "easy", "diluyente", "consumibles", "supervisor"];

// Opciones de la página pública → sistema de la receta y servicio del lead
const OPCIONES_WEB = {
  "brillo":           { sistema: "Renovación de brillo - Poliuretano clear", servicioLead: "Piso estampado" },
  "color":            { sistema: "Renovación de piso estampado - Color",     servicioLead: "Piso estampado" },
  "estampado-brillo": { sistema: "Renovación de piso estampado - Brillo",    servicioLead: "Piso estampado" },
  "grind-seal":       { sistema: "Sistema Grind and Seal - Brillo",          servicioLead: "Grind and Seal / Poliuretano" },
};

// Condiciones generales HOME (COT_CLAUSULAS_STD + COT_CLAUSULAS_HOME_TEXTO;
// Forma de pago = la que arma el anticipo de 60% del costeo)
const CONDICIONES_HOME = {
  condPrecioCond: "El precio de la cotización está contemplado como paquete y cualquier modificación podría afectar el precio final.",
  condPago: "El esquema de pago será 60% anticipo y 40% contra entrega de área finalizada. Los pagos deberán realizarse en las fechas estipuladas. En caso de retraso en el pago por parte del cliente, se generará un cargo moratorio equivalente al 0.1% del saldo pendiente por cada día natural de atraso.",
  condTiempo: "El tiempo de ejecución está considerado para 2-3 días en área libre y continua. Sujeto a disponibilidad de inventario.",
  condAlcances: "La propuesta se formula con base en la información proporcionada por el cliente y en las condiciones visibles del área al momento de la visita técnica. Cualquier condición no prevista, defecto oculto en la losa o requerimiento adicional (humedad ascendente, contaminantes químicos, variaciones en el sustrato, etc.) no está contemplado y será cotizado como trabajo adicional. El cliente deberá asegurar que las áreas estén libres de obstrucciones, humedad excesiva, filtraciones, aceites, grasas u otros contaminantes antes de la aplicación.",
  condResponsabilidad: "Nuestra responsabilidad se limita estrictamente al área aplicada bajo contrato y hasta por el monto total del valor de la obra. ROMSA Industrial no se hace responsable por fallas derivadas de: deficiencias estructurales de la losa, humedad ascendente no declarada, contaminación química del sustrato, movimientos sísmicos, sobrecargas no previstas, o mantenimiento inadecuado por parte del cliente.",
  condGarantia: "ROMSA Industrial otorga garantía por un periodo de doce (12) meses a partir de la fecha de entrega formal del área, que cubre exclusivamente defectos de aplicación atribuibles a ROMSA Industrial, bajo las siguientes condiciones: (a) El cliente debe dar aviso por escrito dentro de los 30 días naturales posteriores a la detección del defecto. (b) La garantía queda sin efecto en caso de: humedad ascendente, fallas en la losa base, uso inadecuado del recubrimiento, modificaciones realizadas por terceros, o falta de mantenimiento. (c) La garantía no aplica sobre áreas donde el cliente no haya cumplido con las condiciones previas de preparación.",
  condEntrega: "Al término de los trabajos, se realizará una entrega formal del área aplicada junto con la factura final. La recepción por parte del cliente confirmará la aceptación de los trabajos realizados.",
};
const NOTA_WEB = "Precio sujeto a confirmación en visita técnica (reparaciones o preparación especial)";
function notaAprox(txt, m2) {
  return "Medida aproximada (" + txt + ", " + m2 + " m²). Precio sujeto a confirmación en visita técnica (medidas, reparaciones o preparación especial)";
}
const IVA_HOME = 0.08;

// Antes / Después (copia de index.html, PR del Antes / Después)
const HOME_AD_FOTOS = ["f01", "f02", "f03", "f04", "f05", "f06", "f07", "f08", "f09", "f10", "f11", "f12", "f13", "f14"];
const HOME_AD_PARES_DEFAULT = [
  { id: "p1", titulo: "Andador de piso estampado", antes: "f01", despues: "f02" },
  { id: "p2", titulo: "Área de pérgola", antes: "f03", despues: "f04" },
  { id: "p3", titulo: "Área de pérgola", antes: "", despues: "f05" },
  { id: "p4", titulo: "Cochera", antes: "f06", despues: "f07" },
  { id: "p5", titulo: "Kiosco", antes: "f09", despues: "f08" },
  { id: "p6", titulo: "Interior · Grind and Seal", antes: "f11", despues: "f10" },
  { id: "p7", titulo: "Fachada", antes: "", despues: "f12" },
];

// Límites contra abuso
// Menos de 10 m²: la página manda al cliente directo a WhatsApp (no se cotiza)
const M2_MIN = 10, M2_MAX = 500;
// "¿No tienes las medidas?": tamaños aproximados (mismos que /cotiza/). La
// cotización sale igual, marcada como aproximada (se confirma en la visita).
const TAMANOS_APROX = {
  cochera1: { m2: 18, txt: "Cochera de 1 auto" },
  cochera2: { m2: 30, txt: "Cochera de 2 autos" },
  patio:    { m2: 40, txt: "Patio o terraza mediana" },
  grande:   { m2: 60, txt: "Patio grande" },
};
// Por IP: las compañías de celular comparten una IP entre muchos clientes,
// por eso no es más estricto
const LIMITE_HORA_IP = 6, LIMITE_DIA_IP = 20, LIMITE_DIA_GLOBAL = 300;
const TOKEN_MIN = 30;                 // minutos para mandar el PDF
const PDF_MAX = 6 * 1024 * 1024;      // bytes
const PAGINAS_MAX = 850000;           // caracteres (cabe en el documento del enlace)
const AGENDA_MAX = 5;                 // solicitudes por enlace

// ── Utilidades ──
const r2 = (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100;
function sinAcentos(n) { return String(n || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase().replace(/\s+/g, " "); }
// Texto que escribe el cliente: sin caracteres de HTML (el CRM y el PDF lo
// pintan en varias pantallas; así no se puede colar código) ni de control
function texto(v, max) {
  return String(v == null ? "" : v)
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/[<>"`\\{}]/g, "").replace(/'/g, "’").replace(/&/g, "y")
    .replace(/\s+/g, " ").trim().slice(0, max);
}
function limpio(o) { return JSON.parse(JSON.stringify(o)); }   // Firestore no acepta undefined
function fechaZona(d) {
  // AAAA-MM-DD en Mexicali (no UTC: de noche toISOString ya da "mañana")
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit" }).format(d || new Date());
}
function sumarDias(iso, n) {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function hash(v) { return crypto.createHash("sha256").update(String(v)).digest("hex"); }
function codigoAzar(n) {
  const abc = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";   // sin 0/O ni 1/I/L
  return Array.from(crypto.randomBytes(n), (b) => abc[b % abc.length]).join("");
}
function ipDe(request) {
  const raw = request.rawRequest || {};
  const xff = String((raw.headers && raw.headers["x-forwarded-for"]) || "").split(",")[0].trim();
  return xff || raw.ip || "sin-ip";
}
function telefonoMx(t) {
  let d = String(t || "").replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("52")) d = d.slice(2);
  if (d.length === 13 && d.startsWith("521")) d = d.slice(3);
  return d.length === 10 ? d : "";
}
// Números inventados (misma regla que /cotiza/): todos iguales o en escalera,
// con 0 o 1 al inicio (ninguna lada de México) o con los 7 finales repetidos
// o en escalera (686 000 0000, 686 123 4567)
function telefonoFalso(t10) {
  if (!/^[2-9]\d{9}$/.test(t10)) return true;
  const esc = "01234567890123456789", inv = "98765432109876543210", fin = t10.slice(3);
  const rep = (s, p) => { for (let i = p; i < s.length; i++) if (s[i] !== s[i - p]) return false; return true; };
  return rep(t10, 1) || rep(t10, 2) || esc.includes(t10) || inv.includes(t10)
    || rep(fin, 1) || esc.includes(fin) || inv.includes(fin);
}
const MSG_TEL_FALSO = "Revisa tu WhatsApp: ese número no parece real. Ahí te damos seguimiento a tu cotización. Si es correcto, escríbenos al 686 175 4812.";

// ── Receta (misma lógica que _recetaLinea / _cotAutoSistema) ──
function tramo(m2) {
  const t = RECETA_HOME_TRAMOS.find((x) => (m2 || 0) <= x.hasta);
  return t ? Object.assign({ fuera: false }, t) : Object.assign({ fuera: true }, RECETA_HOME_TRAMOS[RECETA_HOME_TRAMOS.length - 1]);
}
function objetivo(rol, m2, costo) {
  const t = tramo(m2);
  if (rol === "mo")          return { cantidad: m2 || 0, costoUnit: costo, utilPct: t.utilMO };
  if (rol === "easy")        return { cantidad: Math.max(1, Math.ceil((m2 || 0) / RECETA_HOME_M2_POR_GALON)), costoUnit: costo, utilPct: t.utilMat };
  if (rol === "diluyente")   return { cantidad: 1, costoUnit: costo, utilPct: t.utilMat };
  if (rol === "consumibles") return { cantidad: 1, costoUnit: t.consumibles, utilPct: 0 };
  return { cantidad: t.supervisorDias, costoUnit: RECETA_HOME_SUPERVISOR_DIA, utilPct: 0 };
}
function enCatalogo(lista, nombre) {
  const k = sinAcentos(nombre);
  return (lista || []).find((x) => sinAcentos(x.nombre) === k) || null;
}
function lineaReceta(rol, sistema, m2, cat, ahora) {
  const receta = RECETAS_HOME[sistema];
  let p;
  if (rol === "mo") {
    const mo = enCatalogo(cat.mo, RECETA_HOME_REF.mo.nombre);
    p = { tipo: "mo", moId: mo ? mo.id : undefined, descripcion: mo ? mo.nombre : RECETA_HOME_REF.mo.nombre,
          costoUnit: RECETA_HOME_REF.mo.costo, unidad: (mo && mo.unidad) || "m²", autoCalc: false };
  } else if (rol === "easy" || rol === "diluyente") {
    const ref = rol === "easy" ? receta.easy : RECETA_HOME_REF.diluyente;
    const mat = enCatalogo(cat.materiales, ref.nombre);
    p = { tipo: "material", matId: mat ? mat.id : "receta_" + rol + "_" + ahora, rendIdx: -1, rendNota: "",
          descripcion: mat ? mat.nombre : ref.nombre, costoUnit: mat ? (mat.precio || 0) : ref.costo,
          presentacion: (mat && mat.presentacion) || "galón", autoCalc: false };
    if (!mat) p.custom = true;
  } else if (rol === "consumibles") {
    p = { tipo: "indirecto", descripcion: "Consumibles" };
  } else {
    p = { tipo: "indirecto", descripcion: "Supervisor de obra" };
  }
  const o = objetivo(rol, m2, p.costoUnit);
  p.cantidad = o.cantidad;
  p.costoUnit = o.costoUnit;
  p.utilPct = o.utilPct;
  p.precioUnit = Math.round(o.costoUnit * (1 + o.utilPct / 100) * 100) / 100;
  p.autoReceta = { sistema, rol };
  p.autoRecetaBase = { cantidad: p.cantidad, costoUnit: p.costoUnit, precioUnit: p.precioUnit, utilPct: p.utilPct, descripcion: p.descripcion };
  return p;
}
function calcSistema(s) {
  let costo = 0, precio = 0;
  (s.partidas || []).forEach((p) => { costo += (p.cantidad || 0) * (p.costoUnit || 0); precio += (p.cantidad || 0) * (p.precioUnit || 0); });
  return { costo, precio, utilidad: precio - costo };
}
function precioMostrado(precio) { return r2((Number(precio) || 0) * (1 + IVA_HOME)); }
function totalesHome(partidas) {
  const sub = r2(partidas.reduce((s, p) => s + (p.qty || 0) * (p.precio || 0), 0));
  const total = r2(partidas.reduce((s, p) => s + r2((p.qty || 0) * precioMostrado(p.precio)), 0));
  return { sub, iva: r2(total - sub), total };
}

// Sistema de costeo + partida de cotización (sin escribir nada)
function calcularCotizacion(sistema, m2, cat, ahora) {
  const s = { id: 1, nombre: sistema, cantidad: m2, unidad: "m²", partidas: [] };
  RECETA_ROLES.forEach((rol) => s.partidas.push(lineaReceta(rol, sistema, m2, cat, ahora)));
  const t = calcSistema(s);
  const precio = m2 > 0 ? Math.round((t.precio / m2) * 100) / 100 : 0;
  Object.assign(s, { syncPrecioUnit: precio, syncPrecioCalcBase: precio, syncAjusteManual: false, syncCantidadBase: m2, syncEnCotizacion: true });
  const receta = RECETAS_HOME[sistema].cot;
  const partida = { servicio: receta.titulo, tituloCustom: "", desc: receta.desc, proc: "", qty: m2, unit: "m²", precio,
                    sistemaId: 1, syncPrecioUnit: precio, syncQty: m2 };
  return { s, t, partida, totales: totalesHome([partida]), fuera: tramo(m2).fuera };
}

// Catálogo (solo nombres, ids y precios de los 3 elementos de la receta);
// se guarda 10 minutos en memoria
let _cat = null, _catTs = 0;
async function catalogo() {
  if (_cat && Date.now() - _catTs < 10 * 60 * 1000) return _cat;
  const [mats, mos] = await Promise.all([
    db().collection("costeo_catalogo_materiales").get(),
    db().collection("costeo_catalogo_mo").get(),
  ]);
  _cat = {
    materiales: mats.docs.map((d) => Object.assign({}, d.data(), { id: d.id })),
    mo: mos.docs.map((d) => Object.assign({}, d.data(), { id: d.id })),
  };
  _catTs = Date.now();
  return _cat;
}

async function antesDespues(sistema) {
  let conf = null;
  try {
    const snap = await db().collection("crm_config").doc("home_antes_despues").get();
    if (snap.exists && Array.isArray(snap.data().pares)) conf = snap.data();
  } catch (e) { logger.warn("[Cotizador web] Antes/Después:", e.message); }
  const pares = conf ? conf.pares : HOME_AD_PARES_DEFAULT;
  const ids = conf ? ((conf.porSistema || {})[sistema] || []) : HOME_AD_PARES_DEFAULT.map((p) => p.id);
  // Galería (assets/home/antes-despues/fNN.jpg) o foto subida desde el CRM
  // (id de cotizador_publico_fotos; la página /c/ la lee de ahí)
  const src = (id) => (HOME_AD_FOTOS.includes(id) ? "assets/home/antes-despues/" + id + ".jpg" : (/^u[a-z0-9]{4,30}$/.test(id || "") ? id : ""));
  return ids.map((id) => pares.find((p) => p.id === id)).filter((p) => p && src(p.despues))
    .map((p) => ({ titulo: p.titulo || "", antes: src(p.antes), despues: src(p.despues) }));
}

// Límite por IP (hora y día) y por día en total
async function revisarLimite(ipHash) {
  const ref = db().collection("cotizador_web_limites").doc(ipHash);
  const hoy = fechaZona();
  const glob = db().collection("cotizador_web_limites").doc("_dia_" + hoy.replace(/-/g, ""));
  await db().runTransaction(async (tx) => {
    const [a, g] = await Promise.all([tx.get(ref), tx.get(glob)]);
    const ahora = Date.now();
    const marcas = ((a.exists && a.data().marcas) || []).filter((t) => ahora - t < 24 * 3600 * 1000);
    const enHora = marcas.filter((t) => ahora - t < 3600 * 1000).length;
    const total = (g.exists && g.data().n) || 0;
    if (enHora >= LIMITE_HORA_IP || marcas.length >= LIMITE_DIA_IP || total >= LIMITE_DIA_GLOBAL) {
      throw new HttpsError("resource-exhausted", "Hiciste varias cotizaciones seguidas. Intenta más tarde o escríbenos por WhatsApp.");
    }
    marcas.push(ahora);
    tx.set(ref, { marcas, ts: ahora });
    tx.set(glob, { n: total + 1, ts: ahora });
  });
}

// Folio HOME-AAAAMMDD-NNN: el siguiente al mayor de hoy en cotizaciones y
// costeos (igual que _generarFolioHome). El costeo toma N y la cotización
// N+1, como en la Cotización automática.
async function siguienteFolio(tx) {
  const prefijo = "HOME-" + fechaZona().replace(/-/g, "") + "-";
  const consulta = (col) => db().collection(col).where("folio", ">=", prefijo).where("folio", "<", prefijo + "");
  const [cots, cos] = await Promise.all([tx.get(consulta("cotizaciones")), tx.get(consulta("costeos"))]);
  let max = 0;
  [cots, cos].forEach((snap) => snap.docs.forEach((d) => {
    const n = parseInt(String(d.data().folio || "").slice(prefijo.length), 10);
    if (!isNaN(n) && n > max) max = n;
  }));
  return (n) => prefijo + String(max + n).padStart(3, "0");
}

// Lead que ya existe con ese teléfono (últimos 10 dígitos, en los formatos en
// que se ha guardado). Primero uno abierto; si no hay, el cerrado más reciente
// (no se crea un duplicado). Entre varios, el de actividad más reciente.
function variantesTel(t) {
  const a = t.slice(0, 3), b = t.slice(3, 6), c = t.slice(6);
  return [t, "52" + t, "521" + t, "+52" + t, "+521" + t, a + " " + b + " " + c, "+52 " + a + " " + b + " " + c, "52 " + a + " " + b + " " + c,
    "+52 1 " + a + " " + b + " " + c, a + "-" + b + "-" + c, "(" + a + ") " + b + "-" + c, "(" + a + ") " + b + " " + c, "+52 (" + a + ") " + b + "-" + c];
}
function actividadDe(l) { return String(l.ultima_actividad_en || (l.fechaContacto ? l.fechaContacto + "T00:00:00" : "") || l.creadoEn || ""); }
async function leadExistente(tel10) {
  const snap = await db().collection("home_leads").where("telefono", "in", variantesTel(tel10)).get();
  const docs = snap.docs.filter((d) => telefonoMx(d.data().telefono) === tel10)
    .sort((x, y) => actividadDe(y.data()).localeCompare(actividadDe(x.data())));
  const abiertos = docs.filter((d) => !["Ganado", "Perdido"].includes(d.data().etapa));
  return abiertos[0] || docs[0] || null;
}
// ── Lead que vuelve a cotizar (mismo teléfono) ──
// Sube en Leads HOME (ultima_actividad_en), cuenta sus cotizaciones y conserva
// lo que ya tenía: fecha de contacto, origen y el interés más alto.
const NIVEL_INTERES = { idea: 1, comparando: 2, lo_comparando: 2, interesado: 3, agendar_visita: 4 };
function cotizacionesPrevias(l) { return Number(l.cotizaciones_count) || (l.cotizacionId || l.totalWeb || l.ultimaCotizacionWeb ? 1 : 0); }
function cambiosReincidente(l, iso, hoy) {
  const c = { ultima_actividad_en: iso, cotizaciones_count: cotizacionesPrevias(l) + 1 };
  if (!l.proximoSeguimiento || l.proximoSeguimiento < hoy) c.proximoSeguimiento = hoy;
  // El interés no baja: el de esta cotización (flujo de 3 pasos) nunca queda por debajo del anterior
  c.interes_nivel_previo = Math.max(Number(l.interes_nivel) || 0, Number(l.interes_nivel_previo) || 0);
  const clave = l.interesWeb && l.interesWeb.clave;
  if (!(NIVEL_INTERES[clave] > 0)) c.interesWeb = { clave: "solo", ts: iso };
  return c;
}
// datosWeb sin interesWeb: al volver a cotizar, el interés lo decide cambiosReincidente
function sinInteres(o) { const c = Object.assign({}, o); delete c.interesWeb; return c; }
function entradaHistorial(iso, folio, trafico, extra) {
  return Object.assign({ tipo: "cotizacion", fecha: iso, folio: folio || "", origen: (trafico && trafico.origenTrafico) || "", usuario: ORIGEN }, extra || {});
}

const ETAPAS = ["Nuevo", "Info enviada", "Visita agendada", "Visita realizada", "Cotización enviada", "En seguimiento", "Ganado", "Perdido"];

// ═══ 1) Crear la cotización ═══
exports.cotizadorHomeCrear = onCall(OPCIONES_CREAR, async (request) => {
  const accion = (request.data || {}).accion;
  if (accion === "ping") { correoTransporte(); return { ok: true }; }   // de paso abre la conexión del correo   // la página la despierta mientras el cliente escribe
  if (accion === "hojas") return guardarHojas(request);
  if (accion === "agendar") return agendar(request);
  if (accion === "ahorano") return ahoraNo(request);
  if (accion === "pequeno") return pequeno(request);
  if (accion === "agendaInvitar") return agendaInvitar(request);
  if (accion === "flujo3") return flujo3Evento(request);
  return crear(request);
});

// De dónde viene el prospecto (parámetros del enlace del anuncio en /cotiza/).
// Campos del lead: origenTrafico (?origen= o ?utm_source=) y utm_campaign.
// No se usa "origen": ese campo ya existe ("web" / "cotizacion") y el CRM
// depende de él.
function textoUtm(v) { return String(v == null ? "" : v).trim().replace(/[^\w\-.+ áéíóúñÁÉÍÓÚÑ]/g, "").slice(0, 60); }
// utm_source, utm_medium y fbclid (flujo de 3 pasos): solo si vienen
function traficoDe(d) {
  const t = { origenTrafico: textoUtm(d.origenTrafico), utm_campaign: textoUtm(d.utmCampaign) };
  const fuente = textoUtm(d.utmSource), medio = textoUtm(d.utmMedium), fbclid = String(d.fbclid == null ? "" : d.fbclid).replace(/[^\w-]/g, "").slice(0, 255);
  if (fuente) t.utm_source = fuente;
  if (medio) t.utm_medium = medio;
  if (fbclid) t.fbclid = fbclid;
  return t;
}
// Flujo de 3 pasos (/cotiza/?flujo=3pasos): solo "color" y "estampado-brillo";
// la colonia es opcional (ya no se pide calle). Mismo cálculo y mismas colecciones.
const FLUJO3_SERVICIO = { "color": "color", "estampado-brillo": "brillo" };
function flujo3De(d) {
  if (d.flujo !== "3pasos") return null;
  const servicio_tipo = FLUJO3_SERVICIO[d.opcion];
  if (!servicio_tipo) throw new HttpsError("invalid-argument", "Elige Color o Brillo.");
  return { flujo: "3pasos", servicio_tipo };
}
// Lead que ya existía: solo se llena si no tenía origen (no se sobreescribe)
function traficoPrevio(l, t) { return !l.origenTrafico && !l.utm_campaign && (t.origenTrafico || t.utm_campaign) ? t : {}; }

async function crear(request) {
  const d = request.data || {};
  if (d.sitio) {   // campo trampa (los bots lo llenan)
    throw new HttpsError("invalid-argument", "No se pudo procesar la solicitud.");
  }
  const opcion = OPCIONES_WEB[d.opcion];
  const nombre = texto(d.nombre, 80);
  const direccion = texto(d.direccion, 160);
  const tel = telefonoMx(d.telefono);
  const m2 = Math.round((parseFloat(String(d.m2 || "").replace(",", ".")) || 0) * 100) / 100;
  const f3 = flujo3De(d);
  const faltan = [];
  if (!opcion) faltan.push("el cambio que quieres");
  if (nombre.length < 2) faltan.push("tu nombre");
  if (!f3 && direccion.length < 4) faltan.push("tu dirección");
  if (!tel) faltan.push("un WhatsApp de 10 dígitos");
  if (!(m2 >= M2_MIN && m2 <= M2_MAX)) faltan.push("los m² (de " + M2_MIN + " a " + M2_MAX + ")");
  if (faltan.length) throw new HttpsError("invalid-argument", "Revisa " + faltan.join(", ") + ".");
  if (telefonoFalso(tel)) throw new HttpsError("invalid-argument", MSG_TEL_FALSO);
  // Tamaño aproximado: solo si los m² son los del tamaño elegido
  const aprox = TAMANOS_APROX[d.aprox] && TAMANOS_APROX[d.aprox].m2 === m2 ? TAMANOS_APROX[d.aprox].txt : "";

  const ipHash = hash("cotizador|" + ipDe(request)).slice(0, 32);
  // En paralelo: límite, catálogo, antes / después y lead con ese teléfono
  const [, cat, ad, leadPrevio] = await Promise.all([revisarLimite(ipHash), catalogo(), antesDespues(opcion.sistema), leadExistente(tel)]);

  const ahora = Date.now();
  const iso = new Date(ahora).toISOString();
  const hoy = fechaZona();
  const c = calcularCotizacion(opcion.sistema, m2, cat, ahora);
  const titulo = RECETAS_HOME[opcion.sistema].cot.titulo;
  const proyecto = titulo + " — " + (direccion || nombre);

  const cotId = ahora + "_" + codigoAzar(5).toLowerCase();
  const costeoId = "cos_" + ahora;
  const token = crypto.randomBytes(24).toString("base64url");
  const cotAuto = { sistema: opcion.sistema, m2, reparacion: "no", preparacion: "baja", direccion, tel, origen: "web" };
  if (aprox) cotAuto.medidaAprox = aprox;
  const promociones = d.promociones === true;
  const trafico = traficoDe(d);
  // Datos del prospecto en su lead (tabla de Leads HOME y exportación)
  const datosWeb = { m2, sistemaWeb: titulo, totalWeb: c.totales.total, ultimaCotizacionWeb: hoy, medidaAprox: aprox,
                    interesWeb: { clave: "solo", ts: iso } };   // Leads HOME: "Solo cotizó" hasta que responda en /c/

  const res = await db().runTransaction(async (tx) => {
    const folioDe = await siguienteFolio(tx);
    const folioCosteo = folioDe(1), folio = folioDe(2);
    const codigo = folio + "-" + codigoAzar(4);
    const leadRef = leadPrevio ? leadPrevio.ref : db().collection("home_leads").doc();

    const costeo = {
      id: costeoId, folio: folioCosteo, modalidad: "home", proyecto, cliente: nombre, prefijo: "", fecha: hoy, atencion: nombre,
      sistemas: [c.s], estado: "borrador", ts: ahora, creadoPor: ORIGEN,
      anticipo: { pct: 60, nota: "", monto: c.t.precio * 0.6, saldo: c.t.precio - c.t.precio * 0.6 },
      costoTotal: c.t.costo, precioTotal: c.t.precio, utilidadTotal: c.t.utilidad,
      cotAuto: Object.assign({}, cotAuto, { cotizacionId: cotId, folioCotizacion: folio }),
      folioCotizacionGenerada: folio, cotizacionIdGenerada: cotId, origen: "web", leadId: leadRef.id,
    };
    const cot = {
      id: cotId, ts: ahora, folio, modalidad: "home", proyecto, atencion: nombre, empresa: nombre, fecha: hoy,
      ciudad: "Mexicali, Baja California", email: "", tel, rfc: "", nota: aprox ? notaAprox(aprox, m2) : NOTA_WEB,
      romsaTel: "686 175 4812", romsaEmail: "ventas@romsaindustrial.com", romsaWeb: "www.romsaindustrial.com", vigencia: "15",
      ...CONDICIONES_HOME,
      clausulasEliminadas: [], clausulasSaltos: [], clausulasCustom: [],
      partidas: [c.partida],
      subtotal: c.totales.sub, iva: c.totales.iva, granTotal: c.totales.total, ivaIncluido: true, ivaTasa: IVA_HOME,
      estado: "pendiente", fechaRespuesta: "", motivoRechazo: "",
      proyectoDesdeCosteo: proyecto, clienteId: "",
      fechaInicioEst: "", fechaFinEst: "", fechaInicioReal: "", fechaFinReal: "", cuadrillaId: "", responsable: "",
      costoEstimado: 0, costoReal: 0, notasSeguimiento: [], documentos: [],
      creadoPorUid: "", creadoPor: ORIGEN, editadoPorUid: "", editadoPor: ORIGEN,
      costeoIdOrigen: costeoId, folioCosteoOrigen: folioCosteo,
      cotAuto, direccionCliente: direccion, origen: "web", leadId: leadRef.id, ...(f3 || {}),
      enlaceCodigo: codigo, enlaceCliente: "https://romsaindustrial-obras.com/c/#" + codigo,
    };
    const enlace = {
      url: "", folio, titulo, m2, total: c.totales.total, cliente: nombre, direccion, paginas: [], antesDespues: ad,
      cotizacionId: cotId, ts: ahora, creadoPor: ORIGEN, origen: "web", medidaAprox: aprox,
    };
    const notaLead = hoy + " · " + ORIGEN + ": " + folio + " · " + titulo + " · " + m2 + " m²" + (aprox ? " (aprox.: " + aprox + ")" : "") + " · $" + c.totales.total.toLocaleString("es-MX", { minimumFractionDigits: 2 })
      + (c.fuera ? " · ⚠️ más de 149 m²: revisar el costeo" : "");
    let lead;
    const hCot = entradaHistorial(iso, folio, trafico, { m2, total: c.totales.total, servicio: titulo });
    if (leadPrevio) {
      // Volvió a cotizar: se actualiza su lead (sin duplicar). Fecha de contacto y origen originales no cambian;
      // el origen de esta visita queda en el historial.
      const l = (await tx.get(leadRef)).data() || leadPrevio.data();
      lead = { cotizacionId: cotId, cotizacionFolio: folio, actualizadoEn: iso, notas: (l.notas ? l.notas + "\n" : "") + "🔁 Volvió a cotizar · " + notaLead,
               ...sinInteres(datosWeb), servicio: opcion.servicioLead, ...cambiosReincidente(l, iso, hoy), ...traficoPrevio(l, trafico), ...(f3 || {}) };
      if (!l.promociones && promociones) lead.promociones = true;   // un "sí" no se quita con otra cotización
      if (!l.direccion) lead.direccion = direccion;
      const entradas = [hCot];
      if (l.etapa === "Perdido" || ETAPAS.indexOf(l.etapa) < ETAPAS.indexOf("Cotización enviada")) {
        lead.etapa = "Cotización enviada";   // un perdido que vuelve a cotizar se reabre (un Ganado no cambia de etapa)
        entradas.unshift({ etapa: "Cotización enviada", fecha: iso, usuario: ORIGEN });
      }
      lead.historial = FieldValue.arrayUnion(...entradas);
      leadPrevio.vuelta = lead.cotizaciones_count;
      tx.set(leadRef, lead, { merge: true });
    } else {
      lead = {
        nombre, telefono: tel, canal: ORIGEN, servicio: opcion.servicioLead, direccion, notas: notaLead, fechaContacto: hoy,
        etapa: "Cotización enviada", fechaVisita: "", proximoSeguimiento: hoy, cotizacionId: cotId, cotizacionFolio: folio, motivoPerdida: "",
        historial: [{ etapa: "Cotización enviada", fecha: iso, usuario: ORIGEN }, hCot],
        creadoPor: ORIGEN, creadoPorUid: "", creadoEn: iso, actualizadoEn: iso, origen: "web",
        ultima_actividad_en: iso, cotizaciones_count: 1,
        promociones, ...datosWeb, ...trafico, ...(f3 || {}),
      };
      tx.set(leadRef, lead);
    }
    tx.set(db().collection("costeos").doc(costeoId), limpio(costeo));
    tx.set(db().collection("cotizaciones").doc(cotId), limpio(cot));
    tx.set(db().collection("enlaces_cotizacion").doc(codigo), limpio(enlace));
    // Privado (sin regla de lectura pública): token del PDF y vínculos
    tx.set(db().collection("cotizador_web").doc(codigo), {
      tokenHash: hash(token), expira: ahora + TOKEN_MIN * 60 * 1000, pdfSubido: false, agendas: 0,
      cotizacionId: cotId, costeoId, leadId: leadRef.id, folio, ipHash, ts: ahora,
    });
    return { codigo, cot };
  });

  logger.info("[Cotizador web] Cotización creada", { folio: res.cot.folio, sistema: opcion.sistema, m2 });
  // Aviso a ROMSA (correo + WhatsApp). Máximo 4 s: si tarda más, la
  // cotización sigue y el error queda anotado en cotizador_web/{código}.
  await Promise.race([
    avisar({ codigo: res.codigo, cot: res.cot, nombre, tel, direccion: direccion || "(no la dio)", titulo, m2, aprox, total: c.totales.total, fuera: c.fuera, leadPrevio: !!leadPrevio, vuelta: leadPrevio ? leadPrevio.vuelta : 0 }),
    new Promise((r) => setTimeout(r, 4000)),
  ]).catch((e) => logger.warn("[Cotizador web] Aviso:", e.message));
  // Lo que necesita el generador de PDF (lo mismo que imprime la cotización)
  const cotPdf = Object.assign({}, res.cot);
  ["costeoIdOrigen", "folioCosteoOrigen", "leadId", "cotAuto", "creadoPorUid", "editadoPorUid", "notasSeguimiento", "documentos", "costoEstimado", "costoReal"]
    .forEach((k) => delete cotPdf[k]);
  return { codigo: res.codigo, token, cot: cotPdf };
}

// ── Avisos ──
function secreto(s) {
  try { const v = String(s.value() || "").trim(); return v && v !== "-" ? v : ""; } catch (e) { return ""; }
}
let _transporte = null;
function correoTransporte() {
  const usuario = secreto(AVISO_CORREO_USUARIO), clave = secreto(AVISO_CORREO_CLAVE).replace(/\s+/g, "");
  if (!usuario || !clave || process.env.AVISO_PRUEBA_DIR) return null;
  if (!_transporte) {
    const nodemailer = require("nodemailer");
    // pool: la conexión queda abierta (el "ping" la abre mientras el cliente escribe)
    _transporte = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, pool: true, maxConnections: 1, auth: { user: usuario, pass: clave } });
    _transporte.verify().catch((e) => { logger.warn("[Aviso] Correo:", e.message); _transporte = null; });
  }
  return _transporte;
}
async function configAvisos() {
  try {
    const s = await db().collection("crm_config").doc("cotizador_avisos").get();
    return s.exists ? s.data() : {};
  } catch (e) { return {}; }
}
function peso(n) { return "$" + Number(n || 0).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function escHtml(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
async function avisar(d) {
  const conf = await configAvisos();
  const enlace = "https://romsaindustrial-obras.com/c/#" + d.codigo;
  const telBonito = d.tel.slice(0, 3) + " " + d.tel.slice(3, 6) + " " + d.tel.slice(6);
  const lineas = [
    (d.leadPrevio ? "🔁 Volvió a cotizar · 🏠 Cotización web " : "🏠 Nueva cotización web ") + d.cot.folio,
    d.titulo + " · " + d.m2 + " m²" + (d.aprox ? " (aprox.: " + d.aprox + ")" : "") + " · " + peso(d.total),
    "Cliente: " + d.nombre,
    "WhatsApp: " + telBonito + " (wa.me/52" + d.tel + ")",
    "Dirección: " + d.direccion,
    d.fuera ? "⚠️ Más de 149 m²: revisar el costeo" : "",
    d.leadPrevio ? "🔁 Volvió a cotizar" + (d.vuelta ? " (" + d.vuelta + " cotizaciones)" : "") + " · Ya estaba en Leads HOME (se actualizó su lead)" : "Lead nuevo en Leads HOME",
    "Ver cotización: " + enlace,
  ].filter(Boolean);
  const texto = lineas.join("\n");
  const asunto = (d.leadPrevio ? "🔁 Volvió a cotizar · " : "") + "🏠 Cotización web " + d.cot.folio + " · " + d.nombre + " · " + peso(d.total);
  const html = '<div style="font-family:Arial,sans-serif;font-size:15px;color:#1B2430;max-width:560px;">'
    + '<div style="background:#0B1F3A;color:#fff;padding:16px 18px;border-radius:12px 12px 0 0;"><b style="font-size:17px;">' + (d.leadPrevio ? "🔁 Volvió a cotizar" : "Nueva cotización web") + '</b><br><span style="opacity:.8;">' + escHtml(d.cot.folio) + "</span></div>"
    + '<div style="border:1px solid #E3E8EF;border-top:0;padding:16px 18px;border-radius:0 0 12px 12px;">'
    + '<p style="margin:0 0 6px;font-size:13px;color:#5B6672;">' + escHtml(d.titulo) + " · " + d.m2 + " m²" + (d.aprox ? " <b>(medida aproximada: " + escHtml(d.aprox) + ")</b>" : "") + "</p>"
    + '<p style="margin:0 0 14px;font-size:24px;font-weight:bold;color:#0B1F3A;">' + peso(d.total) + "</p>"
    + "<p style=\"margin:0 0 4px;\"><b>Cliente:</b> " + escHtml(d.nombre) + "</p>"
    + "<p style=\"margin:0 0 4px;\"><b>WhatsApp:</b> " + escHtml(telBonito) + "</p>"
    + "<p style=\"margin:0 0 12px;\"><b>Dirección:</b> " + escHtml(d.direccion) + "</p>"
    + (d.fuera ? '<p style="margin:0 0 12px;color:#92400E;">⚠️ Más de 149 m²: revisar el costeo.</p>' : "")
    + '<p style="margin:0 0 12px;color:#5B6672;font-size:13px;">' + (d.leadPrevio ? "<b>🔁 Volvió a cotizar" + (d.vuelta ? " (" + d.vuelta + " cotizaciones)" : "") + ".</b> Ya estaba en Leads HOME (se actualizó su lead)." : "Lead nuevo en Leads HOME.") + "</p>"
    + '<a href="https://wa.me/52' + d.tel + '" style="display:inline-block;background:#1DA851;color:#fff;text-decoration:none;font-weight:bold;padding:11px 16px;border-radius:10px;margin:0 8px 8px 0;">Escribirle por WhatsApp</a>'
    + '<a href="' + enlace + '" style="display:inline-block;background:#0B1F3A;color:#fff;text-decoration:none;font-weight:bold;padding:11px 16px;border-radius:10px;margin:0 0 8px;">Ver su cotización</a>'
    + "</div></div>";
  const resultado = await enviarAviso({ asunto, texto, html, archivo: d.cot.folio, conf });
  await db().collection("cotizador_web").doc(d.codigo).set({ aviso: Object.assign({ ts: Date.now() }, resultado) }, { merge: true }).catch(() => {});
  return resultado;
}
// Manda un aviso por correo y WhatsApp a ROMSA. archivo: nombre para la prueba.
async function enviarAviso({ asunto, texto, html, archivo, conf }) {
  conf = conf || await configAvisos();
  const tareas = [];
  const resultado = {};
  const usuario = secreto(AVISO_CORREO_USUARIO);
  const para = (Array.isArray(conf.correos) && conf.correos.length ? conf.correos : [usuario]).filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x || ""));
  if (para.length && usuario) {
    if (process.env.AVISO_PRUEBA_DIR) {
      tareas.push(Promise.resolve().then(() => { require("fs").writeFileSync(require("path").join(process.env.AVISO_PRUEBA_DIR, "correo-" + archivo + ".json"), JSON.stringify({ de: usuario, para, asunto, texto, html })); resultado.correo = "ok"; }));
    } else {
      const t = correoTransporte();
      if (t) tareas.push(t.sendMail({ from: '"HOME by ROMSA · Cotizador web" <' + usuario + ">", to: para.join(", "), subject: asunto, text: texto, html })
        .then(() => { resultado.correo = "ok"; }).catch((e) => { resultado.correo = "error: " + e.message; _transporte = null; }));
    }
  }

  // WhatsApp (CallMeBot)
  const wa = String(conf.whatsapp || AVISO_WA_DEFAULT).replace(/\D/g, "").slice(-10);
  if (secreto(CALLMEBOT_APIKEY) && wa.length === 10) tareas.push(enviarWhatsApp(wa, texto, archivo).then((r) => { resultado.whatsapp = r; }));
  await Promise.all(tareas);
  if (Object.values(resultado).some((v) => v !== "ok")) logger.warn("[Aviso] Resultado:", resultado);
  return resultado;
}
// WhatsApp por CallMeBot al número dueño de la llave (CALLMEBOT_APIKEY).
// Regresa "ok" o el error. archivo: nombre para la prueba.
async function enviarWhatsApp(wa, texto, archivo, espera) {
  const apikey = secreto(CALLMEBOT_APIKEY);
  wa = String(wa || "").replace(/\D/g, "").slice(-10);
  if (!apikey || wa.length !== 10) return "sin configurar";
  if (process.env.AVISO_PRUEBA_DIR) {
    require("fs").writeFileSync(require("path").join(process.env.AVISO_PRUEBA_DIR, "whatsapp-" + archivo + ".json"), JSON.stringify({ wa, texto }));
    return "ok";
  }
  // México: se prueba +52 y, si CallMeBot no lo acepta, +521 (formato anterior de WhatsApp)
  const url = (pre) => "https://api.callmebot.com/whatsapp.php?phone=%2B" + pre + wa + "&text=" + encodeURIComponent(texto) + "&apikey=" + encodeURIComponent(apikey);
  const enviar = (pre) => fetch(url(pre), { signal: AbortSignal.timeout(espera || 3800) }).then(async (r) => {
    const cuerpo = (await r.text()).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    return { ok: r.ok && /queued|sent|enviad/i.test(cuerpo), cuerpo: r.status + ": " + cuerpo.slice(0, 120) };
  });
  try {
    let r = await enviar("52");
    if (!r.ok) r = await enviar("521");
    return r.ok ? "ok" : "error " + r.cuerpo;
  } catch (e) { return "error: " + e.message; }
}
function avisoCorto(titulo, filas, pie) {
  return '<div style="font-family:Arial,sans-serif;font-size:15px;color:#1B2430;max-width:560px;">'
    + '<div style="background:#0B1F3A;color:#fff;padding:14px 18px;border-radius:12px 12px 0 0;"><b>' + escHtml(titulo) + "</b></div>"
    + '<div style="border:1px solid #E3E8EF;border-top:0;padding:14px 18px;border-radius:0 0 12px 12px;">'
    + filas.map((f) => '<p style="margin:0 0 6px;">' + f + "</p>").join("") + (pie || "") + "</div></div>";
}
const AVISO_TIEMPO = (p) => Promise.race([p, new Promise((r) => setTimeout(r, 4000))]).catch((e) => logger.warn("[Aviso]", e.message));

// ═══ "Ahora no, gracias": por qué no avanza (queda en su lead) ═══
const MOTIVOS = {
  despues: "Es para más adelante",
  presupuesto: "Está fuera de su presupuesto",
  comparando: "Está comparando precios",
  idea: "Solo quería una idea del costo",
};
const CUANDO = { "1m": "le escribimos en 1 mes", "3m": "le escribimos en 3 meses", yo: "él / ella nos busca" };
// Días para el próximo seguimiento (null = sin seguimiento: "Yo los busco")
function diasSeguimiento(motivo, cuando) {
  if (motivo === "despues") return cuando === "1m" ? 30 : (cuando === "3m" ? 90 : null);
  return { presupuesto: 7, comparando: 3, idea: 15 }[motivo];
}
// ═══ Flujo de 3 pasos, paso 4: interés, WhatsApp y "Por ahora no" ═══
// Se actualiza el lead de esa cotización (merge, no un documento nuevo).
// interes_nivel → interesWeb.clave (columna "Interés" de Leads HOME).
const FLUJO3_INTERES = {
  1: { clave: "idea", txt: "Solo una idea" },
  2: { clave: "lo_comparando", txt: "Lo estoy comparando" },
  3: { clave: "interesado", txt: "Me interesa" },
  4: { clave: "agendar_visita", txt: "Quiero agendar visita" },
};
const FLUJO3_MAX_EVENTOS = 60;
async function flujo3Evento(request) {
  const d = request.data || {};
  const codigo = String(d.codigo || "");
  const evento = ["interes", "whatsapp", "rechazo"].indexOf(d.evento) >= 0 ? d.evento : "";
  const nivel = Number(d.nivel);
  if (!/^[A-Z0-9-]{6,40}$/.test(codigo) || !evento || (evento !== "rechazo" && !FLUJO3_INTERES[nivel])) {
    throw new HttpsError("invalid-argument", "Datos incompletos.");
  }
  const privRef = db().collection("cotizador_web").doc(codigo);
  const iso = new Date().toISOString(), hoy = fechaZona();
  await db().runTransaction(async (tx) => {
    const priv = await tx.get(privRef);
    if (!priv.exists) throw new HttpsError("not-found", "No existe esa cotización.");
    const p = priv.data();
    if ((p.flujo3Eventos || 0) >= FLUJO3_MAX_EVENTOS) throw new HttpsError("resource-exhausted", "Ya recibimos tu respuesta.");
    const leadRef = p.leadId ? db().collection("home_leads").doc(p.leadId) : null;
    const lead = leadRef ? await tx.get(leadRef) : null;
    if (lead && lead.exists) {
      const l = lead.data();
      const nota = (t) => (l.notas ? l.notas + "\n" : "") + hoy + " · " + ORIGEN + " (" + p.folio + "): " + t;
      const cambio = { actualizadoEn: iso };
      // Si volvió a cotizar, el interés no baja del que tenía antes (interes_nivel_previo)
      const nivelLead = Math.max(nivel, Number(l.interes_nivel_previo) || 0);
      if (evento !== "rechazo") Object.assign(cambio, { interes_nivel: nivelLead, interesWeb: { clave: FLUJO3_INTERES[nivelLead].clave, ts: iso } });
      if (evento === "whatsapp") {
        Object.assign(cambio, { whatsapp_tocado: true, whatsapp_tocado_en: iso, proximoSeguimiento: hoy,
          notas: nota("Tocó «Sí, me interesa mi presupuesto» (se abrió WhatsApp) · interés: " + FLUJO3_INTERES[nivel].txt) });
      }
      if (evento === "rechazo") {
        Object.assign(cambio, { rechazo_cotizacion: true, rechazo_cotizacion_en: iso, interesWeb: { clave: "despues", ts: iso },
          notas: nota("Tocó «Por ahora no, gracias»") });
      }
      tx.set(leadRef, cambio, { merge: true });
    }
    tx.set(privRef, { flujo3Eventos: (p.flujo3Eventos || 0) + 1, flujo3Ultimo: { evento, nivel: evento === "rechazo" ? null : nivel, ts: iso } }, { merge: true });
  });
  return { ok: true };
}

// ═══ Respuestas del cliente en /c/ (Apartar mi fecha / Ahora no) ═══
// Las cotizaciones del cotizador web ya tienen cotizador_web/{código}. Las
// automáticas generadas desde el CRM no: se arma con lo que dice el enlace
// (cotizacionId) → la cotización (folio, teléfono) → el lead (el que tiene
// ligada esa cotización o, si no, uno abierto con el mismo teléfono).
async function privadoDe(codigo) {
  const ref = db().collection("cotizador_web").doc(codigo);
  if ((await ref.get()).exists) return ref;
  const en = await db().collection("enlaces_cotizacion").doc(codigo).get();
  const cotId = en.exists ? String(en.data().cotizacionId || "") : "";
  if (!cotId) throw new HttpsError("not-found", "No existe esa cotización.");
  const cot = await db().collection("cotizaciones").doc(cotId).get();
  if (!cot.exists) throw new HttpsError("not-found", "No existe esa cotización.");
  const c = cot.data();
  let lead = null;
  const ligado = await db().collection("home_leads").where("cotizacionId", "==", cotId).limit(1).get();
  if (!ligado.empty) lead = ligado.docs[0];
  else if (telefonoMx(c.tel)) lead = await leadExistente(telefonoMx(c.tel));
  try {
    await ref.create({
      origen: "crm", folio: c.folio || en.data().folio || "", cotizacionId: cotId,
      leadId: lead ? lead.id : "", agendas: 0, ahoraNo: 0, creadoEn: new Date().toISOString(),
    });
  } catch (e) {
    if (e.code !== 6) throw e;   // ALREADY_EXISTS: otra solicitud lo creó al mismo tiempo
  }
  return ref;
}

// Nota en "Notas de seguimiento" de la cotización (mismo formato que el CRM).
// clave: una sola nota por tipo (si el cliente cambia de opción, se reemplaza).
function notaCotizacion(cotSnap, texto, clave) {
  const previas = Array.isArray((cotSnap.data() || {}).notasSeguimiento) ? cotSnap.data().notasSeguimiento : [];
  const ts = Date.now();
  const id = clave ? "cw_" + clave : ts + "_" + Math.random().toString(36).slice(2, 6);
  return previas.filter((n) => !n || n.id !== id).concat({ id, ts, autor: ORIGEN, texto });
}

async function ahoraNo(request) {
  const d = request.data || {};
  const codigo = String(d.codigo || "");
  if (!/^[A-Z0-9-]{6,40}$/.test(codigo)) throw new HttpsError("invalid-argument", "Datos incompletos.");
  const motivo = MOTIVOS[d.motivo] ? d.motivo : "";
  const cuando = motivo === "despues" && CUANDO[d.cuando] ? d.cuando : "";
  if (!motivo || (motivo === "despues" && !cuando)) throw new HttpsError("invalid-argument", "Elige una opción.");
  const hoy = fechaZona();
  const iso = new Date().toISOString();
  const dias = diasSeguimiento(motivo, cuando);
  const seguimiento = dias ? sumarDias(hoy, dias) : "";
  const privRef = await privadoDe(codigo);
  const r = await db().runTransaction(async (tx) => {
    const priv = await tx.get(privRef);
    if (!priv.exists) throw new HttpsError("not-found", "No existe esa cotización.");
    const p = priv.data();
    if ((p.ahoraNo || 0) >= AGENDA_MAX) return { folio: p.folio, repetido: true };
    const leadRef = p.leadId ? db().collection("home_leads").doc(p.leadId) : null;
    const cotRef = p.cotizacionId ? db().collection("cotizaciones").doc(p.cotizacionId) : null;
    const [lead, cot] = await Promise.all([leadRef ? tx.get(leadRef) : null, cotRef ? tx.get(cotRef) : null]);
    const txt = MOTIVOS[motivo] + (cuando ? " (" + CUANDO[cuando] + ")" : "");
    if (cot && cot.exists) {
      tx.set(cotRef, { notasSeguimiento: notaCotizacion(cot, "Cliente (enlace): Ahora no — " + txt + (seguimiento ? " · seguimiento " + seguimiento : ""), "ahorano") }, { merge: true });
    }
    if (lead && lead.exists) {
      const l = lead.data();
      // Una sola línea de "Ahora no" por cotización: si cambia de opción, se reemplaza
      const marca = " · " + ORIGEN + " (" + p.folio + "): Ahora no — ";
      const previas = String(l.notas || "").split("\n").filter((x) => x && x.indexOf(marca) === -1);
      tx.set(leadRef, {
        notas: previas.concat(hoy + marca + txt).join("\n"),
        motivoAhoraNo: txt, motivoAhoraNoClave: motivo, proximoSeguimiento: seguimiento, actualizadoEn: iso,
        interesWeb: { clave: motivo, ts: iso },
      }, { merge: true });
    }
    tx.set(privRef, { ahoraNo: (p.ahoraNo || 0) + 1, ultimoAhoraNo: { motivo, cuando, ts: iso } }, { merge: true });
    return { folio: p.folio, txt };
  });
  // Sin aviso a ROMSA: la respuesta queda en las notas del lead (Leads HOME)
  return { ok: true, seguimiento };
}

// ═══ Menos de 10 m²: no se cotiza, pero el prospecto queda en Leads HOME ═══
async function pequeno(request) {
  const d = request.data || {};
  if (d.sitio) throw new HttpsError("invalid-argument", "No se pudo procesar la solicitud.");
  const opcion = OPCIONES_WEB[d.opcion];
  const nombre = texto(d.nombre, 80), direccion = texto(d.direccion, 160), tel = telefonoMx(d.telefono);
  const m2 = Math.round((parseFloat(String(d.m2 || "").replace(",", ".")) || 0) * 100) / 100;
  const f3 = flujo3De(d);
  if (!opcion || nombre.length < 2 || (!f3 && direccion.length < 4) || !tel || !(m2 > 0 && m2 < M2_MIN)) throw new HttpsError("invalid-argument", "Datos incompletos.");
  if (telefonoFalso(tel)) throw new HttpsError("invalid-argument", MSG_TEL_FALSO);
  const ipHash = hash("cotizador|" + ipDe(request)).slice(0, 32);
  const [, leadPrevio] = await Promise.all([revisarLimite(ipHash), leadExistente(tel)]);
  const hoy = fechaZona(), iso = new Date().toISOString();
  const titulo = RECETAS_HOME[opcion.sistema].cot.titulo;
  const nota = hoy + " · " + ORIGEN + ": pidió cotizar " + titulo + " · " + m2 + " m² (menos de " + M2_MIN + " m²: lo atiende un asesor por WhatsApp)";
  const promociones = d.promociones === true;
  const trafico = traficoDe(d);
  const datosWeb = { m2, sistemaWeb: titulo, totalWeb: null, ultimaCotizacionWeb: hoy, interesWeb: { clave: "pequeno", ts: iso } };
  const hPeq = entradaHistorial(iso, "", trafico, { m2, servicio: titulo, pequeno: true });
  let vuelta = 0;
  if (leadPrevio) {
    const l = leadPrevio.data();
    const cambio = { notas: (l.notas ? l.notas + "\n" : "") + "🔁 Volvió a cotizar · " + nota, actualizadoEn: iso, ...cambiosReincidente(l, iso, hoy) };
    // Si ya tiene una cotización web, se conservan sus datos (m², total…);
    // lo de menos de 10 m² queda en las notas
    if (!l.totalWeb){ Object.assign(cambio, sinInteres(datosWeb)); if (cambio.interesWeb) cambio.interesWeb = datosWeb.interesWeb; }
    if (!l.direccion) cambio.direccion = direccion;
    if (!l.promociones && promociones) cambio.promociones = true;
    Object.assign(cambio, traficoPrevio(l, trafico), f3 || {});
    const entradas = [hPeq];
    if (l.etapa === "Perdido") { cambio.etapa = "Nuevo"; entradas.unshift({ etapa: "Nuevo", fecha: iso, usuario: ORIGEN }); }
    cambio.historial = FieldValue.arrayUnion(...entradas);
    vuelta = cambio.cotizaciones_count;
    await leadPrevio.ref.set(cambio, { merge: true });
  } else {
    await db().collection("home_leads").add({
      nombre, telefono: tel, canal: ORIGEN, servicio: opcion.servicioLead, direccion, notas: nota, fechaContacto: hoy,
      etapa: "Nuevo", fechaVisita: "", proximoSeguimiento: hoy, cotizacionId: "", cotizacionFolio: "", motivoPerdida: "",
      historial: [{ etapa: "Nuevo", fecha: iso, usuario: ORIGEN }, hPeq],
      creadoPor: ORIGEN, creadoPorUid: "", creadoEn: iso, actualizadoEn: iso, origen: "web", ultima_actividad_en: iso, cotizaciones_count: 1,
      promociones, ...datosWeb, ...trafico, ...(f3 || {}),
    });
  }
  const telBonito = tel.slice(0, 3) + " " + tel.slice(3, 6) + " " + tel.slice(6);
  await AVISO_TIEMPO(enviarAviso({
    asunto: (vuelta ? "🔁 Volvió a cotizar · " : "") + "📏 Menos de 10 m² · " + nombre + " · " + m2 + " m²",
    texto: (vuelta ? "🔁 Volvió a cotizar (" + vuelta + " cotizaciones)\n" : "") + "📏 Pidió cotizar menos de 10 m² (lo atiende un asesor)\n" + titulo + " · " + m2 + " m²\nCliente: " + nombre + "\nWhatsApp: " + telBonito + " (wa.me/52" + tel + ")\nDirección: " + (direccion || "(no la dio)"),
    html: avisoCorto((vuelta ? "Volvió a cotizar · " : "") + "Menos de 10 m² · lo atiende un asesor", [escHtml(titulo) + " · <b>" + m2 + " m²</b>", "<b>Cliente:</b> " + escHtml(nombre),
      "<b>WhatsApp:</b> " + escHtml(telBonito), "<b>Dirección:</b> " + escHtml(direccion || "(no la dio)")],
      '<a href="https://wa.me/52' + tel + '" style="display:inline-block;background:#1DA851;color:#fff;text-decoration:none;font-weight:bold;padding:11px 16px;border-radius:10px;margin-top:6px;">Escribirle por WhatsApp</a>'),
    archivo: "pequeno-" + tel,
  }));
  return { ok: true };
}

// ── PDF armado aquí con las hojas (JPEG) que genera la página ──
// La página ya no sube el PDF y además las hojas: sube solo las hojas y con
// ellas se arman el PDF (una hoja = una página A4) y la vista de /c/.
function jpegTam(buf) {
  if (buf[0] !== 0xFF || buf[1] !== 0xD8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xFF) { i++; continue; }
    const m = buf[i + 1];
    if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7)) { i += 2; continue; }
    const largo = buf.readUInt16BE(i + 2);
    if ((m >= 0xC0 && m <= 0xC3) || (m >= 0xC5 && m <= 0xC7) || (m >= 0xC9 && m <= 0xCB) || (m >= 0xCD && m <= 0xCF)) {
      return { alto: buf.readUInt16BE(i + 5), ancho: buf.readUInt16BE(i + 7), comp: buf[i + 9] };
    }
    i += 2 + largo;
  }
  return null;
}
function pdfDeJpegs(jpegs, titulo) {
  const W = 595.28, H = 841.89;   // A4 en puntos
  const obj = [];
  const kids = [];
  let n = 4;
  jpegs.forEach((jpg, i) => {
    const t = jpegTam(jpg);
    const pag = n++, img = n++, cont = n++;
    kids.push(pag + " 0 R");
    const dib = "q " + W + " 0 0 " + H + " 0 0 cm /Im" + i + " Do Q";
    obj[pag] = Buffer.from("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + W + " " + H + "] /Resources << /XObject << /Im" + i + " " + img + " 0 R >> >> /Contents " + cont + " 0 R >>");
    obj[img] = Buffer.concat([Buffer.from("<< /Type /XObject /Subtype /Image /Width " + t.ancho + " /Height " + t.alto + " /ColorSpace /" + (t.comp === 1 ? "DeviceGray" : "DeviceRGB")
      + " /BitsPerComponent 8 /Filter /DCTDecode /Length " + jpg.length + " >>\nstream\n"), jpg, Buffer.from("\nendstream")]);
    obj[cont] = Buffer.from("<< /Length " + dib.length + " >>\nstream\n" + dib + "\nendstream");
  });
  obj[1] = Buffer.from("<< /Type /Catalog /Pages 2 0 R >>");
  obj[2] = Buffer.from("<< /Type /Pages /Kids [" + kids.join(" ") + "] /Count " + kids.length + " >>");
  const tit = String(titulo || "").replace(/[^\x20-\x7E]/g, "").replace(/[()\\]/g, "");
  obj[3] = Buffer.from("<< /Title (" + tit + ") /Producer (HOME by ROMSA) >>");
  const partes = [Buffer.from("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n", "latin1")];
  let pos = partes[0].length;
  const offs = [];
  for (let k = 1; k < n; k++) {
    offs[k] = pos;
    const b = Buffer.concat([Buffer.from(k + " 0 obj\n"), obj[k], Buffer.from("\nendobj\n")]);
    partes.push(b);
    pos += b.length;
  }
  partes.push(Buffer.from("xref\n0 " + n + "\n0000000000 65535 f \n"
    + offs.slice(1).map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("")
    + "trailer\n<< /Size " + n + " /Root 1 0 R /Info 3 0 R >>\nstartxref\n" + pos + "\n%%EOF\n"));
  return Buffer.concat(partes);
}
async function guardarPdfEnlace(codigo, privRef, p, pdf, paginas) {
  const cotSnap = await db().collection("cotizaciones").doc(p.cotizacionId).get();
  const cot = cotSnap.exists ? cotSnap.data() : {};
  const folio = String(p.folio || "").replace(/[^\w-]+/g, "_");
  const ruta = "cotizaciones_pdf/" + p.cotizacionId + "/cotizacion-" + folio + ".pdf";
  const nombreArchivo = ("Cotización " + p.folio + " - " + String(cot.atencion || "")).replace(/[\\/:*?"<>|]+/g, " ").trim() + ".pdf";
  const descarga = crypto.randomUUID();
  const bucket = getStorage().bucket();
  await bucket.file(ruta).save(pdf, {
    resumable: false,
    metadata: {
      contentType: "application/pdf",
      contentDisposition: "attachment; filename*=UTF-8''" + encodeURIComponent(nombreArchivo),
      metadata: { firebaseStorageDownloadTokens: descarga },
    },
  });
  const host = process.env.FIREBASE_STORAGE_EMULATOR_HOST
    ? "http://" + process.env.FIREBASE_STORAGE_EMULATOR_HOST
    : "https://firebasestorage.googleapis.com";
  const url = host + "/v0/b/" + bucket.name + "/o/" + encodeURIComponent(ruta) + "?alt=media&token=" + descarga;
  const batch = db().batch();
  batch.set(db().collection("enlaces_cotizacion").doc(codigo), { url, paginas }, { merge: true });
  batch.set(db().collection("cotizaciones").doc(p.cotizacionId), { pdfUrl: url, pdfRuta: ruta, pdfTs: Date.now() }, { merge: true });
  batch.set(privRef, { pdfSubido: true, pdfTs: Date.now() }, { merge: true });
  await batch.commit();
  return url;
}
async function tokenValido(d) {
  const codigo = String(d.codigo || "");
  if (!/^[A-Z0-9-]{6,40}$/.test(codigo) || typeof d.token !== "string") throw new HttpsError("invalid-argument", "Datos incompletos.");
  const privRef = db().collection("cotizador_web").doc(codigo);
  const priv = await privRef.get();
  if (!priv.exists) throw new HttpsError("not-found", "No existe esa cotización.");
  const p = priv.data();
  if (p.tokenHash !== hash(d.token) || p.pdfSubido || Date.now() > p.expira) throw new HttpsError("permission-denied", "El enlace para guardar el PDF ya no es válido.");
  return { codigo, privRef, p };
}
async function guardarHojas(request) {
  const d = request.data || {};
  const { codigo, privRef, p } = await tokenValido(d);
  const hojas = Array.isArray(d.paginas) ? d.paginas : [];
  const re = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/;
  const jpegs = hojas.map((u) => { const m = typeof u === "string" && u.match(re); return m ? Buffer.from(m[1], "base64") : null; });
  const total = jpegs.reduce((t, b) => t + (b ? b.length : 0), 0);
  if (!jpegs.length || jpegs.length > 10 || jpegs.some((b) => !b || !jpegTam(b)) || total > PDF_MAX) {
    throw new HttpsError("invalid-argument", "Las hojas no son válidas.");
  }
  const pdf = pdfDeJpegs(jpegs, "Cotizacion " + p.folio);
  // En la página /c/ se ven las mismas hojas si caben en el documento del enlace
  const paginas = hojas.reduce((t, u) => t + u.length, 0) <= PAGINAS_MAX ? hojas : [];
  const url = await guardarPdfEnlace(codigo, privRef, p, pdf, paginas);
  return { ok: true, url, paginas: paginas.length };
}

// ═══ 2) Guardar el PDF (lo genera la página con el generador del CRM) ═══
// Páginas publicadas antes de "accion: hojas" mandan aquí el PDF completo
exports.cotizadorHomePdf = onCall(OPCIONES, async (request) => {
  const d = request.data || {};
  const { codigo, privRef, p } = await tokenValido(d);
  const pdf = Buffer.from(String(d.pdf || ""), "base64");
  if (pdf.length < 1000 || pdf.length > PDF_MAX || pdf.subarray(0, 5).toString("latin1") !== "%PDF-") {
    throw new HttpsError("invalid-argument", "El PDF no es válido.");
  }
  let paginas = Array.isArray(d.paginas) ? d.paginas.slice(0, 10) : [];
  if (!paginas.every((u) => typeof u === "string" && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(u))
      || paginas.reduce((t, u) => t + u.length, 0) > PAGINAS_MAX) paginas = [];
  await guardarPdfEnlace(codigo, privRef, p, pdf, paginas);
  return { ok: true };
});

// ═══ 3) "Quiero continuar": visita técnica o que lo contacte un asesor ═══
const FRANJAS = { manana: "Mañana (9 a 12)", mediodia: "Mediodía (12 a 3)", tarde: "Tarde (3 a 6)" };
exports.cotizadorHomeAgendar = onCall(OPCIONES, (request) => agendar(request));
async function agendar(request) {
  const d = request.data || {};
  const codigo = String(d.codigo || "");
  if (!/^[A-Z0-9-]{6,40}$/.test(codigo)) throw new HttpsError("invalid-argument", "Datos incompletos.");
  const tipo = d.tipo === "visita" ? "visita" : (d.tipo === "contacto" ? "contacto" : "");
  if (!tipo) throw new HttpsError("invalid-argument", "Elige cómo quieres continuar.");
  const hoy = fechaZona();
  let dia = "", franja = "";
  if (tipo === "visita") {
    dia = String(d.dia || "");
    franja = FRANJAS[d.franja] ? d.franja : "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || dia <= hoy || dia > sumarDias(hoy, 60) || !franja) {
      throw new HttpsError("invalid-argument", "Elige un día (a partir de mañana) y un horario.");
    }
    if (new Date(dia + "T12:00:00Z").getUTCDay() === 0) throw new HttpsError("invalid-argument", "Los domingos no hacemos visitas; elige otro día.");
  }
  const privRef = await privadoDe(codigo);
  const iso = new Date().toISOString();
  const r = await db().runTransaction(async (tx) => {
    const priv = await tx.get(privRef);
    if (!priv.exists) throw new HttpsError("not-found", "No existe esa cotización.");
    const p = priv.data();
    if ((p.agendas || 0) >= AGENDA_MAX) throw new HttpsError("resource-exhausted", "Ya recibimos tu solicitud. Un asesor te contactará.");
    const leadRef = p.leadId ? db().collection("home_leads").doc(p.leadId) : null;
    const cotRef = p.cotizacionId ? db().collection("cotizaciones").doc(p.cotizacionId) : null;
    const [lead, cot] = await Promise.all([leadRef ? tx.get(leadRef) : null, cotRef ? tx.get(cotRef) : null]);
    const solicitud = tipo === "visita"
      ? "Pidió visita técnica para el " + dia + ", " + FRANJAS[franja]
      : "Quiere apartar fecha (pidió que lo contacte un asesor)";
    if (cot && cot.exists) {
      tx.set(cotRef, { notasSeguimiento: notaCotizacion(cot, "Cliente (enlace): " + solicitud + " · se abrió WhatsApp") }, { merge: true });
    }
    if (lead && lead.exists) {
      const l = lead.data();
      tx.set(leadRef, {
        notas: (l.notas ? l.notas + "\n" : "") + hoy + " · " + ORIGEN + " (" + p.folio + "): " + solicitud,
        proximoSeguimiento: hoy, actualizadoEn: iso,
        solicitudWeb: { tipo, dia, franja: franja ? FRANJAS[franja] : "", folio: p.folio, ts: iso },
        interesWeb: { clave: "interesado", ts: iso },
      }, { merge: true });
    }
    tx.set(privRef, { agendas: (p.agendas || 0) + 1, ultimaSolicitud: { tipo, dia, franja, ts: iso } }, { merge: true });
    return { folio: p.folio };
  });
  return { ok: true, folio: r.folio, franja: franja ? FRANJAS[franja] : "" };
}

// ═══ Agenda de obras (CRM): correo con el enlace para confirmar asistencia ═══
// El CRM guarda la obra (obras_agenda) y una invitación pública por persona
// (agenda_invitaciones/{código}); aquí solo se manda el correo, con sesión
// del CRM. El correo y el celular viven en la obra (no en la invitación).
const AGENDA_ADMINS = ["lzuniga@romsaindustrial.com", "sroman@romsaindustrial.com"];
async function puedeAgenda(auth) {
  if (!auth) return false;
  const correo = String((auth.token && auth.token.email) || "").toLowerCase();
  if (auth.uid === "OVsuuX8DsSdhLqXmK01gW2K8Rrh1" || AGENDA_ADMINS.includes(correo)) return true;
  const u = await db().collection("usuarios").doc(auth.uid).get();
  return u.exists && u.data().rol !== "editor_fotos" && u.data().activo !== false;
}
const MESES_C = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DIAS_C = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
function fechaBonita(iso) {
  const d = new Date(iso + "T12:00:00Z");
  return isNaN(d) ? iso : DIAS_C[d.getUTCDay()] + " " + d.getUTCDate() + " " + MESES_C[d.getUTCMonth()] + " " + d.getUTCFullYear();
}
function rangoAgenda(i) {
  if (!i.fin || i.fin === i.inicio) return fechaBonita(i.inicio);
  const dias = Math.round((new Date(i.fin + "T12:00:00Z") - new Date(i.inicio + "T12:00:00Z")) / 864e5) + 1;
  return fechaBonita(i.inicio) + " al " + fechaBonita(i.fin) + " (" + dias + " días)";
}
const AGENDA_MARCAS = { industrial: "ROMSA Industrial", home: "HOME by ROMSA", rackline: "RACKLINE" };
const AGENDA_TIPOS = { obra: ["Obra", "Obra agendada"], visita: ["Visita técnica", "Visita técnica agendada"], cita: ["Cita", "Cita agendada"] };
function correoAgenda(i, enlace) {
  const marca = AGENDA_MARCAS[i.marca] || AGENDA_MARCAS.industrial;
  const [tipo, agendada] = AGENDA_TIPOS[i.tipo] || AGENDA_TIPOS.obra;
  const cuando = rangoAgenda(i) + (i.hora ? " · " + i.hora + " h" : "");
  const asunto = "📅 " + agendada + ": " + i.titulo + " · " + rangoAgenda(i);
  const texto = ["Hola " + i.nombre + ",", "", "Te compartimos la " + agendada.toLowerCase() + " con " + marca + ":", "",
    tipo + ": " + i.titulo, "Fecha: " + cuando, i.direccion ? "Dirección: " + i.direccion : "", i.notas ? "Notas: " + i.notas : "", "",
    "Confirma tu asistencia aquí: " + enlace].filter((x, k, a) => x || a[k - 1]).join("\n");
  const fila = (t, v) => v ? '<tr><td style="padding:6px 12px 6px 0;color:#5B6672;white-space:nowrap;vertical-align:top;">' + t + '</td><td style="padding:6px 0;font-weight:bold;color:#0B1F3A;">' + escHtml(v) + "</td></tr>" : "";
  const html = '<div style="font-family:Arial,sans-serif;font-size:15px;color:#1B2430;max-width:560px;">'
    + '<div style="background:' + (i.marca === "home" ? "#0B1F3A" : (i.marca === "rackline" ? "#0C2340" : "#0B1F3A")) + ';color:#fff;padding:16px 18px;border-radius:12px 12px 0 0;"><b style="font-size:17px;">' + escHtml(agendada) + "</b><br><span style=\"opacity:.8;\">" + escHtml(marca) + "</span></div>"
    + '<div style="border:1px solid #E3E8EF;border-top:0;padding:18px;border-radius:0 0 12px 12px;">'
    + '<p style="margin:0 0 12px;">Hola <b>' + escHtml(i.nombre) + "</b>, te compartimos la " + escHtml(agendada.toLowerCase()) + " con " + escHtml(marca) + ":</p>"
    + '<table style="border-collapse:collapse;margin:0 0 16px;">' + fila(tipo, i.titulo) + fila("Fecha", cuando) + fila("Dirección", i.direccion) + fila("Notas", i.notas) + "</table>"
    + '<a href="' + enlace + '" style="display:inline-block;background:#1DA851;color:#fff;text-decoration:none;font-weight:bold;padding:13px 20px;border-radius:10px;">Confirmar asistencia</a>'
    + '<p style="margin:14px 0 0;font-size:12.5px;color:#5B6672;">Si no puedes asistir, ábrelo también y elige "No puedo".</p>'
    + "</div></div>";
  return { asunto, texto, html, remitente: marca + " · Agenda" };
}
async function enviarCorreoA(para, asunto, texto, html, archivo, remitente) {
  const usuario = secreto(AVISO_CORREO_USUARIO);
  if (process.env.AVISO_PRUEBA_DIR) {
    require("fs").writeFileSync(require("path").join(process.env.AVISO_PRUEBA_DIR, "correo-" + archivo + ".json"), JSON.stringify({ de: usuario, para, asunto, texto, html }));
    return;
  }
  const t = correoTransporte();
  if (!t || !usuario) throw new Error("El correo de avisos no está configurado");
  await t.sendMail({ from: '"' + (remitente || "ROMSA · Agenda de obras").replace(/"/g, "") + '" <' + usuario + ">", to: para.join(", "), subject: asunto, text: texto, html });
}
// Equipo ROMSA: se agregan con un click en la agenda (mismos datos en
// index.html, AG_EQUIPO). Reciben el aviso al agendar y los recordatorios.
// wa: recibe WhatsApp por CallMeBot (la llave es la de ese número).
const AGENDA_EQUIPO = [
  { nombre: "Luis Fernando Zúñiga", correo: "lzuniga@romsaindustrial.com", tel: "6863513988", wa: true },
  { nombre: "Sergio Andre Román", correo: "sroman@romsaindustrial.com", tel: "6861383117", wa: false },
];
function agendaDelEquipo(p) {
  const c = String((p && p.correo) || "").trim().toLowerCase();
  return c ? AGENDA_EQUIPO.find((e) => e.correo === c) || null : null;
}
function textoAgendaWa(encabezado, o, enlace) {
  const [tipo] = AGENDA_TIPOS[o.tipo] || AGENDA_TIPOS.obra;
  return [encabezado, "",
    (o.tipo === "visita" ? "📐 " : o.tipo === "cita" ? "🤝 " : "🏗️ ") + tipo + ": " + o.titulo + " (" + (AGENDA_MARCAS[o.marca] || AGENDA_MARCAS.industrial) + ")",
    "📅 " + rangoAgenda(o) + (o.hora ? " · " + o.hora + " h" : ""),
    o.direccion ? "📍 " + o.direccion : "", o.cliente ? "👤 " + o.cliente : "", o.notas ? "📝 " + o.notas : "",
    enlace ? "\n" + enlace : ""].filter(Boolean).join("\n");
}
async function agendaInvitar(request) {
  if (!(await puedeAgenda(request.auth))) throw new HttpsError("permission-denied", "Sin permiso para enviar invitaciones.");
  const d = request.data || {};
  const codigos = (Array.isArray(d.codigos) ? d.codigos : []).filter((c) => typeof c === "string" && /^[A-Z0-9]{8,20}$/.test(c)).slice(0, 30);
  if (!codigos.length) throw new HttpsError("invalid-argument", "Sin invitaciones.");
  const resultados = [];
  for (const codigo of codigos) {
    const ref = db().collection("agenda_invitaciones").doc(codigo);
    const inv = await ref.get();
    if (!inv.exists) { resultados.push({ codigo, ok: false, error: "La invitación no existe" }); continue; }
    const i = inv.data();
    const obra = await db().collection("obras_agenda").doc(String(i.obraId || "-")).get();
    const p = obra.exists ? (obra.data().invitados || []).find((x) => x && x.codigo === codigo) : null;
    const correo = p && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(p.correo || "").trim()) ? String(p.correo).trim() : "";
    if (!correo) { resultados.push({ codigo, ok: false, error: "Sin correo" }); continue; }
    const { asunto, texto, html, remitente } = correoAgenda(i, "https://romsaindustrial-obras.com/a/#" + codigo);
    // Equipo con WhatsApp: también le llega el aviso por WhatsApp
    const eq = agendaDelEquipo(p);
    let wa = "";
    if (eq && eq.wa) {
      const o = Object.assign({}, obra.data(), { titulo: i.titulo, inicio: i.inicio, fin: i.fin, hora: i.hora, direccion: i.direccion, notas: i.notas, tipo: i.tipo, marca: i.marca });
      wa = await enviarWhatsApp(eq.tel, textoAgendaWa("📅 " + (AGENDA_TIPOS[o.tipo] || AGENDA_TIPOS.obra)[1], o, "https://romsaindustrial-obras.com/a/#" + codigo), "agenda-" + codigo);
      if (wa !== "ok") logger.warn("[Agenda] WhatsApp:", wa);
    }
    try {
      await enviarCorreoA([correo], asunto, texto, html, "agenda-" + codigo, remitente);
      await ref.set({ correoEnviado: Date.now() }, { merge: true });
      resultados.push(Object.assign({ codigo, ok: true }, eq && eq.wa ? { whatsapp: wa } : {}));
    } catch (e) {
      logger.warn("[Agenda] Correo:", e.message);
      resultados.push({ codigo, ok: false, error: e.message });
    }
  }
  return { ok: true, resultados };
}

// ═══ Recordatorios de la agenda (solo al equipo) ═══
// Cita y visita técnica: 2 horas antes. Obra: un día antes a las 8:00 am.
// Hora de Mexicali. Corre cada 15 minutos; cada evento guarda en
// "recordatorio.clave" la fecha y hora que ya se avisaron (si se cambia la
// fecha, vuelve a avisar). Si el evento se agendó o se cambió de fecha
// después de la hora del recordatorio, no se manda: ya les llegó el aviso
// al agendar.
function msZona(fecha, hora) {
  const [y, m, d] = fecha.split("-").map(Number), [h, mi] = (hora || "00:00").split(":").map(Number);
  const local = Date.UTC(y, m - 1, d, h, mi);
  const desfase = (t) => {
    const p = {};
    new Intl.DateTimeFormat("en-US", { timeZone: ZONA, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date(t)).forEach((x) => { p[x.type] = x.value; });
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - t;
  };
  let t = local - desfase(local);
  t = local - desfase(t);
  return t;
}
function momentosRecordatorio(o) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.inicio || "")) return null;
  if (o.tipo === "visita" || o.tipo === "cita") {
    if (!/^\d{2}:\d{2}$/.test(o.hora || "")) return null;
    const evento = msZona(o.inicio, o.hora);
    return { avisar: evento - 2 * 3600e3, evento, cuando: "en 2 horas" };
  }
  const evento = msZona(o.inicio, "00:00");
  const ayer = fechaZona(new Date(evento - 12 * 3600e3));
  return { avisar: msZona(ayer, "08:00"), evento, cuando: "mañana" };
}
async function revisarRecordatorios(ahora) {
  ahora = ahora || Date.now();
  const hoy = fechaZona(new Date(ahora)), pasado = fechaZona(new Date(ahora + 2 * 864e5));
  const snap = await db().collection("obras_agenda").where("inicio", ">=", hoy).where("inicio", "<=", pasado).get();
  const enviados = [];
  for (const doc of snap.docs) {
    const o = doc.data();
    const equipo = [];
    (o.invitados || []).forEach((p) => { const e = agendaDelEquipo(p); if (e && equipo.indexOf(e) < 0) equipo.push(e); });
    if (!equipo.length) continue;
    const m = momentosRecordatorio(o);
    if (!m || ahora < m.avisar || ahora >= m.evento) continue;
    const clave = (o.tipo || "obra") + "|" + o.inicio + "|" + (o.hora || "");
    if (o.recordatorio && o.recordatorio.clave === clave) continue;
    const desde = Date.parse(o.fechaEn || o.creadoEn || "") || 0;
    if (desde > m.avisar) { await doc.ref.set({ recordatorio: { clave, enviadoEn: ahora, omitido: "agendado después de la hora del recordatorio" } }, { merge: true }); continue; }
    const [tipo] = AGENDA_TIPOS[o.tipo] || AGENDA_TIPOS.obra;
    const encabezado = o.tipo === "visita" || o.tipo === "cita" ? "🔔 Recordatorio: " + tipo.toLowerCase() + " en 2 horas" : "🔔 Recordatorio: mañana empieza la obra";
    const texto = textoAgendaWa(encabezado, o, "");
    const asunto = "🔔 " + (o.tipo === "visita" || o.tipo === "cita" ? tipo + " a las " + o.hora + " h" : "Mañana: obra") + " · " + o.titulo;
    const html = avisoCorto(encabezado.replace(/^🔔 /, ""), [
      "<b>" + escHtml(tipo) + ":</b> " + escHtml(o.titulo) + " (" + escHtml(AGENDA_MARCAS[o.marca] || AGENDA_MARCAS.industrial) + ")",
      "<b>Fecha:</b> " + escHtml(rangoAgenda(o) + (o.hora ? " · " + o.hora + " h" : "")),
      o.direccion ? "<b>Dirección:</b> " + escHtml(o.direccion) : "", o.cliente ? "<b>Cliente:</b> " + escHtml(o.cliente) : "", o.notas ? "<b>Notas:</b> " + escHtml(o.notas) : "",
    ].filter(Boolean));
    const resultado = {};
    try { await enviarCorreoA(equipo.map((e) => e.correo), asunto, texto, html, "recordatorio-" + doc.id, (AGENDA_MARCAS[o.marca] || AGENDA_MARCAS.industrial) + " · Agenda"); resultado.correo = "ok"; }
    catch (e) { resultado.correo = "error: " + e.message; }
    for (const e of equipo.filter((x) => x.wa)) resultado["whatsapp " + e.tel] = await enviarWhatsApp(e.tel, texto, "recordatorio-" + doc.id, 10000);
    if (Object.values(resultado).some((v) => v !== "ok")) logger.warn("[Agenda] Recordatorio " + doc.id + ":", resultado);
    await doc.ref.set({ recordatorio: Object.assign({ clave, enviadoEn: ahora, para: equipo.map((e) => e.correo) }, resultado) }, { merge: true });
    enviados.push(doc.id);
  }
  return enviados;
}
exports.agendaRecordatorios = onSchedule({ schedule: "every 15 minutes", timeZone: ZONA, region: "us-central1", memory: "256MiB", maxInstances: 1, secrets: [AVISO_CORREO_USUARIO, AVISO_CORREO_CLAVE, CALLMEBOT_APIKEY] },
  async () => { const r = await revisarRecordatorios(); if (r.length) logger.info("[Agenda] Recordatorios:", r); });

// Para la prueba (mismo cálculo sin escribir)
exports._interno = { revisarRecordatorios, msZona, momentosRecordatorio, pdfDeJpegs, jpegTam, calcularCotizacion, OPCIONES_WEB, RECETAS_HOME, CONDICIONES_HOME, NOTA_WEB, telefonoMx, telefonoFalso };
