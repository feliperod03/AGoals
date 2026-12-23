import type { QueryClient, QueryKey } from '@tanstack/react-query'

import { hayConexion } from '@/features/sesion/conexion'
import { ahora, rangoDelDia } from '@/lib/fechas'
import { CLAVE_EVENTOS_TODOS, CLAVE_TAREAS_TODAS } from '@/lib/clavesListas'
import type { Evento } from '@/types/evento'
import type { Agenda, Tarea } from '@/types/tarea'
import { agendaDesde, buscarPorId, eventosEnRango } from './derivar'
import { sesionSinConfirmarEn } from './estado'

// `initialData` de las consultas que se derivan de una lista completa (S2): así un día nunca visitado, el título de un
// recordatorio o la tarea madre se ven sin red. `initialDataUpdatedAt` es la fecha de la lista: los datos nacen viejos,
// se piden otra vez al montar y cuentan como copia hasta que llega la respuesta.

function lista<T>(queryClient: QueryClient, clave: QueryKey): { datos: T[]; en: number } | null {
  const estado = queryClient.getQueryState<T[]>(clave)
  if (!estado || !Array.isArray(estado.data)) return null
  // Con red, una lista invalidada (p. ej. tras crear o editar) ya no es la verdad: se carga del servidor, como siempre,
  // en vez de mostrar un momento lo de antes del cambio. Sin red (o sin confirmar) es lo mejor que hay.
  if (estado.isInvalidated && hayConexion() && !sesionSinConfirmarEn(queryClient)) return null
  return { datos: estado.data, en: estado.dataUpdatedAt }
}

function desdeLista<T, R>(queryClient: QueryClient, clave: QueryKey, derivar: (datos: T[]) => R | undefined) {
  return {
    initialData: (): R | undefined => {
      const l = lista<T>(queryClient, clave)
      return l ? derivar(l.datos) : undefined
    },
    initialDataUpdatedAt: (): number | undefined => lista<T>(queryClient, clave)?.en,
  }
}

/** `['agenda', fecha]` desde `['tareas','todas']`. */
export const inicialAgenda = (queryClient: QueryClient, fecha: string) =>
  desdeLista<Tarea, Agenda>(queryClient, CLAVE_TAREAS_TODAS, (tareas) => agendaDesde(tareas, fecha))

/** `['tareas', id]` (la madre, el título de un recordatorio) desde `['tareas','todas']`. */
export const inicialTarea = (queryClient: QueryClient, id: number | null | undefined) =>
  desdeLista<Tarea, Tarea>(queryClient, CLAVE_TAREAS_TODAS, (tareas) => (id == null ? undefined : buscarPorId(tareas, id)))

/** `['eventos', id]` desde `['eventos','todos']`. */
export const inicialEvento = (queryClient: QueryClient, id: number | null) =>
  desdeLista<Evento, Evento>(queryClient, CLAVE_EVENTOS_TODOS, (eventos) => (id === null ? undefined : buscarPorId(eventos, id)))

/** `['eventos','dia',f]` y `['eventos','rango',…]` desde `['eventos','todos']`. */
export const inicialEventosEnRango = (queryClient: QueryClient, rango: { desde?: string; hasta?: string }) =>
  desdeLista<Evento, Evento[]>(queryClient, CLAVE_EVENTOS_TODOS, (eventos) => eventosEnRango(eventos, rango))

export const inicialEventosDelDia = (queryClient: QueryClient, fecha: string) => inicialEventosEnRango(queryClient, rangoDelDia(fecha))

/** `['eventos','proximos']`: los que terminan después de este momento (`GET /api/eventos?desde=ahora`). */
export const inicialProximosEventos = (queryClient: QueryClient) =>
  desdeLista<Evento, Evento[]>(queryClient, CLAVE_EVENTOS_TODOS, (eventos) => eventosEnRango(eventos, { desde: ahora() }))
