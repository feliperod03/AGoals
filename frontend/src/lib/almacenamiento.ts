// Prioridad del almacenamiento (regla A de S2): lo escrito por el usuario (la cola de pendientes y los borradores de
// ideas) manda sobre la copia de los datos del servidor, que es un duplicado. Vive en `lib/` para que `sesion/`,
// `pendientes/` e `ideas/` la usen sin importar de `features/copia/`.

/** Prefijo de las copias: `agoals:copia:<usuarioId>:<lista>`. */
export const PREFIJO_COPIA = 'agoals:copia:'

let generacion = 0

/**
 * Sube con cada borrado TOTAL de las copias («Salir» y la regla A). Un volcado programado antes no escribe: lo que
 * traía ya no debe volver al disco.
 */
export function generacionCopias(): number {
  return generacion
}

function almacen(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function clavesDeCopia(s: Storage): string[] {
  const claves: string[] = []
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i)
    if (k?.startsWith(PREFIJO_COPIA)) claves.push(k)
  }
  return claves
}

/**
 * Borra las copias. Sin `excepto`, todas, y sube la generación (cancela un volcado pendiente). Con `excepto`, solo las
 * de los OTROS usuarios y sin tocar la generación (un volcado válido del usuario de la sesión sigue en pie).
 */
export function borrarCopias(opciones?: { excepto?: number }): void {
  const excepto = opciones?.excepto
  if (excepto === undefined) generacion++
  const s = almacen()
  if (!s) return
  try {
    const propio = excepto === undefined ? null : `${PREFIJO_COPIA}${excepto}:`
    for (const k of clavesDeCopia(s)) {
      if (propio === null || !k.startsWith(propio)) s.removeItem(k)
    }
  } catch {
    // Nada que hacer: lo ilegible se descarta al leer.
  }
}

/** ¿Hay alguna copia guardada de este usuario? (Para el botón de la pantalla de carga; no comprueba que sea legible.) */
export function hayCopiaDe(usuarioId: number): boolean {
  const s = almacen()
  if (!s) return false
  try {
    const propio = `${PREFIJO_COPIA}${usuarioId}:`
    return clavesDeCopia(s).some((k) => k.startsWith(propio))
  } catch {
    return false
  }
}

/**
 * `setItem` de algo que el usuario escribió. Si falla (cuota llena), borra TODAS las copias y reintenta UNA vez; si
 * vuelve a fallar, lanza y quien llama hace lo de siempre.
 */
export function escribirConPrioridad(s: Storage, clave: string, valor: string): void {
  try {
    s.setItem(clave, valor)
  } catch {
    borrarCopias()
    s.setItem(clave, valor)
  }
}

/** Solo para los tests. */
export function reiniciarAlmacenamiento() {
  generacion = 0
}
