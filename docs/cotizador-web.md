# Cotizador web HOME — romsaindustrial-obras.com/cotiza/

Página pública donde el cliente elige el cambio que quiere para su piso, escribe
nombre, dirección, WhatsApp y m², y recibe su cotización al momento.

## Editar la página desde el CRM

En **Cotizaciones → 🏠 Cotización automática → 🌐 Cotizador web — página pública**
(solo admin) se puede:

- **Copiar el enlace** o mandarlo por WhatsApp. El enlace con nombre es
  **romsaindustrial-obras.com/HOMEbyROMSA-Cotiza**: la carpeta
  `HOMEbyROMSA-Cotiza/` lleva a `/cotiza/` y trae la vista previa para WhatsApp.
  `404.html` también acepta `homebyromsa-cotiza` en minúsculas. Sirve para
  WhatsApp, Messenger, Instagram, etc.
- **Elegir el WhatsApp que recibe a los clientes** ("Apartar mi fecha",
  "Tengo una pregunta" y los de menos de 10 m²). Por default es 686 351 3988.
- **Copiar el mensaje sugerido** para mandar el enlace a quien pide información.
- **Prender o apagar la agenda de visita técnica.** Viene apagada.
  - Apagada: el botón "Quiero continuar" abre WhatsApp directo con un asesor.
  - Prendida: el cliente elige día y horario, o que lo contacten.
- **Editar cada opción:**
  - mostrarla u ocultarla;
  - cambiar el emoji, la etiqueta y el texto;
  - escoger las fotos de ANTES y DESPUÉS de la galería o **subir una foto**
    desde el teléfono o la computadora (se reduce sola a JPEG).

  Sin foto de DESPUÉS, la opción sale solo con texto.

Cada opción cotiza siempre su sistema (lo decide la función de Firebase); el
editor solo cambia cómo se ve.

En **📸 Antes / Después** (los pares que salen en la página del cliente) también
se pueden subir fotos. Las fotos subidas en cualquiera de los dos paneles quedan
disponibles en los dos.

Se guarda en `cotizador_publico/config`. Las fotos subidas van en
`cotizador_publico_fotos/{id}`. Cualquiera las lee sin sesión, documento por
documento, y solo un admin las cambia.

Sin configuración guardada, la página usa la de fábrica:

- agenda apagada;
- "Solo brillo" sin fotos;
- las otras 3 opciones con sus antes / después.

## Guardar cambios

En 🌐 Cotizador web y en 📸 Antes / Después nada se guarda hasta tocar
**💾 Guardar cambios**. La barra de abajo avisa "⚠️ Tienes cambios sin guardar".
Las fotos subidas se guardan al momento en la biblioteca, pero se asignan a la
opción o al par hasta que se guardan los cambios.

## Menos de 10 m²

No se cotiza en automático. La página muestra "Para áreas menores a 10 m² te
cotizamos directo por WhatsApp", con un botón al WhatsApp que recibe a los
clientes. La función también rechaza menos de 10 m².

## Avisos de cotización nueva (correo + WhatsApp)

Cada cotización web manda un aviso con folio, cliente, WhatsApp, dirección,
sistema, m² y total, y botones para escribirle al cliente y para ver su
cotización. El aviso espera como máximo 4 s. El resultado queda en
`cotizador_web/{código}.aviso` ("ok" o el error).

- **Correo**: sale por Gmail (smtp.gmail.com) con una *contraseña de
  aplicación*. Los secretos son `AVISO_CORREO_USUARIO` (la cuenta) y
  `AVISO_CORREO_CLAVE` (la contraseña de aplicación).
- **WhatsApp**: sale por CallMeBot, un servicio gratis pero no oficial. La
  llave se saca desde el WhatsApp que recibe los avisos y va en el secreto
  `CALLMEBOT_APIKEY`.
