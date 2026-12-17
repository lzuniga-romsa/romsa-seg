// ═══════════════════════════════════════════════════════════════
// COTIZADOR · FLUJO DE 3 PASOS (/cotiza/?flujo=3pasos)
// Móvil primero: 1) Color o Brillo · 2) m² · 3) datos → 4) cotización,
// nivel de interés y WhatsApp.
// - Lo carga cotiza/index.html cuando FLUJO_COTIZADOR === "3pasos" (ver
//   DEFAULT_FLOW allá). Usa la misma app de Firebase y la misma función
//   cotizadorHomeCrear: mismo cálculo de precio, folio y colecciones.
// - Color = opción "color" (Renovación de piso estampado - Color).
//   Brillo = opción "estampado-brillo" (Renovación de piso estampado - Brillo).
// - Parámetros del anuncio (origen, utm_source, utm_campaign, utm_medium,
//   fbclid): se leen del enlace, se guardan en la pestaña y se mandan al
//   crear la cotización. Siguen en la dirección en todos los pasos.
// - Meta Pixel (el de cotiza/index.html; si está bloqueado no pasa nada):
//   Lead al crear la cotización (con eventID), Contact al tocar WhatsApp e
//   InteresAlto cuando el interés es 3 o 4 (al cambiarlo o al tocar WhatsApp).
// ═══════════════════════════════════════════════════════════════
(function(){
  "use strict";
  var WA_HOME = "526861754812";
  var SERVICIOS = {
    color:  { opcion: "color",            tit: "Color",  sub: "Cambiar o renovar el color",          img: "/cotiza/img/antes_despues.jpg" },
    brillo: { opcion: "estampado-brillo", tit: "Brillo", sub: "Mi piso se ve opaco, quiero brillo", img: "/cotiza/img/brillo_antes_despues.jpg" }
  };
  // Mismos tamaños aproximados que el cotizador de siempre (TAMANOS_APROX en la función)
  var TAMANOS = [
    { id: "cochera1", m2: 18, tit: "Cochera 1 auto" },
    { id: "cochera2", m2: 30, tit: "Cochera 2 autos" },
    { id: "patio",    m2: 40, tit: "Patio o terraza" },
    { id: "grande",   m2: 60, tit: "Patio grande" }
  ];
  var NIVELES = [
    null,
    { txt: "Solo una idea",          desc: "Estás explorando opciones. Te dejamos tu cotización a la mano para cuando la necesites." },
    { txt: "Lo estoy comparando",    desc: "Te ayudamos a comparar: materiales, garantía y tiempos de aplicación." },
    { txt: "Me interesa",            desc: "Un asesor te resuelve dudas y confirma medidas contigo por WhatsApp." },
    { txt: "Quiero agendar visita",  desc: "Agendamos una visita técnica sin costo para confirmar tu presupuesto." }
  ];
  var M2_MIN = 10, M2_MAX = 500;
  var NOTA_LEGAL = "Precio sujeto a confirmación en visita técnica (reparaciones o preparación especial).";

  var app = (window.firebase && firebase.apps && firebase.apps.length) ? firebase.app() : null;
  var crear = app ? app.functions("us-central1").httpsCallable("cotizadorHomeCrear", { timeout: 60000 }) : null;

  // ── Utilidades ──
  function esc(t){ return String(t == null ? "" : t).replace(/[&<>"']/g, function(c){ return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function num(v){ return parseFloat(String(v || "").replace(",", ".")) || 0; }
  function telefono10(t){
    var d = String(t || "").replace(/\D/g, "");
    if(d.length === 12 && d.indexOf("52") === 0) d = d.slice(2);
    if(d.length === 13 && d.indexOf("521") === 0) d = d.slice(3);
    return d.length === 10 ? d : "";
  }
  // Números inventados: todos iguales o en escalera (5555555555, 1234567890),
  // con 0 o 1 al inicio (ninguna lada de México empieza así) o con los 7
  // finales repetidos o en escalera (686 000 0000, 686 123 4567)
  function telefonoFalso(t10){
    if(!/^[2-9]\d{9}$/.test(t10)) return true;
    var esc = "01234567890123456789", inv = "98765432109876543210", fin = t10.slice(3);
    var rep = function(s, p){ for(var i = p; i < s.length; i++) if(s[i] !== s[i - p]) return false; return true; };
    return rep(t10, 1) || rep(t10, 2) || esc.indexOf(t10) >= 0 || inv.indexOf(t10) >= 0
      || rep(fin, 1) || esc.indexOf(fin) >= 0 || inv.indexOf(fin) >= 0;
  }
  var MSG_TEL_FALSO = "Revisa tu WhatsApp: ese número no parece real. Ahí te damos seguimiento a tu cotización. Si es correcto, escríbenos directo y te atendemos.";
  function pesos(n){ return "$" + Number(n || 0).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function m2Txt(n){ return String(Math.round(n * 100) / 100); }
  function leer(k){ try{ return JSON.parse(sessionStorage.getItem(k) || "null"); }catch(e){ return null; } }
  function guardar(k, v){ try{ sessionStorage.setItem(k, JSON.stringify(v)); }catch(e){} }

  // ── Parámetros del anuncio (se conservan en la pestaña) ──
  function limpiar(v){ return String(v || "").trim().replace(/[^\w\-.+ áéíóúñÁÉÍÓÚÑ]/g, "").slice(0, 60); }
  var params = (function(){
    var p = null; try{ p = new URLSearchParams(location.search); }catch(e){}
    var g = function(k){ return p ? p.get(k) : ""; };
    // ?origen= manda; si no viene, la sigla corta ?o= (mapa en cotiza/index.html: fr → anuncio_fracc…)
    var sigla = typeof window.origenDeSigla === "function" ? window.origenDeSigla(g("o")) : String(g("o") || "");
    var u = { origen: limpiar(g("origen") || sigla), utm_source: limpiar(g("utm_source")), utm_campaign: limpiar(g("utm_campaign")),
              utm_medium: limpiar(g("utm_medium")), fbclid: String(g("fbclid") || "").replace(/[^\w-]/g, "").slice(0, 255) };
    var hay = Object.keys(u).some(function(k){ return u[k]; });
    if(hay){ guardar("cw3_params", u); return u; }
    var s = leer("cw3_params");
    return s || { origen: "", utm_source: "", utm_campaign: "", utm_medium: "", fbclid: "" };
  })();

  // ── Meta Pixel (no truena si está bloqueado) ──
  function pixel(tipo, nombre, datos, id){
    try{
      if(typeof window.fbq !== "function") return false;
      if(id) window.fbq(tipo, nombre, datos || {}, { eventID: id }); else window.fbq(tipo, nombre, datos || {});
      return true;
    }catch(e){ return false; }
  }

  // ── Estado (se guarda en la pestaña para Atrás / recargar) ──
  var st = Object.assign({ paso: 1, servicio: "color", m2: "", tam: "", nombre: "", tel: "", colonia: "", promos: false, nivel: 3, res: null, firma: "" }, leer("cw3_form") || {});
  if(!SERVICIOS[st.servicio]) st.servicio = "color";
  function persistir(){ guardar("cw3_form", st); }

  // ── Raíz ──
  var raiz = document.createElement("div");
  raiz.id = "f3";
  raiz.setAttribute("role", "main");
  document.body.appendChild(raiz);

  var ICO_ATRAS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="M15 5l-7 7 7 7"/></svg>';
  var ICO_PDF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M12 11v6M9.5 14.5 12 17l2.5-2.5"/></svg>';
  var ICO_WA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a.9.9 0 0 0-.7.3 2.8 2.8 0 0 0-.9 2.1 4.9 4.9 0 0 0 1 2.6 11.2 11.2 0 0 0 4.3 3.8c1.6.7 2.2.7 3 .6a2.6 2.6 0 0 0 1.7-1.2 2.1 2.1 0 0 0 .1-1.2c0-.1-.2-.2-.4-.3z"/></svg>';

  function encabezado(paso){
    var prog = paso <= 3
      ? '<div class="f3-prog" aria-hidden="true">' + [1, 2, 3].map(function(i){ return '<span class="' + (i <= paso ? "on" : "") + '"></span>'; }).join("") + '</div>'
        + '<span class="f3-paso">Paso ' + paso + ' de 3</span>'
      : '<span class="f3-marca">HOME by ROMSA</span>';
    return '<div class="f3-top"><button type="button" class="f3-atras" id="f3-atras" aria-label="Regresar">' + ICO_ATRAS + '</button>' + prog + '</div>';
  }

  // ── Navegación (el botón Atrás del celular regresa un paso; la dirección
  //    conserva los parámetros del anuncio) ──
  // El paso 1 sin "#paso-1" (la dirección queda igual que la del enlace)
  function urlPaso(n){ return location.pathname + location.search + (n > 1 ? "#paso-" + n : ""); }
  function ir(n, reemplazar){
    st.paso = n; persistir();
    try{ history[reemplazar ? "replaceState" : "pushState"]({ f3: n }, "", urlPaso(n)); }catch(e){}
    pintar();
    window.scrollTo(0, 0);
  }
  window.addEventListener("popstate", function(e){
    var n = e.state && e.state.f3;
    if(!n) return;
    if(st.cerrado){ pintarGracias(); return; }
    if(n === 4 && !st.res) n = 3;
    st.paso = n; persistir(); pintar();
  });
  function atras(){
    if(st.paso <= 1){ history.back(); return; }
    history.back();
  }

  function pintar(){
    if(st.cerrado){ pintarGracias(); return; }
    var p = st.paso;
    if(p === 4 && !st.res) p = st.paso = 3;
    if(p === 1) paso1(); else if(p === 2) paso2(); else if(p === 3) paso3(); else paso4();
    var a = document.getElementById("f3-atras");
    if(a) a.addEventListener("click", atras);
    var h = raiz.querySelector("h1");
    if(h){ h.setAttribute("tabindex", "-1"); try{ h.focus({ preventScroll: true }); }catch(e){} }
  }

  // ═══ Paso 1: Color o Brillo ═══
  function paso1(){
    raiz.innerHTML = encabezado(1)
      + '<h1 class="f3-tit">¿Qué quieres para tu piso?</h1>'
      + '<p class="f3-sub">Toca la foto que más se parezca a tu caso.</p>'
      + '<div class="f3-ops" role="radiogroup" aria-label="Servicio">'
      + Object.keys(SERVICIOS).map(function(k){
          var s = SERVICIOS[k], on = st.servicio === k;
          return '<label class="f3-op' + (on ? ' sel' : '') + '" data-servicio="' + k + '">'
            + '<input type="radio" name="f3-servicio" value="' + k + '"' + (on ? ' checked' : '') + '>'
            + '<span class="f3-foto"><img src="' + s.img + '" width="780" height="330" alt="' + esc(s.tit) + ': antes y después de un piso estampado" ' + (k === "color" ? 'fetchpriority="high"' : 'loading="lazy"') + ' decoding="async">'
            + '<span class="et a">ANTES</span><span class="et d">DESPUÉS</span></span>'
            + '<span class="f3-op-txt"><span class="f3-radio" aria-hidden="true"></span><span><span class="f3-op-tit">' + esc(s.tit) + '</span><span class="f3-op-sub">' + esc(s.sub) + '</span></span></span>'
            + '</label>';
        }).join("")
      + '</div>'
      + '<button type="button" class="f3-btn f3-pri" id="f3-seguir">Continuar</button>'
      + '<p class="f3-sin">Sin costo · Sin compromiso</p>';
    raiz.querySelectorAll('input[name="f3-servicio"]').forEach(function(r){
      r.addEventListener("change", function(){
        st.servicio = r.value; persistir();
        raiz.querySelectorAll(".f3-op").forEach(function(l){ l.classList.toggle("sel", l.getAttribute("data-servicio") === st.servicio); });
      });
    });
    document.getElementById("f3-seguir").addEventListener("click", function(){ despertar(); ir(2); });
  }

  // ═══ Paso 2: m² ═══
  function paso2(){
    raiz.innerHTML = encabezado(2)
      + '<h1 class="f3-tit">¿Cuánto mide tu piso?</h1>'
      + '<p class="f3-sub">Escribe tus m² aproximados o elige un tamaño parecido.</p>'
      + '<label class="f3-lbl" for="f3-m2">m² aproximados</label>'
      + '<div class="f3-m2"><input id="f3-m2" inputmode="decimal" autocomplete="off" maxlength="6" placeholder="Ej. 30" value="' + esc(st.m2) + '" aria-describedby="f3-m2-err"><span aria-hidden="true">m²</span></div>'
      + '<p class="f3-o" id="f3-o">O elige un tamaño parecido:</p>'
      + '<div class="f3-tams" role="group" aria-labelledby="f3-o">'
      + TAMANOS.map(function(t){
          return '<button type="button" class="f3-tam" data-tam="' + t.id + '" data-m2="' + t.m2 + '" aria-pressed="' + (st.tam === t.id) + '"><b>' + esc(t.tit) + '</b><span>≈' + t.m2 + ' m²</span></button>';
        }).join("")
      + '</div>'
      + '<div id="f3-m2-err" role="alert"></div>'
      + '<button type="button" class="f3-btn f3-pri" id="f3-seguir">Continuar</button>'
      + '<p class="f3-sin">Sin costo · Sin compromiso</p>';
    var inp = document.getElementById("f3-m2");
    function marcarTam(){ raiz.querySelectorAll(".f3-tam").forEach(function(b){ b.setAttribute("aria-pressed", String(b.getAttribute("data-tam") === st.tam)); }); }
    inp.addEventListener("input", function(){
      st.m2 = inp.value;
      var t = TAMANOS.filter(function(x){ return x.id === st.tam; })[0];
      if(t && num(inp.value) !== t.m2) st.tam = "";
      marcarTam(); persistir();
    });
    raiz.querySelectorAll(".f3-tam").forEach(function(b){
      b.addEventListener("click", function(){
        st.tam = b.getAttribute("data-tam"); st.m2 = b.getAttribute("data-m2"); inp.value = st.m2;
        marcarTam(); persistir(); document.getElementById("f3-m2-err").innerHTML = "";
      });
    });
    document.getElementById("f3-seguir").addEventListener("click", function(){
      var v = num(inp.value);
      if(!(v > 0 && v <= M2_MAX)){
        document.getElementById("f3-m2-err").innerHTML = '<p class="f3-error">Escribe tus m² aproximados (hasta ' + M2_MAX + ') o elige un tamaño.</p>';
        inp.setAttribute("aria-invalid", "true"); inp.focus(); return;
      }
      inp.removeAttribute("aria-invalid");
      st.m2 = m2Txt(v); persistir(); ir(3);
    });
  }

  // ═══ Paso 3: datos ═══
  function paso3(){
    raiz.innerHTML = encabezado(3)
      + '<h1 class="f3-tit">Casi listo</h1>'
      + '<p class="f3-sub">Con tus datos generamos tu cotización al momento.</p>'
      + '<form id="f3-forma" novalidate>'
      + '<div class="f3-campo"><label class="f3-lbl" for="f3-nombre">Nombre <span class="f3-req" aria-hidden="true">*</span></label>'
        + '<input class="f3-in" id="f3-nombre" name="nombre" autocomplete="name" maxlength="80" required value="' + esc(st.nombre) + '"></div>'
      + '<div class="f3-campo"><label class="f3-lbl" for="f3-tel">WhatsApp <span class="f3-req" aria-hidden="true">*</span></label>'
        + '<input class="f3-in" id="f3-tel" name="telefono" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="686 123 4567" maxlength="20" required value="' + esc(st.tel) + '" aria-describedby="f3-tel-n">'
        + '<small id="f3-tel-n">10 dígitos</small></div>'
      + '<div class="f3-campo"><label class="f3-lbl" for="f3-col">Colonia o fraccionamiento (opcional)</label>'
        + '<input class="f3-in" id="f3-col" name="colonia" autocomplete="address-level3" maxlength="120" value="' + esc(st.colonia) + '" aria-describedby="f3-col-n">'
        + '<small id="f3-col-n">Para agilizar tu visita técnica.</small></div>'
      + '<label class="f3-promo"><input type="checkbox" id="f3-promos"' + (st.promos ? ' checked' : '') + '><span>Quiero recibir promociones de HOME by ROMSA por WhatsApp <small>Puedes darte de baja cuando quieras.</small></span></label>'
      + '<div class="f3-trampa" aria-hidden="true"><label>Sitio web <input id="f3-sitio" tabindex="-1" autocomplete="off"></label></div>'
      + '<div id="f3-err" role="alert"></div>'
      + '<button type="submit" class="f3-btn f3-pri" id="f3-enviar">Ver mi cotización</button>'
      + '<p class="f3-sin">Sin costo · Sin compromiso</p>'
      + '<p class="f3-nota f3-centro f3-legal">Al continuar aceptas el <a href="/cotiza/aviso-privacidad/" target="_blank" rel="noopener">Aviso de privacidad</a>.</p>'
      + '<p class="f3-nota f3-centro">' + esc(NOTA_LEGAL) + '</p>'
      + '</form>';
    ["f3-nombre", "f3-tel", "f3-col"].forEach(function(id){
      document.getElementById(id).addEventListener("input", function(){
        st.nombre = document.getElementById("f3-nombre").value; st.tel = document.getElementById("f3-tel").value; st.colonia = document.getElementById("f3-col").value;
        var el = document.getElementById(id); if(el.getAttribute("aria-invalid") === "true") el.removeAttribute("aria-invalid");
        if(!raiz.querySelector('.f3-in[aria-invalid="true"]')) error3("");
        persistir();
      });
    });
    document.getElementById("f3-promos").addEventListener("change", function(e){ st.promos = e.target.checked; persistir(); });
    document.getElementById("f3-forma").addEventListener("submit", function(e){ e.preventDefault(); enviar(); });
  }

  function error3(txt){ var el = document.getElementById("f3-err"); if(el) el.innerHTML = txt ? '<p class="f3-error">' + esc(txt) + '</p>' : ""; }
  // Número bloqueado por parecer inventado: botón directo al WhatsApp de HOME by ROMSA
  // (escribe desde su WhatsApp, así llega su número real)
  function errorTel(){
    var el = document.getElementById("f3-err"); if(!el) return;
    var s = SERVICIOS[st.servicio], m2 = num(st.m2);
    var txt = "Hola, quiero cotizar " + (s ? s.tit + " (" + s.sub + ")" : "mi piso") + (m2 ? " · ≈" + m2Txt(m2) + " m²" : "")
      + " con HOME by ROMSA. El cotizador no aceptó mi número de WhatsApp." + (st.nombre ? "\nMi nombre es " + st.nombre + "." : "");
    el.innerHTML = '<p class="f3-error">' + esc(MSG_TEL_FALSO) + '</p>'
      + '<a class="f3-btn f3-wa f3-wa-tel" id="f3-tel-wa" href="' + esc("https://wa.me/" + WA_HOME + "?text=" + encodeURIComponent(txt)) + '" target="_blank" rel="noopener">' + ICO_WA + '<span>Escribir al 686 175 4812</span></a>';
  }
  var enviando = false;
  function enviar(){
    if(enviando) return;
    var nombre = document.getElementById("f3-nombre"), tel = document.getElementById("f3-tel");
    st.nombre = nombre.value.trim(); st.tel = tel.value.trim(); st.colonia = document.getElementById("f3-col").value.trim();
    st.promos = document.getElementById("f3-promos").checked; persistir();
    var faltan = [];
    var okNombre = st.nombre.length >= 2, okTel = !!telefono10(st.tel);
    nombre.setAttribute("aria-invalid", okNombre ? "false" : "true");
    tel.setAttribute("aria-invalid", okTel ? "false" : "true");
    if(!okNombre) faltan.push("tu nombre");
    if(!okTel) faltan.push("tu WhatsApp de 10 dígitos");
    if(faltan.length){ error3("Falta " + faltan.join(" y ") + "."); (okNombre ? tel : nombre).focus(); return; }
    if(telefonoFalso(telefono10(st.tel))){ tel.setAttribute("aria-invalid", "true"); errorTel(); tel.focus(); return; }
    var m2 = num(st.m2);
    if(!(m2 > 0 && m2 <= M2_MAX)){ ir(2); return; }
    error3("");
    var s = SERVICIOS[st.servicio];
    var t = TAMANOS.filter(function(x){ return x.id === st.tam && x.m2 === m2; })[0];
    var datos = {
      flujo: "3pasos", opcion: s.opcion, nombre: st.nombre, direccion: st.colonia, telefono: st.tel, m2: m2,
      promociones: st.promos, sitio: document.getElementById("f3-sitio").value,
      origenTrafico: params.origen || params.utm_source, utmCampaign: params.utm_campaign, utmSource: params.utm_source,
      utmMedium: params.utm_medium, fbclid: params.fbclid
    };
    if(t) datos.aprox = t.id;
    // Regresó con Atrás y no cambió nada: la misma cotización (no otra)
    var firma = JSON.stringify([datos.opcion, datos.nombre, datos.direccion, telefono10(datos.telefono), m2, datos.aprox || "", datos.promociones]);
    if(st.res && st.firma === firma){ ir(4); return; }
    if(!crear){ error3("No pudimos conectar. Revisa tu conexión e inténtalo de nuevo, o escríbenos al 686 175 4812."); return; }
    enviando = true;
    var btn = document.getElementById("f3-enviar");
    btn.disabled = true; btn.innerHTML = '<span class="f3-giro" aria-hidden="true"></span> Calculando tu cotización…';
    var pequeno = m2 < M2_MIN;
    var llamada = pequeno ? crear(Object.assign({ accion: "pequeno" }, datos)) : crear(datos);
    llamada.then(function(r){
      var d = r.data || {};
      st.res = pequeno
        ? { pequeno: true, m2: m2, tam: t ? t.tit : "", servicio: st.servicio }
        : { codigo: d.codigo, folio: d.cot && d.cot.folio, total: d.cot && d.cot.granTotal, m2: m2, tam: t ? t.tit : "", servicio: st.servicio };
      st.firma = firma; st.nivel = 3; st.nivelEnviado = 0; persistir();
      // Si después abre su cotización en /c/ en esta pestaña, ahí se arma el PDF
      if(!pequeno && d.token){ try{ sessionStorage.setItem("cw_pdf_" + d.codigo, JSON.stringify({ token: d.token, cot: d.cot })); }catch(e){} }
      pixel("track", "Lead", { content_name: s.tit }, "lead-" + (d.codigo || ("p" + telefono10(st.tel) + "-" + Date.now())));
      enviando = false;
      ir(4);
    }).catch(function(err){
      console.error("[Cotizador 3 pasos]", err);
      enviando = false;
      btn.disabled = false; btn.textContent = "Ver mi cotización";
      var msg = err && err.code && /invalid-argument|resource-exhausted/.test(err.code) && err.message ? err.message
        : "No pudimos generar tu cotización. Revisa tu conexión e inténtalo de nuevo, o escríbenos al 686 175 4812.";
      if(/no parece real/.test(msg)) errorTel(); else error3(msg);
    });
  }

  // ═══ Paso 4: cotización, interés y WhatsApp ═══
  function mensajeWa(){
    var r = st.res, s = SERVICIOS[r.servicio];
    if(r.pequeno) return "Hola, soy " + st.nombre + ". Quiero cotizar un área pequeña con HOME by ROMSA. Servicio: " + s.tit + ", ≈" + m2Txt(r.m2) + " m².";
    return "Hola, soy " + st.nombre + ". Me interesa mi presupuesto de HOME by ROMSA (folio " + r.folio + "). Servicio: " + s.tit + ", ≈" + m2Txt(r.m2) + " m². Mi interés: " + NIVELES[st.nivel].txt + ".";
  }
  function urlWa(){ return "https://wa.me/" + WA_HOME + "?text=" + encodeURIComponent(mensajeWa()); }

  function paso4(){
    var r = st.res, s = SERVICIOS[r.servicio];
    var datos = '<ul class="f3-datos">'
      + '<li>Servicio: <b>' + esc(s.tit) + '</b> · ' + esc(s.sub) + '</li>'
      + '<li>Superficie: <b>≈' + esc(m2Txt(r.m2)) + ' m²</b></li>'
      + '<li>Tamaño elegido: <b>' + esc(r.tam || "Medida que escribiste") + '</b></li>'
      + '</ul>';
    if(r.pequeno){
      raiz.innerHTML = encabezado(4)
        + '<h1 class="f3-tit">Te cotizamos por WhatsApp</h1>'
        + '<div class="f3-card f3-res"><p class="f3-sub" style="margin:0;">Para áreas menores a ' + M2_MIN + ' m² un asesor te da el precio exacto. La visita técnica es sin costo.</p>' + datos + '</div>'
        + '<a class="f3-btn f3-wa" id="f3-wa" href="' + esc(urlWa()) + '" target="_blank" rel="noopener">' + ICO_WA + '<span>Escribir por WhatsApp</span></a>'
        + '<p class="f3-apoyo">Se abre WhatsApp con tus datos ya escritos. Solo toca enviar.</p>';
      document.getElementById("f3-wa").addEventListener("click", function(){ pixel("track", "Contact", {}, "contact-p-" + Date.now()); });
      return;
    }
    raiz.innerHTML = encabezado(4)
      + '<h1 class="f3-tit">Tu cotización está lista</h1>'
      + '<div class="f3-card f3-res">'
        + '<div class="f3-total-l">Total</div>'
        + '<div class="f3-total" id="f3-total">' + esc(pesos(r.total)) + '</div>'
        + datos
        + '<p class="f3-nota">' + esc(NOTA_LEGAL) + '</p>'
        + '<div class="f3-folio">Folio ' + esc(r.folio || "") + '</div>'
      + '</div>'
      + '<div class="f3-card f3-int">'
        + '<h2 id="f3-int-t">¿Qué tan interesado estás en el servicio?</h2>'
        + '<div class="f3-niveles" role="radiogroup" aria-labelledby="f3-int-t">'
        + [1, 2, 3, 4].map(function(n){
            return '<button type="button" role="radio" class="f3-nivel n' + n + '" data-nivel="' + n + '"><i aria-hidden="true"></i><span>' + esc(NIVELES[n].txt) + '</span></button>';
          }).join("")
        + '</div>'
        + '<p class="f3-desc" id="f3-desc" aria-live="polite"></p>'
      + '</div>'
      + '<a class="f3-btn f3-wa" id="f3-wa" href="#" target="_blank" rel="noopener">' + ICO_WA + '<span>Sí, me interesa mi presupuesto</span></a>'
      + '<p class="f3-apoyo">Se abre WhatsApp con tu cotización y tu nivel de interés ya escritos. Solo toca enviar.</p>'
      // Cotización completa: la misma página /c/ del cotizador de siempre (ahí se ve, se descarga el PDF y se comparte)
      + '<a class="f3-btn f3-sec" id="f3-pdf" href="/c/#' + encodeURIComponent(r.codigo) + '">' + ICO_PDF + '<span>Ver y descargar mi cotización (PDF)</span></a>'
      + '<p class="f3-apoyo">Puedes guardarla o compartirla.</p>'
      + '<button type="button" class="f3-link" id="f3-no">Por ahora no, gracias</button>';
    marcarNivel();
    raiz.querySelectorAll(".f3-nivel").forEach(function(b){
      b.addEventListener("click", function(){ cambiarNivel(Number(b.getAttribute("data-nivel"))); });
      b.addEventListener("keydown", function(e){
        if(e.key === "ArrowRight" || e.key === "ArrowLeft"){
          e.preventDefault();
          var n = Math.max(1, Math.min(4, st.nivel + (e.key === "ArrowRight" ? 1 : -1)));
          cambiarNivel(n); var x = raiz.querySelector('.f3-nivel[data-nivel="' + n + '"]'); if(x) x.focus();
        }
      });
    });
    document.getElementById("f3-wa").addEventListener("click", tocarWhatsApp);
    document.getElementById("f3-no").addEventListener("click", rechazar);
  }
  function marcarNivel(){
    raiz.querySelectorAll(".f3-nivel").forEach(function(b){
      var n = Number(b.getAttribute("data-nivel"));
      b.classList.toggle("lleno", n <= st.nivel);
      b.setAttribute("aria-checked", String(n === st.nivel));
      b.tabIndex = n === st.nivel ? 0 : -1;
    });
    var d = document.getElementById("f3-desc"); if(d) d.textContent = NIVELES[st.nivel].desc;
    var w = document.getElementById("f3-wa"); if(w) w.href = urlWa();
  }

  // Avisos al servidor (actualizan el lead de esta cotización)
  function avisar(evento, nivel){
    if(!crear || !st.res || !st.res.codigo) return Promise.resolve();
    return crear({ accion: "flujo3", codigo: st.res.codigo, evento: evento, nivel: nivel }).catch(function(e){ console.warn("[Cotizador 3 pasos]", evento, e); });
  }
  var tInteres = null;
  function cambiarNivel(n){
    if(!NIVELES[n] || n === st.nivel) return;
    st.nivel = n; persistir(); marcarNivel();
    if(n >= 3) pixel("trackCustom", "InteresAlto", { nivel: n }, "interes-" + st.res.codigo + "-" + n + "-" + Date.now());
    clearTimeout(tInteres);
    tInteres = setTimeout(function(){
      if(st.nivelEnviado === st.nivel) return;
      st.nivelEnviado = st.nivel; persistir();
      avisar("interes", st.nivel);
    }, 700);
  }
  function tocarWhatsApp(){
    var w = document.getElementById("f3-wa"); if(w) w.href = urlWa();   // el mensaje con el nivel actual
    clearTimeout(tInteres);
    pixel("track", "Contact", {}, "contact-" + st.res.codigo + "-" + Date.now());
    if(st.nivel >= 3) pixel("trackCustom", "InteresAlto", { nivel: st.nivel }, "interes-" + st.res.codigo + "-" + st.nivel + "-" + Date.now());
    st.nivelEnviado = st.nivel; persistir();
    avisar("whatsapp", st.nivel);
  }
  function rechazar(){
    clearTimeout(tInteres);
    avisar("rechazo");
    st.cerrado = true; persistir();
    pintarGracias();
  }
  function pintarGracias(){
    var r = st.res || {};
    raiz.innerHTML = '<div class="f3-top"><span class="f3-marca">HOME by ROMSA</span></div>'
      + '<div class="f3-card f3-gracias">'
        + '<h1 class="f3-tit">Gracias' + (st.nombre ? ", " + esc(st.nombre.split(" ")[0]) : "") + '</h1>'
        + '<p>Guardamos tu cotización' + (r.folio ? ' (folio ' + esc(r.folio) + ')' : '') + '.</p>'
        + '<p>Cuando quieras retomarla, escríbenos por WhatsApp al 686 175 4812.</p>'
      + '</div>';
    try{ sessionStorage.removeItem("cw3_form"); }catch(e){}
  }

  // La primera llamada a la función tarda más: se despierta al empezar
  var despierta = false;
  function despertar(){ if(despierta || !crear) return; despierta = true; crear({ accion: "ping" }).catch(function(){}); }
  ["pointerdown", "keydown"].forEach(function(ev){ window.addEventListener(ev, despertar, { once: true, passive: true }); });

  // Inicio: siempre en el paso guardado (1 si es nuevo); la dirección conserva los parámetros
  function limpio(){ return { paso: 1, servicio: "color", m2: "", tam: "", nombre: "", tel: "", colonia: "", promos: false, nivel: 3, res: null, firma: "" }; }
  if(st.cerrado){ st = limpio(); persistir(); }
  // "Cotizar otro piso" (desde la cotización completa, /cotiza/?flujo=3pasos&nuevo=1):
  // conserva nombre, WhatsApp, colonia y promociones; el servicio y los m² empiezan de nuevo
  var nuevo = /[?&]nuevo=1\b/.test(location.search);
  if(nuevo){
    // Si viene de una cotización del cotizador de siempre (o de un enlace), toma nombre, WhatsApp y dirección de ahí
    var g = leer("cw_form") || {};
    st = Object.assign(limpio(), { nombre: st.nombre || g.nombre || "", tel: st.tel || g.telefono || "", colonia: st.colonia || g.direccion || "", promos: !!(st.promos || g.promociones) });
    persistir();
    try{ history.replaceState(null, "", location.pathname + location.search.replace(/([?&])nuevo=1(&|$)/, function(m, a, b){ return b ? a : ""; })); }catch(e){}
  }
  // El paso de la dirección (#paso-N, p. ej. "Modificar" desde la cotización completa → #paso-3)
  var enHash = Number(((location.hash || "").match(/^#paso-(\d)$/) || [])[1] || 0);
  if(!nuevo && enHash >= 1 && enHash <= 4) st.paso = enHash;
  if(st.paso > 1 && !enHash) st.paso = 1;
  if(st.paso === 4 && !st.res) st.paso = 3;
  ir(st.paso, true);
})();
