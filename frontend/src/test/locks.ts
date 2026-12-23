// Web Locks simulado para los tests (jsdom no los tiene). Un candado por nombre, con cola en orden de llegada e
// `ifAvailable` (se concede solo si nadie lo tiene NI lo espera), como en el navegador. Las «otras pestañas» se simulan
// con `sostenerDesdeOtraPestana`: comparten el mismo administrador, igual que las pestañas de un mismo origen.

type Callback = (lock: { name: string } | null) => unknown

export interface LocksSimulados {
  /** Toma el candado como si fuera otra pestaña. Devuelve cómo soltarlo. */
  sostenerDesdeOtraPestana: (nombre: string) => () => void
  /** ¿Alguien lo tiene ahora? */
  tomado: (nombre: string) => boolean
  /** Cuántas veces se pidió cada nombre (con o sin `ifAvailable`). */
  pedidos: string[]
}

export function simularLocks(): LocksSimulados {
  const tomados = new Set<string>()
  const esperas = new Map<string, Array<() => void>>()
  const pedidos: string[] = []

  async function ejecutar(nombre: string, cb: Callback): Promise<unknown> {
    tomados.add(nombre)
    try {
      return await cb({ name: nombre })
    } finally {
      const siguiente = esperas.get(nombre)?.shift()
      if (siguiente) siguiente() // sigue tomado: pasa directo al siguiente de la cola
      else tomados.delete(nombre)
    }
  }

  const locks = {
    request(nombre: string, opcionesOCb: { ifAvailable?: boolean } | Callback, quizasCb?: Callback): Promise<unknown> {
      pedidos.push(nombre)
      const opciones = typeof opcionesOCb === 'function' ? {} : opcionesOCb
      const cb = (typeof opcionesOCb === 'function' ? opcionesOCb : quizasCb) as Callback
      const ocupado = tomados.has(nombre) || (esperas.get(nombre)?.length ?? 0) > 0
      if (opciones.ifAvailable) return ocupado ? Promise.resolve().then(() => cb(null)) : ejecutar(nombre, cb)
      if (!ocupado) return ejecutar(nombre, cb)
      return new Promise<void>((r) => {
        const cola = esperas.get(nombre) ?? []
        cola.push(r)
        esperas.set(nombre, cola)
      }).then(async () => {
        try {
          return await cb({ name: nombre })
        } finally {
          const siguiente = esperas.get(nombre)?.shift()
          if (siguiente) siguiente()
          else tomados.delete(nombre)
        }
      })
    },
  }
  Object.defineProperty(navigator, 'locks', { configurable: true, value: locks })

  return {
    sostenerDesdeOtraPestana: (nombre) => {
      let soltar: () => void = () => {}
      void locks.request(nombre, () => new Promise<void>((r) => (soltar = r)))
      return () => soltar()
    },
    tomado: (nombre) => tomados.has(nombre),
    pedidos,
  }
}

/** Vuelve al jsdom de siempre (sin Web Locks). */
export function quitarLocks(): void {
  if (Object.prototype.hasOwnProperty.call(navigator, 'locks')) delete (navigator as unknown as Record<string, unknown>).locks
}