- Un secreto con `-` apaga ese canal.
- Los destinatarios se cambian en el CRM y se guardan en
  `crm_config/cotizador_avisos`, que no es público. Si no hay correos, el aviso
  llega a la misma cuenta que lo manda. El WhatsApp por default es 686 351 3988.

Para dar de alta los secretos (una sola vez, en la carpeta del repo):

```
firebase functions:secrets:set AVISO_CORREO_USUARIO --project romsa-industrial
firebase functions:secrets:set AVISO_CORREO_CLAVE --project romsa-industrial
firebase functions:secrets:set CALLMEBOT_APIKEY --project romsa-industrial
```

Después se vuelven a desplegar las funciones.

## "Ahora no, gracias" (por qué no avanza)

Debajo del botón verde ("Estoy interesado en el servicio") en `/c/` aparece "Ahora no, gracias". Abre
"¿Qué te detiene?" (`accion: "ahorano"`). Cada respuesta queda en el lead
(`motivoAhoraNo`, notas y próximo seguimiento). **No manda aviso**: se
revisa en Leads HOME. Hay una sola línea de "Ahora no" por cotización; si el
cliente cambia de opción, se reemplaza.

También queda en **Notas de seguimiento** de la cotización (autor
"Cotizador web"), una sola nota de "Ahora no" por cotización.

Avisos por correo y WhatsApp: solo de **cotización web nueva** y de
**prospecto de menos de 10 m²**.

### Navegación (← Modificar, Cotizar otro piso, ✕)

- `/c/` tiene arriba un círculo ‹ con "Modificar" debajo (izquierda) y la ✕
  (derecha); "↻ Cotizar otro piso" es un enlace debajo de "Ahora no, gracias":
  - **‹ Modificar**: solo si la cotización se hizo en esa misma pestaña. Regresa a
    `/cotiza/` con todo lleno; si no cambia nada y vuelve a enviar, abre la misma
    cotización (no crea otra).
  - **Cotizar otro piso** (`/cotiza/?nuevo=1`): conserva nombre, dirección,
    WhatsApp y promociones; la opción y los m² quedan en blanco. Desde un enlace
    abierto en otra pestaña lleva nombre y dirección del enlace.
  - **✕**: intenta cerrar la pestaña; si el navegador no lo permite (lo normal),
    muestra "¡Gracias por cotizar con HOME by ROMSA!" con el folio, "Volver a mi
    cotización" y "Cotizar otro piso".
- En `/cotiza/`, Paso 2 tiene "← Paso 1: cambiar opción" (sube a las opciones).
- Lo escrito se guarda en la pestaña (`sessionStorage`, `cw_form`): no se pierde
  con ← Modificar ni con el botón Atrás del navegador.

### Aviso "Desliza para ver tu cotización"

Las hojas de la cotización quedan abajo de la tarjeta y de Antes / Después. Al
abrir `/c/` sale una pastilla flotante abajo ("Desliza para ver tu cotización",
con flecha que rebota). Se quita en cuanto el cliente baja; si la toca, lo lleva
a las hojas. No sale si las hojas ya se ven o si taparía el botón verde
(celulares chicos).

### ¿No tienes las medidas? (tamaños aproximados)

Debajo de "Superficie a trabajar" en `/cotiza/` hay 4 tamaños: Cochera de 1 auto
(18 m²), Cochera de 2 autos (30 m²), Patio o terraza (40 m²) y Patio grande
(60 m²). Al elegir uno se llenan los m² y la cotización sale igual, en 1 minuto,
pero **marcada como aproximada**; nadie tiene que contestar a mano:

- Nota del PDF: "Medida aproximada (Cochera de 2 autos, 30 m²). Precio sujeto a
  confirmación en visita técnica (medidas, reparaciones o preparación especial)".
- `/c/` muestra "≈ 30 m²" y "Medida aproximada (…) · se confirma en la visita".
- Lead: `medidaAprox` y la nota con "(aprox.: …)". El aviso a ROMSA también lo dice.
- Si escribe otra medida o usa largo × ancho, deja de ser aproximada. El
  servidor solo la acepta si los m² son los del tamaño (`TAMANOS_APROX`).

