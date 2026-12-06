# Cotizador web HOME — romsaindustrial-obras.com/cotiza/

Página pública donde el cliente elige el cambio que quiere para su piso, escribe
nombre, dirección, WhatsApp y m², y recibe su cotización al momento.

## Editar la página desde el CRM

En **Cotizaciones → 🏠 Cotización automática → 🌐 Cotizador web — página pública**
(solo admin) se puede:

- **Copiar el enlace** o mandarlo por WhatsApp. Sirve para WhatsApp, Messenger,
  Instagram, etc.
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

Se guarda en `cotizador_publico/config`. Las fotos subidas van en
`cotizador_publico_fotos/{id}`. Cualquiera las lee sin sesión, documento por
documento, y solo un admin las cambia.

Sin configuración guardada, la página usa la de fábrica:

- agenda apagada;
- "Solo brillo" sin fotos;
- las otras 3 opciones con sus antes / después.

## Cómo funciona

1. **`/cotiza/`** (página pública). Hay 4 opciones, cada una con su antes / después:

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

3. La página arma el PDF con **el mismo generador del CRM**: carga `index.html`
   en un iframe oculto y llama `cotPdfPublico`. Después lo manda a
   **`cotizadorHomePdf`**, que lo guarda en Storage. Para eso usa un token de un
   solo uso que vence en 30 minutos.

4. La página redirige a **`/c/#código`**. Ahí el cliente ve, descarga y tiene el
   botón **QUIERO CONTINUAR CON EL PROCESO**: visita técnica (día y horario) o
   que lo contacte un asesor.

5. **`cotizadorHomeAgendar`** anota la solicitud en el lead (notas,
   `solicitudWeb` y próximo seguimiento = hoy). Después abre WhatsApp de HOME
   (686 175 4812) con el folio y los datos ya escritos.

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
