import { hashKey, type QueryKey } from '@tanstack/react-query'

import { getEventos } from '@/api/eventos'
import { getIdeas } from '@/api/ideas'
import { getObjetivos } from '@/api/objetivos'
import { getProyectos } from '@/api/proyectos'
import { getRecordatorios } from '@/api/recordatorios'
import { getTareas } from '@/api/tareas'
import { CLAVE_EVENTOS_TODOS, CLAVE_IDEAS, CLAVE_OBJETIVOS, CLAVE_PROYECTOS, CLAVE_RECORDATORIOS, CLAVE_TAREAS_TODAS } from '@/lib/clavesListas'
import type { NombreLista } from './almacen'

export interface Lista {
  nombre: NombreLista
  clave: QueryKey
  /** El mismo GET que hace la página que la muestra (con flecha: se resuelve al llamar, no al importar). */
  cargar: () => Promise<unknown[]>
}

/** Las seis listas que se guardan. El orden es el de `MantenerCopia` (lo que más se mira, primero). */
export const LISTAS: readonly Lista[] = [
  { nombre: 'tareas', clave: CLAVE_TAREAS_TODAS, cargar: () => getTareas() },
  { nombre: 'eventos', clave: CLAVE_EVENTOS_TODOS, cargar: () => getEventos() },
  { nombre: 'recordatorios', clave: CLAVE_RECORDATORIOS, cargar: () => getRecordatorios() },
  { nombre: 'proyectos', clave: CLAVE_PROYECTOS, cargar: () => getProyectos() },
  { nombre: 'objetivos', clave: CLAVE_OBJETIVOS, cargar: () => getObjetivos() },
  { nombre: 'ideas', clave: CLAVE_IDEAS, cargar: () => getIdeas() },
]

const POR_HASH = new Map(LISTAS.map((l) => [hashKey(l.clave), l]))

/** La lista cuya clave es EXACTAMENTE ese hash (no un prefijo: `['recordatorios', { tareaId }]` no es la lista). */
export function listaDeHash(queryHash: string): Lista | undefined {
  return POR_HASH.get(queryHash)
}