### Interés del lead (Leads HOME)

La función anota `interesWeb: { clave, ts }` en el lead y el CRM lo muestra como
etiqueta (tabla, tarjetas, detalle, filtro "Interés" y la exportación):

| Etiqueta | Cuándo |
|---|---|
| 🔥 Interesado | Picó ESTOY INTERESADO en `/c/` |
| 🕐 Más adelante | "Ahora no" → es para más adelante |
| 💰 Presupuesto / ⚖️ Comparando precios | "Ahora no" por esos motivos |
| 👀 Solo quería idea | "Ahora no" → solo quería una idea |
| 👀 Solo cotizó | Recibió su cotización y no ha respondido |
| 📏 Menos de 10 m² | Pidió cotizar menos de 10 m² |

Gana la última respuesta. Los leads Ganado/Perdido no llevan etiqueta. Los leads
anteriores sin `interesWeb` se deducen de `solicitudWeb`, `motivoAhoraNoClave` y
`totalWeb`.

### Cotizaciones automáticas hechas en el CRM

Sus enlaces `/c/` también tienen **Estoy interesado en el servicio** (apartar fecha) y **Ahora no,
gracias** (los enlaces viejos sin cotización ligada solo tienen el PDF y
"Tengo una pregunta"):

- El WhatsApp es el mismo que se elige en el CRM para el cotizador web
  (por default 686 351 3988), y la agenda también se prende o apaga ahí.
- La nota de abajo sigue diciendo "Precio cerrado".
- La respuesta se anota en las notas de seguimiento de la cotización y en
  las notas del lead: el que tiene ligada esa cotización o, si no hay, uno
  abierto con el mismo teléfono. Si no hay lead, solo queda en la cotización.
- La primera respuesta crea `cotizador_web/{código}` con `origen: "crm"`
  (contadores, cotización y lead). Ese registro no tiene token, así que no
  sirve para subir PDF.

| Respuesta | Lo que ve el cliente | Próximo seguimiento |
|---|---|---|
| Es para más adelante → en 1 mes / en 3 meses | "Te escribimos en 1 mes" | 30 / 90 días |
| Es para más adelante → Yo los busco | "Aquí tienes tu cotización cuando la necesites" | ninguno |
| Fuera de mi presupuesto | Pago a 3, 6, 9 y 12 meses con su total (tasas de Mercado Pago del PDF) | 7 días |
| Comparando precios | Precio cerrado después de la visita, supervisión, materiales de primera calidad, garantía de 12 meses | 3 días |
| Solo quería una idea del costo | "Guarda este enlace: tu precio vale 30 días" | 15 días |

Todas las respuestas traen el botón verde para apartar fecha.

## Prospectos (Leads HOME)

- Cada cotización web guarda en el lead teléfono, dirección, `m2`,
  `sistemaWeb`, `totalWeb`, folio y `promociones`.
- `promociones` sale de la casilla "Quiero recibir promociones…" del
  formulario. Está desmarcada por default y se puede cambiar en el detalle del
  lead. Es solo informativa: las plantillas de **promoción** se pueden mandar a
  todos los leads con teléfono, aunque no la hayan marcado.
- `promocionesBaja`: el lead pidió no recibir promociones (por ejemplo,
  respondió "BAJA"). Se marca en el detalle del lead o con el botón **🚫 BAJA**
  al enviar una promoción. A esos leads nunca se les manda una promoción; los
  mensajes de seguimiento sí les llegan. El filtro "Promociones" tiene la opción
  "🚫 Pidió no recibir".
- Los de **menos de 10 m²** también quedan como lead (`accion: "pequeno"`,
  etapa *Nuevo*). Si el prospecto ya tenía una cotización, sus datos no se
  tocan.
- En la tabla de Leads HOME se ven dirección, m² · total y promociones. La
  búsqueda también encuentra por colonia.
