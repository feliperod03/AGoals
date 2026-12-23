import { ApiError } from '@/api/client'
import { conCandado } from '@/lib/candados'
import { aIsoConDesfase } from '@/lib/fechas'
import {
  atribuir,
  avisarCambio,
  borrarPendiente,
  escribirPendiente,
  existeClave,
  leerAtribuidos,
  leerPendiente,
  leerPendientes,
  liberarAtribucion,
  nuevoElemento,
  pedirPersistencia,
  suscribirPendientes,
} from './almacen'
import { buscarCreado, idDeRespuesta, mismoContenido } from './conciliar'
import type { Intento, NuevoPendiente, Pendiente, PendienteIdea, Rechazo, Resultado, TipoPendiente } from './tipos'

// La cola de pendientes, sin React. Por elemento: (1) escribirlo; (2) anotar `intento` ANTES del POST; (3) POST; (4)
// borrarlo solo con un 2xx legible con `id` (antes se atribuye ese id al elemento). Un elemento con `intento` previo no
// se repite a ciegas: primero se concilia con la lista fresca. Regla: nunca se pierde lo escrito; ante la duda, mejor un
// duplicado que una pérdida.

/** El POST (y el GET para conciliar) de la cola espera como mucho esto (el arranque en frío del servidor tarda 13–20 s). */
export const TIEMPO_MAXIMO_POST_MS = 45_000

