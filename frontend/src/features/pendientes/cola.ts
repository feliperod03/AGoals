import { ApiError } from '@/api/client'
import { aIsoConDesfase } from '@/lib/fechas'
import {
  atribuir,
  avisarCambio,
  borrarPendiente,
  escribirPendiente,
  leerAtribuidos,
  leerPendiente,
  leerPendientes,
  nuevoElemento,
  pedirPersistencia,
  suscribirPendientes,
} from './almacen'
import { buscarCreado, idDeRespuesta } from './conciliar'
import type { NuevoPendiente, Pendiente, Resultado, TipoPendiente } from './tipos'

// La cola de pendientes, sin React. Por elemento: (1) escribirlo; (2) anotar `intento` ANTES del POST; (3) POST; (4)
// borrarlo solo con un 2xx legible con `id` (antes se atribuye ese id al elemento). Un elemento con `intento` previo no
// se repite a ciegas: primero se concilia con la lista fresca. Regla: nunca se pierde lo escrito; ante la duda, mejor un
// duplicado que una pérdida.

/** El POST (y el GET para conciliar) de la cola espera como mucho esto (el arranque en frío del servidor tarda 13–20 s). */
export const TIEMPO_MAXIMO_POST_MS = 45_000

export interface Dependencias {
  /** POST del elemento (con su tiempo máximo). Devuelve la respuesta del servidor. */
  crear: (elemento: Pendiente) => Promise<unknown>
  /** GET fresco de la lista de ese tipo (para conciliar). */
  listar: (tipo: TipoPendiente) => Promise<readonly unknown[]>
  /** Tras un envío: invalidar lo mismo que hoy. */
  alEnviado: (tipo: TipoPendiente) => void
  /** Id del usuario de la sesión CONFIRMADA, o `null`. Se consulta antes de cada POST. */
  usuarioConfirmado: () => number | null
  ahora?: () => Date
}

const ahoraDe = (deps: Dependencias) => deps.ahora?.() ?? new Date()

function nuevoId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  } catch {
    // Sigue abajo.
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

/** Escribe un elemento nuevo. `null` si no se pudo escribir (entonces quien llama manda directo, como antes). */
export function encolar(usuarioId: number, nuevo: NuevoPendiente, ahora = new Date()): Pendiente | null {
  const elemento = nuevoElemento(nuevo, nuevoId(), aIsoConDesfase(ahora))
  if (!escribirPendiente(usuarioId, elemento)) return null
  pedirPersistencia()
  return elemento
}

export function descartar(usuarioId: number, id: string): void {
  if (enviando === id) return
  borrarPendiente(usuarioId, id)
}

/** Un rechazado vuelve a la cola (quien llama lanza la ronda). */
export function reintentar(usuarioId: number, id: string): void {
  const elemento = leerPendiente(usuarioId, id)
  if (elemento?.rechazo) escribirPendiente(usuarioId, { ...elemento, rechazo: null })
}

// --- Estado en memoria de esta pestaña ----------------------------------------------------------

let enviando: string | null = null
const enCurso = new Map<number, Promise<void>>()
const repetir = new Set<number>()

interface Espera {
  usuarioId: number
  resolver: (r: Resultado) => void
}
/** Quien espera el resultado de un elemento (el diálogo que lo creó). Mientras espera, un 4xx definitivo se le devuelve. */
const esperas = new Map<string, Espera>()

export const enviandoAhora = (): string | null => enviando

function fijarEnviando(id: string | null) {
  enviando = id
  avisarCambio()
}

function resolverEspera(id: string, r: Resultado) {
  esperas.get(id)?.resolver(r)
}

// --- Ronda --------------------------------------------------------------------------------------

/**
 * Una ronda: envía los pendientes del usuario, de a uno. Una a la vez por pestaña (si se pide otra con una en curso, se
 * repite al terminar) y, con Web Locks, una a la vez entre pestañas (`ifAvailable`: si otra la tiene, esta no hace nada).
 */
export function ronda(usuarioId: number, deps: Dependencias): Promise<void> {
  const actual = enCurso.get(usuarioId)
  if (actual) {
    repetir.add(usuarioId)
    return actual
  }
  const promesa = (async () => {
    try {
      let disponible = true
      do {
        repetir.delete(usuarioId)
        disponible = await conCandado(`agoals:pendientes:${usuarioId}`, () => ejecutarRonda(usuarioId, deps))
      } while (disponible && repetir.has(usuarioId))
      // Lo que nadie procesó sigue en la cola. Si otra pestaña tiene la ronda, quien espera se entera por `storage`.
      if (disponible) for (const [id, espera] of [...esperas]) if (espera.usuarioId === usuarioId) resolverEspera(id, { tipo: 'pendiente' })
    } catch {
      // Una ronda nunca rompe a quien la pidió.
    } finally {
      enCurso.delete(usuarioId)
      repetir.delete(usuarioId)
    }
  })()
  enCurso.set(usuarioId, promesa)
  return promesa
}

async function conCandado(nombre: string, trabajo: () => Promise<void>): Promise<boolean> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks
  if (!locks || typeof locks.request !== 'function') {
    await trabajo()
    return true
  }
  return locks.request(nombre, { ifAvailable: true }, async (lock) => {
    if (!lock) return false
    await trabajo()
    return true
  })
}