- **⬇️ Exportar a Excel** descarga los leads filtrados en CSV (UTF-8, se abre
  directo en Excel).

## Origen del prospecto (anuncios) y Meta Pixel

- El enlace del cotizador puede traer `?origen=…`, `?utm_source=…` y
  `?utm_campaign=…`. Ejemplo:
  `romsaindustrial-obras.com/cotiza/?origen=anuncio_trafico&utm_campaign=promo_dic`.
- La página los lee al abrir y los guarda en la pestaña (`sessionStorage`
  `cw_origen`), para que no se pierdan con "Cotizar otro piso" o al regresar.
- Se guardan en el lead como:
  - `origenTrafico`: el valor de `origen`; si no viene, el de `utm_source`.
  - `utm_campaign`.
- Si no vienen en el enlace, quedan vacíos.
- Se limpian de símbolos y se cortan a 60 caracteres.
- No se usa el campo `origen`: ya existe (`"web"` / `"cotizacion"`) y el CRM
  depende de él.
- Lead que ya existía: el origen solo se llena si no tenía uno; nunca se
  sobreescribe.
- En **Leads HOME** hay una columna **Origen** (después de Canal, con la campaña
  abajo) y un filtro **Origen**. El filtro muestra los orígenes que existen en
  los leads, más "Sin origen".
- **⬇️ Exportar a Excel** incluye **Origen** y **Campaña** después de Canal, y
  respeta todos los filtros (también el de Origen).
- **Meta Pixel:** el ID va en `cotiza/index.html` (`window.META_PIXEL_ID`, solo
  números). ID actual: `652726222185289`.
  - Vacío: no se carga nada de Facebook.
  - Con ID: manda `PageView` al abrir y `Lead` cuando el lead se guarda con
    éxito (al generar la cotización y en "menos de 10 m²").
  - Antes de abrir la cotización hay una pausa de 0.6 s para que el evento
    alcance a salir.

## Cómo funciona

1. **`/cotiza/`** (página pública). Hay 4 opciones en un mosaico de 2 × 2,
   cada una con su antes / después:

   | Opción | Sistema |
   |---|---|
   | ✨ Solo brillo, mi piso se ve opaco | Renovación de brillo - Poliuretano clear |
   | 🎨 Cambiar el color, se ve deslavado o descascarado | Renovación de piso estampado - Color |
   | 🔁 Renovar mi piso estampado con brillo | Renovación de piso estampado - Brillo |
   | 🏠 Piso de concreto interior o exterior | Sistema Grind and Seal - Brillo |

2. **`cotizadorHomeCrear`** (Cloud Function) hace lo mismo que la Cotización
   automática con *sin reparaciones* y *preparación baja*. Crea:
   - el costeo;
   - la cotización HOME, con la nota "Precio sujeto a confirmación en visita técnica…";
   - el enlace `/c/#FOLIO-XXXX`;
   - el lead en Leads HOME (canal **Cotizador web**, etapa *Cotización enviada*).

   Si ya hay un lead abierto con ese WhatsApp, actualiza ese mismo lead.

   Los costos nunca salen al navegador.

3. En cuanto se crea la cotización (1 a 2 segundos), la página abre
   **`/c/#código`**. El cliente ya ve su total, el antes / después y el botón
   **QUIERO CONTINUAR CON EL PROCESO**.
4. Mientras, en esa misma página, se arman las hojas con **el mismo generador
   del CRM**: se carga `index.html` en un iframe oculto y se llama
   `cotHojasPublico`. Las hojas son JPEG de 1240 px y se mandan a
   `cotizadorHomeCrear` con `accion: "hojas"` y un token de un solo uso que
   vence en 30 minutos. El servidor arma con ellas el PDF y lo guarda en
   Storage; luego aparecen las hojas y el botón de descarga.

   `/cotiza/` le pasa a `/c/` el token y la cotización por `sessionStorage`,
   así que solo funciona en esa misma pestaña. Si el cliente cierra la página
   antes de que termine, la cotización queda sin PDF. Se puede sacar el PDF
   desde el CRM.