export interface Dependencias {
  /** POST del elemento (con su tiempo máximo). Devuelve la respuesta del servidor. */
  crear: (elemento: Pendiente) => Promise<unknown>
  /** PUT de una idea ya creada (con su tiempo máximo), con los cinco campos de `elemento.cuerpo`. */
  actualizar: (elemento: PendienteIdea, idServidor: number) => Promise<unknown>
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

export interface OpcionesEncolar {
  /** El id del elemento (una hoja de idea usa su token). Ver `encolar`. */
  id?: string
  /** El último intento sin respuesta clara, si lo hubo (viaja desde el borrador de la hoja). */
  intento?: Intento<object> | null
  /** Un 4xx definitivo que ya se recibió (la hoja se cerró con él). */
  rechazo?: Rechazo | null
  ahora?: Date
}

/**
 * Escribe un elemento nuevo. `null` si no se pudo escribir (entonces quien llama manda directo, como antes, o conserva
 * su copia). Con `id`:
 * - si ya hay un elemento con ese id y el MISMO contenido, es el mismo: se devuelve el que estaba, sin pisarlo;
 * - si el contenido es distinto, si la clave está ocupada por algo ilegible o si ese id ya tiene un recurso atribuido
 *   (ya se envió), se escribe con un id NUEVO: nunca se pisa ni se confunde con otro.
 */
export function encolar(usuarioId: number, nuevo: NuevoPendiente, opciones: OpcionesEncolar = {}): Pendiente | null {
  const ahora = opciones.ahora ?? new Date()
  let id = opciones.id ?? nuevoId()
  if (opciones.id !== undefined) {
    const existente = leerPendiente(usuarioId, id)
    if (existente && existente.tipo === nuevo.tipo && mismoContenido(nuevo.tipo, nuevo.cuerpo, existente.cuerpo)) return existente
    const usado = existente !== null || existeClave(usuarioId, id) || leerAtribuidos(usuarioId, ahora).some((a) => a.idElemento === id)
    if (usado) id = nuevoId()
  }
  const elemento = {
    ...nuevoElemento(nuevo, id, aIsoConDesfase(ahora)),
    intento: opciones.intento ?? null,
    rechazo: opciones.rechazo ?? null,
  } as Pendiente
  if (!escribirPendiente(usuarioId, elemento)) return null
  pedirPersistencia()
  return elemento
}

export function descartar(usuarioId: number, id: string): void {
  if (enviando === id) return
  borrarPendiente(usuarioId, id)
}

/**
 * - `retirado`: salió de la cola (y `pasar` ya lo guardó en otro lado).
 * - `enviando`: se está enviando, o la ronda (de esta pestaña o de otra) tiene el candado de la cola: probar después.
 * - `no-esta`: ya no estaba (otra pestaña lo envió o lo descartó).
 * - `sin-copia`: `pasar` no pudo guardarlo; sigue en la cola.
 * - `no-se-quito`: `pasar` lo guardó pero no se pudo quitar de la cola: quien llama deshace su copia (manda la cola).
 */
export type ResultadoRetirar = 'retirado' | 'enviando' | 'no-esta' | 'sin-copia' | 'no-se-quito'

/**
 * Saca un elemento de la cola para que vuelva a su dueño («Seguir escribiendo» de una idea). Orden: `pasar` escribe la
 * copia del dueño y DESPUÉS se quita de la cola. Con el candado de la cola (`ifAvailable`): nunca mientras otra
 * pestaña tenga la ronda. Sin Web Locks, solo la guardia de esta pestaña.
 */
export async function retirar(usuarioId: number, id: string, pasar: (e: Pendiente) => boolean): Promise<ResultadoRetirar> {
  if (enviando === id) return 'enviando'
  let resultado: ResultadoRetirar = 'enviando'
  const obtuvo = await conCandado(`agoals:pendientes:${usuarioId}`, () => {
    if (enviando === id) return
    const e = leerPendiente(usuarioId, id)
    if (!e) {
      resultado = 'no-esta'
      return
    }
    if (!pasar(e)) {
      resultado = 'sin-copia'
      return
    }
    borrarPendiente(usuarioId, id)
    resultado = existeClave(usuarioId, id) ? 'no-se-quito' : 'retirado'
  })
  return obtuvo ? resultado : 'enviando'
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

/**
 * Una idea cuyo cuerpo cambió después del último intento (se siguió escribiendo en la hoja tras un POST sin respuesta):
 * si ese POST llegó, lo escrito después tiene que salir por PUT. Las tareas nunca cambian después de encolarse.
 */
function cambioTrasIntento(e: Pendiente): e is PendienteIdea & { intento: Intento<PendienteIdea['cuerpo']> } {
  return e.tipo === 'idea' && e.intento !== null && !mismoContenido('idea', e.cuerpo, e.intento.cuerpo)
}

/** idElemento → idServidor de lo ya atribuido (lo liberado, de `''`, no es de nadie). */
function propiosDe(usuarioId: number, deps: Dependencias): Map<string, number> {
  const propios = new Map<string, number>()
  for (const a of leerAtribuidos(usuarioId, ahoraDe(deps))) if (a.idElemento !== '') propios.set(a.idElemento, a.idServidor)
  return propios
}

async function ejecutarRonda(usuarioId: number, deps: Dependencias): Promise<void> {
  if (deps.usuarioConfirmado() !== usuarioId) return
  const elementos = leerPendientes(usuarioId).filter((e) => e.rechazo === null)
  if (elementos.length === 0) return

  // La app murió entre atribuir y borrar: el elemento ya está en el servidor. Salvo una idea con texto escrito después
  // del intento: eso todavía tiene que salir (por PUT), así que sigue en la ronda.
  const propios = propiosDe(usuarioId, deps)
  const restantes: Pendiente[] = []
  for (const e of elementos) {
    if (propios.has(e.id) && !cambioTrasIntento(e)) terminarEnviado(usuarioId, e, deps)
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
    let creado: number | null = propiosDe(usuarioId, deps).get(e.id) ?? null
    if (creado === null) {
      const deOtros = new Set(
        leerAtribuidos(usuarioId, ahoraDe(deps))
          .filter((a) => a.tipo === e.tipo && a.idElemento !== e.id)
          .map((a) => a.idServidor),
      )
      const hallado = buscarCreado(e.tipo, e.intento, listas.get(e.tipo) ?? [], deOtros)
      if (hallado) {
        atribuir(usuarioId, { tipo: e.tipo, idServidor: hallado.id, idElemento: e.id, en: aIsoConDesfase(ahoraDe(deps)) }, ahoraDe(deps))
        creado = hallado.id
      }
    }
    if (creado !== null) {
      if (!cambioTrasIntento(e)) {
        terminarEnviado(usuarioId, e, deps)
        return 'seguir'
      }
      return actualizarOCrear(usuarioId, e, creado, listas.get('idea') ?? [], deps)
    }
  }
  return postear(usuarioId, e, deps)
}

/**
 * La idea ya está en el servidor (id `creado`) con lo del intento, y después se escribió más. Según lo que tenga hoy:
 * 1. ya tiene lo último (un PUT anterior cuya respuesta se perdió): enviado;
 * 2. sigue con lo del intento: PUT con los cinco campos y, con un 2xx, enviado;
 * 3. cambió en otro dispositivo o ya no está: NO se pisa; sale como idea nueva.
 */
async function actualizarOCrear(
  usuarioId: number,
  e: PendienteIdea & { intento: Intento<PendienteIdea['cuerpo']> },
  creado: number,
  lista: readonly unknown[],
  deps: Dependencias,
): Promise<'seguir' | 'cortar'> {
  const enServidor = lista.find((r) => typeof r === 'object' && r !== null && (r as { id?: unknown }).id === creado) as object | undefined
  if (enServidor && mismoContenido('idea', e.cuerpo, enServidor)) {
    terminarEnviado(usuarioId, e, deps)
    return 'seguir'
  }
  if (enServidor && mismoContenido('idea', e.intento.cuerpo, enServidor)) {
    if (deps.usuarioConfirmado() !== usuarioId) return 'cortar'
    fijarEnviando(e.id)
    try {
      // Un 2xx sin `id` legible: queda; la próxima ronda ve si el servidor ya tiene lo último.
      if (idDeRespuesta(await deps.actualizar(e, creado)) !== null) terminarEnviado(usuarioId, e, deps)
      return 'seguir'
    } catch (error) {
      // 404: se borró entre el GET y el PUT; sale como nueva (abajo). Lo demás, como cualquier envío.
      if (!(error instanceof ApiError && error.status === 404)) return clasificarError(usuarioId, e, error)
    } finally {
      fijarEnviando(null)
    }
  }
  // Sin poder soltar la atribución no se manda: si se perdiera la respuesta del POST, el elemento se tomaría por
  // «propio y ya enviado» y se borraría. Queda para la próxima ronda.
  if (!liberarAtribucion(usuarioId, 'idea', creado, ahoraDe(deps))) return 'seguir'
  return postear(usuarioId, e, deps)
}

async function postear(usuarioId: number, e: Pendiente, deps: Dependencias): Promise<'seguir' | 'cortar'> {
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