async function ejecutarRonda(usuarioId: number, deps: Dependencias): Promise<void> {
  if (deps.usuarioConfirmado() !== usuarioId) return
  const elementos = leerPendientes(usuarioId).filter((e) => e.rechazo === null)
  if (elementos.length === 0) return

  // La app murió entre atribuir y borrar: el elemento ya está en el servidor.
  const propios = new Set(leerAtribuidos(usuarioId, ahoraDe(deps)).map((a) => a.idElemento))
  const restantes: Pendiente[] = []
  for (const e of elementos) {
    if (propios.has(e.id)) terminarEnviado(usuarioId, e, deps)
    else restantes.push(e)
  }

  // Listas frescas para conciliar, antes de enviar nada: si un GET falla, esta ronda no envía nada.
  const listas = new Map<TipoPendiente, readonly unknown[]>()
  for (const tipo of new Set(restantes.filter((e) => e.intento !== null).map((e) => e.tipo))) {
    if (deps.usuarioConfirmado() !== usuarioId) return
    try {
      listas.set(tipo, await deps.listar(tipo))
    } catch {
      return
    }
  }

  for (const e of restantes) {
    if (deps.usuarioConfirmado() !== usuarioId) return
    const actual = leerPendiente(usuarioId, e.id) // pudo descartarse u otra pestaña pudo enviarlo
    if (!actual || actual.rechazo) continue
    if ((await procesar(usuarioId, actual, listas, deps)) === 'cortar') return
  }
}

function terminarEnviado(usuarioId: number, e: Pendiente, deps: Dependencias) {
  resolverEspera(e.id, { tipo: 'enviado' })
  borrarPendiente(usuarioId, e.id)
  deps.alEnviado(e.tipo)
}