5. **"Quiero continuar"** (`accion: "agendar"`) anota la solicitud en el lead:
   notas, `solicitudWeb` y próximo seguimiento = hoy. Después abre WhatsApp de
   HOME (686 175 4812) con el folio y los datos ya escritos.

### Para que responda rápido

- En cuanto el cliente toca la página, se manda `accion: "ping"` para despertar
  la función mientras escribe sus datos.
- Al mismo tiempo se baja el generador de PDF (`/index.html`) al caché del
  navegador.
- Las hojas y la agenda pasan por la misma función (`cotizadorHomeCrear`), que
  ya está encendida.
- La función lee en paralelo el límite, el catálogo, el antes / después y el lead.
- `cotizadorHomePdf` y `cotizadorHomeAgendar` siguen existiendo para páginas
  viejas que estén en caché.

### Protecciones

- Campo trampa para bots.
- Validación en el servidor:
  - WhatsApp de 10 dígitos;
  - de 1 a 500 m²;
  - el texto se limpia de HTML.
- Límites de cotizaciones:
  - 6 por hora y 20 por día desde la misma conexión;
  - 300 al día en total.
- La función nunca regresa costos ni utilidad.
- Las colecciones `cotizador_web` (token y vínculos) y `cotizador_web_limites`
  solo las puede leer un admin en el CRM.

### Rangos de la receta (por m²)

| m² | Materiales (Easy y diluyente) | Consumibles | Supervisor ($1,000/día) |
|---|---|---|---|
| 1–19 | 100% | $500 | 1 día |
| 20–40 | 80% | $800 | 2 días |
| 41–80 | 70% | $800 | 2 días |
| 81–149 | 50% | $1,000 | 3 días |
| más de 149 | se usan los de 81–149 y el lead queda marcado "⚠️ revisar el costeo" | | |

La mano de obra está fija en $135 de costo y $270 de precio.

### Botón para cerrar

En `/c/`, el botón verde dice **ESTOY INTERESADO / EN EL SERVICIO** en dos
renglones (Montserrat, centrado, ícono de WhatsApp a la izquierda). Abajo, en
un solo renglón y en mayúsculas y minúsculas: "Apartar fecha - Visita técnica
sin costo". Debajo del botón dice "Cotización válida por 15 días" (las
cotizaciones automáticas HOME, del CRM y web, salen con vigencia de 15 días).

El mensaje que llega a WhatsApp trae folio, concepto, m² y total, y pregunta por
fechas para la visita técnica sin costo.

### Etiquetas en el CRM

En las listas de Costeos y Cotizaciones aparece:

- **🌐 Cotización web** si la pidió el cliente en `/cotiza/`;
- **⚡ Cotización automática** si se hizo en el CRM.

### Si cambia la receta

Las constantes de la receta están copiadas en `functions/cotizador.js`:
`RECETAS_HOME`, tramos, MO, condiciones HOME y antes / después.

Si cambian en `index.html`, hay que cambiarlas también ahí y volver a desplegar
las funciones. La prueba `docs/pruebas/cotizador-web/prueba_cotizador_web.js`
compara, línea por línea, el resultado de la función con el de la Cotización
automática del CRM.

## Publicarlo (en este orden)

1. **Reglas de Firestore**: en la consola de Firebase → Firestore → Reglas, pega
   `firestore.rules` de main y publica. Trae los bloques nuevos `cotizador_web`.
