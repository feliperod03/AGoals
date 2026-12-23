// Candados entre pestañas con Web Locks (`navigator.locks`). Sin la API (navegadores viejos, jsdom) no hay exclusión
// entre pestañas: quien llama decide qué hacer (la cola sigue con su guardia en memoria; las ideas no adoptan huérfanos).

function locks(): LockManager | null {
  try {
    const l = typeof navigator === 'undefined' ? undefined : navigator.locks
    return l && typeof l.request === 'function' ? l : null
  } catch {
    return null
  }
}

export function hayWebLocks(): boolean {
  return locks() !== null
}

/**
 * Hace `trabajo` con el candado si está libre YA (`ifAvailable`); si otra pestaña (o esta) lo tiene, no hace nada y
 * devuelve `false`. Sin Web Locks hace el trabajo sin candado.
 */
export async function conCandado(nombre: string, trabajo: () => Promise<void> | void): Promise<boolean> {
  const l = locks()
  if (!l) {
    await trabajo()
    return true
  }
  return l.request(nombre, { ifAvailable: true }, async (lock) => {
    if (!lock) return false
    await trabajo()
    return true
  })
}

/**
 * Pide el candado (espera su turno, sin `ifAvailable`) y lo sostiene hasta llamar a la función que devuelve. Se puede
 * soltar antes de que se conceda: entonces, al concederse, se suelta en el acto. Sin Web Locks no hace nada.
 * `alObtener` avisa cuando se concede (o enseguida, sin Web Locks).
 */
export function sostenerCandado(nombre: string, alObtener?: () => void): () => void {
  const l = locks()
  if (!l) {
    alObtener?.()
    return () => {}
  }
  let soltar: () => void = () => {}
  let suelto = false
  const liberado = new Promise<void>((r) => {
    soltar = r
  })
  void l
    .request(nombre, () => {
      alObtener?.()
      return liberado
    })
    .catch(() => undefined)
  return () => {
    if (suelto) return
    suelto = true
    soltar()
  }
}
