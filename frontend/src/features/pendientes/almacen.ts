import { escribirConPrioridad } from '@/lib/almacenamiento'
import { aIsoConDesfase } from '@/lib/fechas'
import type { Estado } from '@/types/tarea'
import type { NuevoPendiente, Pendiente, TipoPendiente } from './tipos'

// La cola vive en localStorage, UNA clave por elemento (`agoals:pendiente:<usuarioId>:<id>`): escribir uno no reescribe
// a los demás y uno ilegible no arrastra al resto. Todo con try/catch: localStorage puede no existir, estar lleno o
// bloqueado. Lo ilegible se ignora, pero NO se borra (podría ser de una versión más nueva de la app).

const PREFIJO = 'agoals:pendiente:'
const PREFIJO_ATRIBUIDOS = 'agoals:pendientes-atribuidos:'
/** Cuánto se recuerda a qué elemento pertenece cada id del servidor. */
export const DURACION_ATRIBUCION_MS = 60 * 60_000

const clave = (usuarioId: number, id: string) => `${PREFIJO}${usuarioId}:${id}`
const claveAtribuidos = (usuarioId: number) => `${PREFIJO_ATRIBUIDOS}${usuarioId}`

function almacen(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

// --- Aviso de cambios ---------------------------------------------------------------------------
// Local (esta pestaña) y, con el evento `storage`, de las demás.

const oyentes = new Set<() => void>()
let version = 0
let escuchandoOtras = false

export function avisarCambio() {
  version++
  for (const oyente of [...oyentes]) oyente()
}

function alAlmacenar(e: StorageEvent) {
  if (e.key === null || e.key.startsWith(PREFIJO) || e.key.startsWith(PREFIJO_ATRIBUIDOS)) avisarCambio()
}

export function suscribirPendientes(oyente: () => void): () => void {
  if (!escuchandoOtras && typeof window !== 'undefined') {
    window.addEventListener('storage', alAlmacenar)
    escuchandoOtras = true
  }
  oyentes.add(oyente)
  return () => {
    oyentes.delete(oyente)
  }
}

export const versionPendientes = (): number => version

// --- Validación -----------------------------------------------------------------------------------

const esTextoONull = (v: unknown) => v === null || typeof v === 'string'
const esIdONull = (v: unknown) => v === null || (typeof v === 'number' && Number.isInteger(v))
const esInstante = (v: unknown) => typeof v === 'string' && !Number.isNaN(Date.parse(v))

/**
 * Los tipos que la cola conoce. `satisfies` obliga a sumar aquí cada tipo nuevo: lo usan `esPendiente` y `esAtribucion`,
 * y si un tipo faltara, `leerAtribuidos` descartaría en silencio sus ids (y se duplicaría lo ya enviado).
 */
const TIPOS = { tarea: true, idea: true, proyecto: true, objetivo: true } satisfies Record<TipoPendiente, true>

const esTipo = (v: unknown): v is TipoPendiente => typeof v === 'string' && Object.hasOwn(TIPOS, v)
const esPrioridadONull = (v: unknown) => v === null || v === 'BAJA' || v === 'MEDIA' || v === 'ALTA'
const ESTADOS: readonly unknown[] = ['PENDIENTE', 'EN_PROGRESO', 'EN_PAUSA', 'HECHO', 'CANCELADO'] satisfies Estado[]

/** Lo común a proyecto y objetivo (con `nombre`, no `titulo`). */
function esCuerpoJerarquico(o: Record<string, unknown>): boolean {
  return (
    typeof o.nombre === 'string' &&
    esTextoONull(o.descripcion) &&
    ESTADOS.includes(o.estado) &&
    esPrioridadONull(o.prioridad) &&
    esIdONull(o.padreId)
  )
}

function esCuerpo(tipo: TipoPendiente, c: unknown): boolean {
  if (typeof c !== 'object' || c === null) return false
  const o = c as Record<string, unknown>
  switch (tipo) {
    case 'tarea':
      return (
        typeof o.titulo === 'string' &&
        esTextoONull(o.descripcion) &&
        esPrioridadONull(o.prioridad) &&
        esTextoONull(o.fecha) &&
        esTextoONull(o.horaInicio) &&
        esTextoONull(o.horaFin) &&
        (o.padreId === undefined || esIdONull(o.padreId)) &&
        // S3b. Ausentes en lo guardado por versiones anteriores, que se sigue leyendo.
        (o.proyectoId === undefined || esIdONull(o.proyectoId)) &&
        (o.objetivoId === undefined || esIdONull(o.objetivoId)) &&
        (o.estado === undefined || typeof o.estado === 'string')
      )
    case 'idea':
      return typeof o.titulo === 'string' && esTextoONull(o.descripcion) && esTextoONull(o.conclusion) && esIdONull(o.proyectoId) && esIdONull(o.objetivoId)
    case 'proyecto':
      return esCuerpoJerarquico(o) && esIdONull(o.objetivoId)
    case 'objetivo':
      return esCuerpoJerarquico(o)
    default: {
      const desconocido: never = tipo
      return desconocido
    }
  }
}

function esPendiente(dato: unknown, id: string): dato is Pendiente {
  if (typeof dato !== 'object' || dato === null) return false
  const o = dato as Record<string, unknown>
  if (o.v !== 1 || o.id !== id || !esTipo(o.tipo)) return false
  const tipo = o.tipo
  if (!esCuerpo(tipo, o.cuerpo) || !esInstante(o.creadoEn)) return false
  if (o.intento !== null) {
    if (typeof o.intento !== 'object' || o.intento === undefined) return false
    const intento = o.intento as Record<string, unknown>
    if (!esCuerpo(tipo, intento.cuerpo) || !esInstante(intento.en)) return false
  }
  if (o.rechazo !== null) {
    if (typeof o.rechazo !== 'object' || o.rechazo === undefined) return false
    const rechazo = o.rechazo as Record<string, unknown>
    if (typeof rechazo.status !== 'number' || typeof rechazo.mensaje !== 'string') return false
  }
  return true
}

// --- Elementos ------------------------------------------------------------------------------------

export function leerPendiente(usuarioId: number, id: string): Pendiente | null {
  try {
    const texto = almacen()?.getItem(clave(usuarioId, id))
    if (!texto) return null
    const dato: unknown = JSON.parse(texto)
    return esPendiente(dato, id) ? dato : null
  } catch {
    return null
  }
}

/** ¿Hay algo guardado con ese id, legible o no? (Lo ilegible no se pisa.) Ante la duda, `true`. */
export function existeClave(usuarioId: number, id: string): boolean {
  try {
    const s = almacen()
    return s ? s.getItem(clave(usuarioId, id)) !== null : false
  } catch {
    return true
  }
}

/** Los elementos legibles del usuario, del más viejo al más nuevo. Nunca los de otro usuario. */
export function leerPendientes(usuarioId: number): Pendiente[] {
  const s = almacen()
  if (!s) return []
  const prefijo = `${PREFIJO}${usuarioId}:`
  const ids: string[] = []
  try {
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i)
      if (k?.startsWith(prefijo)) ids.push(k.slice(prefijo.length))
    }
  } catch {
    return []
  }
  const elementos: Pendiente[] = []
  for (const id of ids) {
    const p = leerPendiente(usuarioId, id)
    if (p) elementos.push(p)
  }
  return elementos.sort((a, b) => Date.parse(a.creadoEn) - Date.parse(b.creadoEn) || (a.id < b.id ? -1 : 1))
}