2. **Funciones** (con Firebase CLI, en la carpeta del repo):
   ```
   cd functions
   npm install
   cd ..
   firebase deploy --only functions:cotizadorHomeCrear,functions:cotizadorHomePdf,functions:cotizadorHomeAgendar --project romsa-industrial
   ```
   Un deploy de funciones que ya existen no cambia su acceso público. Ese
   acceso solo se configura con los comandos de Cloud Shell de abajo.
   Las tres funciones tienen que quedar **públicas**. La organización de Google
   no permite dar acceso a `allUsers` (Domain restricted sharing), así que se
   abrieron con Cloud Shell, un comando por función. Ya está hecho; solo se
   repite si una función se borra y se vuelve a crear:
   ```
   gcloud run services update cotizadorhomecrear --region=us-central1 --project=romsa-industrial --no-invoker-iam-check
   gcloud run services update cotizadorhomepdf --region=us-central1 --project=romsa-industrial --no-invoker-iam-check
   gcloud run services update cotizadorhomeagendar --region=us-central1 --project=romsa-industrial --no-invoker-iam-check
   ```
   Para comprobar sin crear nada (debe responder `INVALID_ARGUMENT`):
   ```
   curl -s -X POST -H "Content-Type: application/json" -d '{"data":{}}' https://us-central1-romsa-industrial.cloudfunctions.net/cotizadorHomeCrear
   ```
3. **Página**: al hacer el merge del PR, GitHub Pages publica `/cotiza/` y los
   cambios de `/c/`.

   Haz el merge *después* del paso 2. Si no, la página no encuentra las
   funciones y muestra "No pudimos generar tu cotización".

Liga para compartir: **https://romsaindustrial-obras.com/cotiza/**

## Origen corto `?o=` (los dos cotizadores)

Para enlaces cortos en anuncios, bio y estados: `romsaindustrial-obras.com/cotiza/?o=fr`.

| Sigla | Origen guardado en el lead (`origenTrafico`) |
|---|---|
| `fr` | `anuncio_fracc` |
| `tr` | `anuncio_trafico` |
| `ms` | `anuncio_mensajes` |
| `rl` | `reel_organico` |
| `ig` | `bio_instagram` |
| `es` | `estado_whatsapp` |

- Una sigla que no está en el mapa se guarda tal cual (limpia de símbolos). Se aceptan mayúsculas.
- Prioridad: `?origen=` manda sobre `?o=`, y `?o=` sobre `?utm_source=`. `utm_campaign`, `utm_source` y `utm_medium` siguen igual.
- El mapa está en `cotiza/index.html` (`window.ORIGEN_SIGLAS`). Para agregar una sigla, se agrega ahí.

## Flujo de 3 pasos (`/cotiza/?flujo=3pasos`)

Flujo nuevo para celular (tráfico de anuncios de Meta). Mismo cálculo de precio, mismo folio y mismas colecciones que el cotizador de siempre.

- **Cuál se muestra:** `window.DEFAULT_FLOW` en `cotiza/index.html`.
  - `"3pasos"` (predeterminado desde diciembre de 2026): el flujo nuevo, también en los enlaces sin `flujo` (anuncios, reels, HOMEbyROMSA-Cotiza).
  - `"actual"`: el cotizador de siempre, que sigue disponible con `?flujo=viejo` (o `?flujo=actual`).
  - `?flujo=3pasos` o `?flujo=actual` en el enlace fuerzan uno u otro.
  - Para regresar al de siempre como predeterminado, cambia **solo esa constante** a `"actual"`.
  - En la cotización completa de una cotización hecha con el de siempre: "Modificar" lleva a `/cotiza/?flujo=actual` (sus datos). "Cotizar otro piso" abre el predeterminado, con nombre, WhatsApp y dirección.
- **Archivos:**
  - `cotiza/flujo3.js` y `cotiza/flujo3.css`.
  - Fotos en `cotiza/img/`: `antes_despues.jpg` (Color) y `brillo_antes_despues.jpg` (Brillo).
  - `cotiza/aviso-privacidad/` (borrador, `noindex`).