async function procesar(usuarioId: number, e: Pendiente, listas: Map<TipoPendiente, readonly unknown[]>, deps: Dependencias): Promise<'seguir' | 'cortar'> {
  if (e.intento) {
    const deOtros = new Set(
      leerAtribuidos(usuarioId, ahoraDe(deps))
        .filter((a) => a.tipo === e.tipo && a.idElemento !== e.id)
        .map((a) => a.idServidor),
    )
    const hallado = buscarCreado(e.tipo, e.intento, listas.get(e.tipo) ?? [], deOtros)
    if (hallado) {
      atribuir(usuarioId, { tipo: e.tipo, idServidor: hallado.id, idElemento: e.id, en: aIsoConDesfase(ahoraDe(deps)) }, ahoraDe(deps))
      terminarEnviado(usuarioId, e, deps)
      return 'seguir'
    }
  }

  // Si no se puede anotar el intento (almacenamiento lleno) se manda igual: un duplicado antes que una pérdida.
  escribirPendiente(usuarioId, { ...e, intento: { cuerpo: e.cuerpo, en: aIsoConDesfase(ahoraDe(deps)) } } as Pendiente)
  if (deps.usuarioConfirmado() !== usuarioId) return 'cortar'

  fijarEnviando(e.id)
  try {
    const id = idDeRespuesta(await deps.crear(e))
    // Un 2xx sin `id` legible: no se sabe qué pasó. Queda, y la próxima ronda concilia.
    if (id === null) return 'seguir'
    atribuir(usuarioId, { tipo: e.tipo, idServidor: id, idElemento: e.id, en: aIsoConDesfase(ahoraDe(deps)) }, ahoraDe(deps))
    terminarEnviado(usuarioId, e, deps)
    return 'seguir'
  } catch (error) {
    return clasificarError(usuarioId, e, error)
  } finally {
    fijarEnviando(null)
  }
}

/** Solo los 4xx que no se arreglan reintentando son rechazos. */
function esRechazoDefinitivo(status: number) {
  return status >= 400 && status < 500 && status !== 401 && status !== 403 && status !== 408 && status !== 429
}

function clasificarError(usuarioId: number, e: Pendiente, error: unknown): 'seguir' | 'cortar' {
  if (!(error instanceof ApiError)) return 'seguir' // no previsto: conservar
  // Sin red: cortar. 401: cortar; el flujo de sesión de siempre actúa (el elemento queda).
  if (error.status === 0 || error.status === 401) return 'cortar'
  if (!esRechazoDefinitivo(error.status)) return 'seguir' // 5xx, 403, 408, 429, 2xx ilegible…
  if (esperas.has(e.id)) {
    // Quien lo escribió sigue mirando: se le devuelve con el mensaje y deja de estar en la cola.
    resolverEspera(e.id, { tipo: 'devuelto', status: error.status, mensaje: error.message })
    borrarPendiente(usuarioId, e.id)
  } else {
    const actual = leerPendiente(usuarioId, e.id) ?? e
    escribirPendiente(usuarioId, { ...actual, rechazo: { status: error.status, mensaje: error.message } })
  }
  return 'seguir'
}

// --- Envío inmediato (el diálogo que lo creó) ---------------------------------------------------

export interface EnvioEnCurso {
  /** El resultado de ESE elemento, por el mismo camino de la ronda. */
  resultado: Promise<Resultado>
  /** Quien esperaba se va (cerró el diálogo o pasaron los 5 s): el envío sigue y un 4xx posterior queda como rechazo. */
  soltar: () => void
}

/** Lanza una ronda y espera el resultado del elemento `id`. */
export function enviarAhora(usuarioId: number, id: string, deps: Dependencias): EnvioEnCurso {
  let resolverPromesa: (r: Resultado) => void = () => undefined
  const resultado = new Promise<Resultado>((r) => {
    resolverPromesa = r
  })
  let baja = () => {}
  const espera: Espera = {
    usuarioId,
    resolver: (r) => {
      if (esperas.get(id) !== espera) return
      esperas.delete(id)
      baja()
      resolverPromesa(r)
    },
  }
  esperas.set(id, espera)
  // Si lo envía otra pestaña (tenía la ronda), el elemento desaparece del almacenamiento.
  baja = suscribirPendientes(() => {
    if (esperas.get(id) === espera && !leerPendiente(usuarioId, id)) espera.resolver({ tipo: 'enviado' })
  })
  void ronda(usuarioId, deps)
  return { resultado, soltar: () => espera.resolver({ tipo: 'pendiente' }) }
}

/** Solo para los tests: olvida el estado en memoria (como una app recién abierta). */
export function reiniciarCola() {
  enviando = null
  enCurso.clear()
  repetir.clear()
  for (const espera of [...esperas.values()]) espera.resolver({ tipo: 'pendiente' })
  esperas.clear()
}