/** `false` si no se pudo escribir (localStorage lleno, bloqueado o inexistente). */
export function escribirPendiente(usuarioId: number, p: Pendiente): boolean {
  try {
    const s = almacen()
    if (!s) return false
    // Regla A (S2): si no entra, se borra la copia de los datos del servidor y se reintenta una vez.
    escribirConPrioridad(s, clave(usuarioId, p.id), JSON.stringify(p))
    avisarCambio()
    return true
  } catch {
    return false
  }
}

export function borrarPendiente(usuarioId: number, id: string): void {
  try {
    almacen()?.removeItem(clave(usuarioId, id))
  } catch {
    // Nada que hacer: en la próxima ronda se concilia (no se duplica).
  }
  avisarCambio()
}

/** Arma un elemento nuevo (sin escribirlo). */
export function nuevoElemento(nuevo: NuevoPendiente, id: string, creadoEn: string): Pendiente {
  return { v: 1, id, tipo: nuevo.tipo, cuerpo: nuevo.cuerpo, creadoEn, intento: null, rechazo: null } as Pendiente
}

// --- Ids del servidor ya atribuidos ---------------------------------------------------------------
// Se guarda a qué elemento pertenece cada recurso creado (por 2xx o por conciliación) ANTES de borrar el elemento: así
// otro elemento idéntico no lo reclama en una ronda posterior y, si la app muere entre atribuir y borrar, el elemento
// reconoce su propio recurso y no se duplica.