- **Pasos:**
  1. Color o Brillo. Color = opción `color` (Renovación de piso estampado - Color). Brillo = `estampado-brillo` (Renovación de piso estampado - Brillo).
  2. m², o un tamaño aproximado (los mismos de `TAMANOS_APROX`).
  3. Nombre, WhatsApp, colonia opcional (se guarda en `direccion`) y promociones. Ya no se pide calle.
  4. Total, nivel de interés (1-4), WhatsApp (`wa.me/526861754812`), "Ver y descargar mi cotización (PDF)" o "Por ahora no, gracias".
     - El botón del PDF abre la cotización completa `/c/#código` en la misma pestaña. Ahí se ve, se descarga y se comparte, y se arma el PDF y las hojas (también para el CRM). Con Atrás se regresa al paso 4.
     - En esa cotización completa, si se hizo en el flujo de 3 pasos en la misma pestaña:
       - "Modificar" lleva a `/cotiza/?flujo=3pasos…#paso-3` con sus datos. Sin cambios, muestra la misma cotización.
       - "Cotizar otro piso" lleva a `/cotiza/?flujo=3pasos…&nuevo=1`: paso 1, conservando nombre, WhatsApp, colonia y promociones.
       - Los dos llevan los parámetros del anuncio.
  - Menos de 10 m²: se guarda el lead (`accion: "pequeno"`) y se ofrece WhatsApp con un asesor.
- **Parámetros del anuncio:** `origen`, `utm_source`, `utm_campaign`, `utm_medium` y `fbclid`.
  - Se guardan en la pestaña (`sessionStorage` `cw3_params`) y siguen en la dirección en todos los pasos.
  - Van al lead como `origenTrafico` (igual que hoy), `utm_campaign`, `utm_source`, `utm_medium` y `fbclid`.
- **Campos nuevos (lead; `flujo` y `servicio_tipo` también en la cotización):**
  - `flujo: "3pasos"`
  - `servicio_tipo`: `"color"` o `"brillo"`
  - `interes_nivel` (1-4): se actualiza en el mismo lead, con merge.
  - `whatsapp_tocado` y `whatsapp_tocado_en`
  - `rechazo_cotizacion` y `rechazo_cotizacion_en`
- **Interés en Leads HOME** (`interes_nivel` → `interesWeb.clave`):

  | Nivel | Clave | Etiqueta en el CRM |
  |---|---|---|
  | 1 | `idea` | "Solo quería idea" |
  | 2 | `lo_comparando` | "Lo está comparando" (nueva) |
  | 3 | `interesado` | "🔥 Interesado" (la que ya existía) |
  | 4 | `agendar_visita` | "📅 Quiere agendar visita" (nueva; resaltada en el tablero) |

  - "Por ahora no" → `despues` ("Más adelante").
  - Al crear la cotización el interés queda "Solo cotizó" hasta que la persona cambia la barra o toca WhatsApp.
- **Servidor:**
  - `cotizadorHomeCrear` acepta `flujo: "3pasos"`: colonia opcional, solo Color o Brillo.
  - La acción `flujo3` (con el código de la cotización) registra `interes`, `whatsapp` o `rechazo`. Tiene un máximo de 60 eventos por cotización.
- **Meta Pixel** (solo se agregan eventos):
  - `Lead` al crear la cotización, con `eventID` `lead-<código>`.
  - `Contact` al tocar WhatsApp.
  - `InteresAlto` (personalizado) cuando el nivel es 3 o 4, al cambiarlo o al tocar WhatsApp.
  - Si el Pixel está bloqueado, el flujo funciona igual.
- **PDF:** se arma al abrir `/c/#código` con "Ver y descargar mi cotización (PDF)", con el mismo token de un solo uso que el cotizador de siempre (guardado en la pestaña).
- **Prueba:** `docs/pruebas/cotizador-web/prueba_flujo_3pasos.js`, con emuladores.

## Leads que vuelven a cotizar (mismo teléfono)

Aplica a los dos cotizadores y a "menos de 10 m²".

