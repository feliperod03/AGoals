import type { Agenda, AgendarRequest, ModoSubtareas, OrdenRecomendacion, SentidoOrden, Tarea, TareaRecomendada, TareaRequest } from '@/types/tarea'
import { del, get, patch, post, put, type OpcionesPeticion } from './client'

/** Agenda de un día (`fecha` = YYYY-MM-DD): tareas con hora y lista del día. */
export function getAgenda(fecha: string): Promise<Agenda> {
  return get<Agenda>('/api/tareas/agenda', { fecha })
}

/** Todas las tareas, sin filtros (el Cofre filtra y ordena en el cliente). `opciones`: la cola, para conciliar con tiempo máximo. */
export function getTareas(opciones?: OpcionesPeticion): Promise<Tarea[]> {
  return opciones ? get<Tarea[]>('/api/tareas', undefined, opciones) : get<Tarea[]>('/api/tareas')
}

export function getTarea(id: number): Promise<Tarea> {
  return get<Tarea>(`/api/tareas/${id}`)
}

/** `opciones` solo la usa la cola de pendientes (tiempo máximo); sin ella, como siempre. */
export function crearTarea(request: TareaRequest, opciones?: OpcionesPeticion): Promise<Tarea> {
  return opciones ? post<Tarea>('/api/tareas', request, opciones) : post<Tarea>('/api/tareas', request)
}

/** El PUT reemplaza toda la tarea: quien llama debe reenviar `estado` y `padreId`. */
export function actualizarTarea(id: number, request: TareaRequest): Promise<Tarea> {
  return put<Tarea>(`/api/tareas/${id}`, request)
}

export function marcarHecha(id: number): Promise<Tarea> {
  return patch<Tarea>(`/api/tareas/${id}/hecha`)
}

export function reabrirTarea(id: number): Promise<Tarea> {
  return patch<Tarea>(`/api/tareas/${id}/reabrir`)
}

/**
 * Siempre con fecha explícita (nunca el "+1" implícito del backend, que suma un día a la fecha de la
 * tarea y no a hoy). Si la tarea tiene fecha, la nueva debe ser posterior (400 si no). Devuelve la tarea con la fecha nueva.
 */
export function posponerTarea(id: number, fecha: string): Promise<Tarea> {
  return patch<Tarea>(`/api/tareas/${id}/posponer`, { fecha })
}

/**
 * Sin `modo` y con subtareas el backend responde 409. `'borrar'` elimina también todos los descendientes;
 * `'conservar'` pasa las subtareas directas a la madre de la tarea (o las deja sin madre).
 */
export function borrarTarea(id: number, modo?: ModoSubtareas): Promise<void> {
  const query = modo ? `?${new URLSearchParams({ subtareas: modo })}` : ''
  return del(`/api/tareas/${id}${query}`)
}

export interface ParamsRecomendacion {
  /** El "hoy" del cliente (YYYY-MM-DD). */
  fecha: string
  orden?: OrdenRecomendacion
  sentido?: SentidoOrden
  limite?: number
  /** Solo el vínculo directo de la tarea. */
  proyectoId?: number
  objetivoId?: number
  /** YYYY-MM-DD: suma las tareas con fecha > `fecha` y <= `hasta`, en un bloque al final. Sin él, la respuesta de siempre. */
  hasta?: string
}

/** Tareas abiertas sin fecha o atrasadas, con sus subtareas anidadas. Los params sin valor no se envían. */
export function getRecomendacion(params: ParamsRecomendacion): Promise<TareaRecomendada[]> {
  return get<TareaRecomendada[]>('/api/tareas/recomendacion', { ...params })
}

/** Devuelve las tareas modificadas, la madre primero. 409 si la madre está cerrada; 400 si `fecha` < `hoy`. */
export function agendarTarea(id: number, request: AgendarRequest): Promise<Tarea[]> {
  return patch<Tarea[]>(`/api/tareas/${id}/agendar`, request)
}
