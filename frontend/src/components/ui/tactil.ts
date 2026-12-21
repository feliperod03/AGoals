// Mínimo táctil de 44 px (M1a, H-40), definido en UN solo lugar.
//
// Se activa por TIPO DE PUNTERO (`pointer-coarse:` = `@media (pointer: coarse)`), no por ancho de pantalla:
// un teléfono o una tablet (puntero principal táctil) lo reciben; una laptop táctil o una ventana angosta de
// escritorio (puntero principal fino: mouse o touchpad) no cambian. La disposición de la navegación sí va por
// ancho (`md`): son dos ejes distintos.
//
// Se usa `min-*` y no `h-*`: convive con `h-10`, `size-9`, etc. sin pelear en `tailwind-merge` (gana el mayor).
// Tailwind detecta estas clases porque están escritas completas, como cadenas literales.

/** Alto mínimo de 44 px en táctil (botones con texto, enlaces, ítems de menú, chips). */
export const TACTIL = 'pointer-coarse:min-h-11'

/** Alto y ancho mínimos de 44 px en táctil (botones de solo ícono: «⋯», casilla de hecho, «Cerrar»). */
export const TACTIL_CUADRADO = 'pointer-coarse:min-h-11 pointer-coarse:min-w-11'