- **Búsqueda:** el lead se busca por los últimos 10 dígitos del teléfono, en los formatos en que se ha guardado (`6865557777`, `52…`, `+52 686 555 7777`, `686-555-7777`…).
  - Primero se usa un lead abierto; si no hay, el cerrado más reciente. No se crea un duplicado.
  - Un **Perdido** se reabre: pasa a "Cotización enviada", o a "Nuevo" en menos de 10 m². Un **Ganado** no cambia de etapa.
- **Se actualiza en el lead:**
  - `ultima_actividad_en` = ahora.
  - `cotizaciones_count` + 1. Los leads anteriores sin el campo cuentan su cotización previa.
  - El resumen de la última cotización: `servicio`, m², `totalWeb`, `sistemaWeb`, folio y medida aproximada.
  - `proximoSeguimiento` = hoy, solo si estaba vencido o vacío.
  - Una nota "🔁 Volvió a cotizar".
- **No cambian:** `fechaContacto`, `origenTrafico` ni `utm_campaign` originales. El origen de cada visita queda en el **Historial**, con una entrada `{ tipo: "cotizacion", fecha, folio, origen, m2, total }` por cotización.
- **Interés:** se conserva el más alto. Si ya tenía nivel (idea, comparando, interesado, agendar visita), no regresa a "Solo cotizó". En el flujo de 3 pasos, `interes_nivel_previo` impide que la barra lo baje.
- **Leads nuevos:** igual que antes, con `cotizaciones_count: 1`, `ultima_actividad_en` y la entrada en el Historial.
- **Aviso (correo y WhatsApp):** el mismo de siempre, con "🔁 Volvió a cotizar (N cotizaciones)".
- **Leads HOME:**
  - La tabla y el tablero se ordenan por `ultima_actividad_en` (si no hay, por `fechaContacto`).
  - Con 2 o más cotizaciones se ve la etiqueta "🔁 Volvió a cotizar (N)".
  - Con 3 o más, la fila o tarjeta se resalta en azul.

## PDF en el celular (navegador de Facebook / Instagram)

El enlace de los anuncios abre dentro de la app de Facebook o Instagram, y su
navegador no baja archivos: antes, "Descargar PDF" no hacía nada. Ahora, en `/c/`:

- **iPhone fuera de Safari** (apps, Chrome…): "Descargar PDF" abre la hoja de
  Compartir del teléfono con el archivo PDF ("Guardar en Archivos", WhatsApp…).
  Si el teléfono pide otro toque, el botón dice "Listo: toca otra vez para guardar el PDF".
- **Android dentro de la app**: aparece el aviso "Para guardar el PDF, ábrelo en
  tu navegador" con "Abrir en mi navegador" (abre la misma cotización en Chrome
  con `/c/?c=CÓDIGO`) y "Recibir el PDF por WhatsApp" (con el folio).
- **Chrome / Safari normales**: se baja como siempre, con su nombre.
- `/c/?c=CÓDIGO` abre la cotización y queda como `/c/#CÓDIGO`.


## Candado de WhatsApp (números inventados)

`/cotiza/` (los dos flujos) y la función `cotizadorHomeCrear` (cotizar y
"menos de 10 m²") rechazan los números inventados con el mensaje "Revisa tu
WhatsApp: ese número no parece real…" y no crean lead. Se rechaza un número de
10 dígitos (sin el 52 / 521) si:

- empieza con 0 o 1 (ninguna lada de México empieza así);
- tiene todos los dígitos iguales (5555555555) o alternados (6868686868);
- es una escalera (1234567890, 9876543210);
- sus 7 últimos dígitos son iguales o en escalera (686 000 0000, 686 123 4567).

No hay código de verificación: un número inventado que parezca real pasa.

En Leads HOME (tabla y tablero), junto al teléfono:

- **⚠️ Número falso**: cumple la regla de arriba (sirve para los leads que ya estaban);
- **⚠️ Revisar número**: posible pero raro (los 7 últimos con solo 2 dígitos
  distintos o 5 iguales seguidos, p. ej. 686 100 0001).