export interface Atribucion {
  tipo: TipoPendiente
  idServidor: number
  idElemento: string
  en: string
}

function esAtribucion(dato: unknown): dato is Atribucion {
  if (typeof dato !== 'object' || dato === null) return false
  const o = dato as Record<string, unknown>
  return esTipo(o.tipo) && typeof o.idServidor === 'number' && typeof o.idElemento === 'string' && esInstante(o.en)
}

/** Las atribuciones de la última hora. */
export function leerAtribuidos(usuarioId: number, ahora: Date): Atribucion[] {
  try {
    const texto = almacen()?.getItem(claveAtribuidos(usuarioId))
    if (!texto) return []
    const dato: unknown = JSON.parse(texto)
    if (!Array.isArray(dato)) return []
    const limite = ahora.getTime() - DURACION_ATRIBUCION_MS
    return dato.filter(esAtribucion).filter((a) => Date.parse(a.en) >= limite)
  } catch {
    return []
  }
}

export function atribuir(usuarioId: number, atribucion: Atribucion, ahora: Date): boolean {
  try {
    const s = almacen()
    if (!s) return false
    const lista = leerAtribuidos(usuarioId, ahora).filter((a) => !(a.tipo === atribucion.tipo && a.idServidor === atribucion.idServidor))
    lista.push(atribucion)
    escribirConPrioridad(s, claveAtribuidos(usuarioId), JSON.stringify(lista))
    return true
  } catch {
    return false
  }
}

/**
 * El recurso deja de ser de su elemento, pero sigue excluido para TODOS (queda atribuido a `''`, a nadie): se usa cuando
 * la idea del servidor cambió en otro dispositivo y el elemento sale como idea nueva. Así ningún elemento la reclama y,
 * si se pierde la respuesta del POST nuevo, el elemento no la toma por «propia y ya enviada».
 */
export function liberarAtribucion(usuarioId: number, tipo: TipoPendiente, idServidor: number, ahora: Date): boolean {
  return atribuir(usuarioId, { tipo, idServidor, idElemento: '', en: aIsoConDesfase(ahora) }, ahora)
}

// --- Persistencia del almacenamiento -------------------------------------------------------------

let persistenciaPedida = false

/** Pide una sola vez que el navegador no borre este almacenamiento por espacio. El resultado se ignora. */
export function pedirPersistencia() {
  if (persistenciaPedida) return
  persistenciaPedida = true
  try {
    void navigator.storage?.persist?.().catch(() => undefined)
  } catch {
    // Sin la API: nada que hacer.
  }
}

/** Solo para los tests. */
export function reiniciarAlmacen() {
  persistenciaPedida = false
  oyentes.clear()
  if (escuchandoOtras && typeof window !== 'undefined') window.removeEventListener('storage', alAlmacenar)
  escuchandoOtras = false
  version = 0
}
