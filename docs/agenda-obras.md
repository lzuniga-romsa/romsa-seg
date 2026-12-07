# Agenda de obras (AG-14)

Calendario de obras en el CRM. Una obra puede durar uno o varios días y puede estar
ligada o no a una cotización. Se ve en el inicio del CRM (tarjeta "Agenda de obras"
con los próximos 7 días, debajo de Dashboard General) y en su propia pantalla.

## Tipo, marca y búsqueda

- **Tipo**: 🏗️ Obra, 📐 Visita técnica o 🤝 Cita. Las visitas y citas llevan su ícono
  en el calendario.
- **Marca**: ROMSA Industrial (azul), HOME by ROMSA (terracota) o RACKLINE (azul marino).
  - Se elige sola si se liga una cotización (según su modalidad).
  - Pone el color en el calendario y la etiqueta en el detalle.
  - El correo, el mensaje de WhatsApp y la página `/a/` salen con esa marca y ese tipo
    ("Visita técnica agendada · HOME by ROMSA").
- **Cotización**: se busca tecleando folio, cliente, obra, dirección o teléfono (sin
  importar acentos; todas las palabras deben aparecer). Al elegirla queda como etiqueta
  con "Quitar".

## Qué muestra

- **Obras agendadas** (`obras_agenda/{id}`), con estos datos:
  - obra, cotización (opcional), fechas (del / al), hora, cliente, dirección;
  - cuadrilla (pone el color) y notas;
  - personas invitadas.
- **Cotizaciones aceptadas / en obra / cerradas con fechas de obra**: aparecen
  solas, marcadas "Desde Cotizaciones" (antes estaban en Cotizaciones → Calendario,
  que ahora abre esta Agenda).
  - Si una obra de la agenda está ligada a esa cotización, no se repite.
- En celular, el mes muestra puntos por día; abajo aparece el detalle del día elegido.

## Personas invitadas y confirmación de asistencia

- Cada persona lleva nombre y correo y/o celular de 10 dígitos.
- Al guardar la obra, cada persona recibe un código y una invitación pública:
  `agenda_invitaciones/{código}`.
  - La invitación trae obra, fechas, hora, dirección, notas y su respuesta.
  - **No** trae el correo ni el celular; esos datos se quedan en la obra.
- **Al guardar**, el correo con el enlace sale solo a quien tenga correo (si es nuevo,
  si cambió su correo o si cambió la fecha). Se puede apagar con la casilla
  "Al guardar, mandar el correo…".
- A quien solo tiene celular hay que mandarle el WhatsApp a mano: el CRM avisa "Falta
  mandarle el enlace por WhatsApp a …" hasta que se toque **💬 Enviar por WhatsApp**.
- Botones por persona en el CRM:
  - **✉️ Enviar correo**: la Cloud Function `cotizadorHomeCrear` (acción
    `agendaInvitar`) manda el correo desde la cuenta de avisos, con el botón
    "Confirmar asistencia".
    - Solo con sesión del CRM; el rol `editor_fotos` no puede.
  - **💬 WhatsApp**: abre el chat con el mensaje y el enlace ya escritos; solo falta
    darle Enviar.
    - No es automático: el WhatsApp automático a cualquier número requiere un
      servicio de pago.
  - **🔗 Copiar enlace**.
- La persona abre `romsaindustrial-obras.com/a/#CÓDIGO`, sin cuenta, y elige:
  - **Sí, confirmo**, o
  - **No puedo**, con un comentario opcional.
- Puede cambiar su respuesta. En el CRM se ve al momento: ✅ Confirmó /
  ❌ No puede / ⏳ Pendiente.
- **Si cambias la fecha o la hora**, todas las respuestas vuelven a "pendiente" y
  hay que reenviar el enlace.
- **Si quitas a una persona o eliminas la obra**, su enlace dice "Este enlace ya no
  está disponible".

## Reglas (`firestore.rules`)

- `agenda_invitaciones`:
  - `get` público, con el código exacto (no se puede listar).
  - Sin sesión solo se pueden cambiar `estado` ("confirmado" | "no"),
    `respondidoEn` y `comentario`.
  - Con sesión (no `editor_fotos`) se lee y se escribe todo.
- `obras_agenda`: entra en el bloque general (solo con sesión).

## Despliegue

1. Reglas: `firebase deploy --only firestore:rules`.
2. Función: `firebase deploy --only functions:cotizadorHomeCrear`.
3. Publicar la página (merge y fast-forward de la rama de GitHub Pages).

## Prueba

`docs/pruebas/agenda/prueba_agenda.js` (emuladores, nunca producción): 50/50.
