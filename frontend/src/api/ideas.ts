import type { Idea, IdeaRequest } from '@/types/idea'
import { del, get, patch, post, put, type OpcionesPeticion } from './client'

/** Todas las ideas, sin filtros (la pantalla filtra y ordena en el cliente). `opciones`: la cola, para conciliar con tiempo máximo. */
export function getIdeas(opciones?: OpcionesPeticion): Promise<Idea[]> {
  return opciones ? get<Idea[]>('/api/ideas', undefined, opciones) : get<Idea[]>('/api/ideas')
}

/** Una idea, fresca del servidor (404 si no existe o es de otro usuario). */
export function getIdea(id: number): Promise<Idea> {
  return get<Idea>(`/api/ideas/${id}`)
}

/** `opciones` solo la usa la cola de pendientes (tiempo máximo); sin ella, como siempre. */
export function crearIdea(request: IdeaRequest, opciones?: OpcionesPeticion): Promise<Idea> {
  return opciones ? post<Idea>('/api/ideas', request, opciones) : post<Idea>('/api/ideas', request)
}

/**
 * El PUT reemplaza toda la idea: quien llama debe reenviar los cinco campos (ver `IdeaRequest`). No cambia el estado.
 * `opciones` solo la usa la cola de pendientes (tiempo máximo); sin ella, como siempre.
 */
export function actualizarIdea(id: number, request: IdeaRequest, opciones?: OpcionesPeticion): Promise<Idea> {
  return opciones ? put<Idea>(`/api/ideas/${id}`, request, opciones) : put<Idea>(`/api/ideas/${id}`, request)
}

/**
 * Concluye la idea. Una conclusión no vacía reemplaza la existente; vacía o ausente conserva la anterior (en ese
 * caso no se manda cuerpo). 409 si ya estaba concluida.
 */
export function concluirIdea(id: number, conclusion?: string): Promise<Idea> {
  const texto = conclusion?.trim()
  return patch<Idea>(`/api/ideas/${id}/concluir`, texto ? { conclusion: texto } : undefined)
}

/** Vuelve a PLANTEADA conservando la conclusión. Idempotente. */
export function reabrirIdea(id: number): Promise<Idea> {
  return patch<Idea>(`/api/ideas/${id}/reabrir`)
}

/** 204 directo, sin 409. */
export function borrarIdea(id: number): Promise<void> {
  return del(`/api/ideas/${id}`)
}
