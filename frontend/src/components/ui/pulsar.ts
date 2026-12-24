// Respuesta al pulsar (A1), definida en UN solo lugar, como `tactil.ts`. En táctil los `hover:` de Tailwind no se
// aplican: sin esto un toque no cambia nada hasta que responde la app.
//
// Reemplazan a `transition-colors`, no se suman: las dos escriben `transition-property` y una pisaría a la otra.
// El resaltado gris del navegador se quita aquí, así que solo desaparece donde hay respuesta propia.

/** Botones, chips y pestañas: se hunden un poco (con «reducir movimiento» queda solo el color). */
export const PULSAR =
  'transition-[color,background-color,border-color,opacity,scale] duration-(--dur-pulsar) motion-safe:active:scale-97 [-webkit-tap-highlight-color:transparent]'

/** Filas, celdas e ítems de menú: solo cambia el fondo. */
export const PULSAR_FONDO = 'transition-[background-color] duration-(--dur-pulsar) active:bg-line/40 [-webkit-tap-highlight-color:transparent]'

/** Botones vacíos que cubren un evento: un velo por encima del dibujo, nunca escala. */
export const PULSAR_VELO = 'transition-[background-color] duration-(--dur-pulsar) active:bg-tx/10 [-webkit-tap-highlight-color:transparent]'

/** Bloques con color propio (tareas en la línea de tiempo de Hoy). */
export const PULSAR_BLOQUE = 'transition-opacity duration-(--dur-pulsar) active:opacity-80 [-webkit-tap-highlight-color:transparent]'
