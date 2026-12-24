import type { Intento, TipoPendiente } from './tipos'

// Conciliar: si un POST salió y su respuesta se perdió, el recurso puede existir ya en el servidor. Antes de repetirlo
// se busca en la lista fresca uno con el mismo contenido, creado después del intento (con margen por los relojes).

/** Margen hacia atrás sobre `intento.en`: `fechaCreacion` es del reloj del servidor y `intento.en` del dispositivo. */
export const MARGEN_CONCILIAR_MS = 5 * 60_000

/** Todos los campos del cuerpo de cada tipo (lo que el servidor devuelve igual). */
const CAMPOS: Record<TipoPendiente, readonly string[]> = {
  tarea: ['titulo', 'descripcion', 'prioridad', 'fecha', 'horaInicio', 'horaFin', 'padreId', 'proyectoId', 'objetivoId'],
  idea: ['titulo', 'descripcion', 'proyectoId', 'objetivoId', 'conclusion'],
  // El backend devuelve descripcion "" cuando va null: `normalizar` los iguala.
  proyecto: ['nombre', 'descripcion', 'estado', 'prioridad', 'padreId', 'objetivoId'],
  objetivo: ['nombre', 'descripcion', 'estado', 'prioridad', 'padreId'],
}

const HORA = /^(\d{2}:\d{2})(:\d{2}(\.\d+)?)?$/

/** Textos recortados, vacío = `null` = ausente, horas `HH:mm` = `HH:mm:ss`. */
function normalizar(valor: unknown): unknown {
  if (valor === undefined || valor === null) return null
  if (typeof valor !== 'string') return valor
  const texto = valor.trim()
  if (texto === '') return null
  const hora = HORA.exec(texto)
  return hora ? hora[1] : texto
}

export function mismoContenido(tipo: TipoPendiente, cuerpo: object, recurso: object): boolean {
  const a = cuerpo as Record<string, unknown>
  const b = recurso as Record<string, unknown>
  return CAMPOS[tipo].every((campo) => normalizar(a[campo]) === normalizar(b[campo]))
}

export interface Creado {
  id: number
  fechaCreacion: string
}

function esCreado(dato: unknown): dato is Creado {
  if (typeof dato !== 'object' || dato === null) return false
  const o = dato as Record<string, unknown>
  return typeof o.id === 'number' && typeof o.fechaCreacion === 'string' && !Number.isNaN(Date.parse(o.fechaCreacion))
}

/**
 * El recurso de `lista` que corresponde a `intento`: mismo contenido, `fechaCreacion ≥ intento.en − 5 min` y que no esté
 * en `excluidos` (ids que ya son de otro elemento). Si hay varios, el creado primero. `null` si no hay.
 */
export function buscarCreado(tipo: TipoPendiente, intento: Intento<object>, lista: readonly unknown[], excluidos: ReadonlySet<number>): Creado | null {
  const desde = Date.parse(intento.en) - MARGEN_CONCILIAR_MS
  let elegido: Creado | null = null
  for (const recurso of lista) {
    if (!esCreado(recurso) || excluidos.has(recurso.id)) continue
    if (Date.parse(recurso.fechaCreacion) < desde) continue
    if (!mismoContenido(tipo, intento.cuerpo, recurso)) continue
    if (!elegido || Date.parse(recurso.fechaCreacion) < Date.parse(elegido.fechaCreacion)) elegido = recurso
  }
  return elegido
}

/** El `id` de una respuesta 2xx, o `null` si no trae uno legible. */
export function idDeRespuesta(respuesta: unknown): number | null {
  if (typeof respuesta !== 'object' || respuesta === null) return null
  const id = (respuesta as Record<string, unknown>).id
  return typeof id === 'number' && Number.isInteger(id) && id > 0 ? id : null
}
