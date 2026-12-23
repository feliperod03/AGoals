import { useQuery } from '@tanstack/react-query'

import { getTareas } from '@/api/tareas'
import { CLAVE_TAREAS_TODAS } from '@/lib/clavesListas'

/** La clave vive en `lib/clavesListas` (la usa también la copia del dispositivo); aquí se reexporta con su nombre de siempre. */
export const CLAVE_TODAS_LAS_TAREAS = CLAVE_TAREAS_TODAS

/** Todas las tareas (la clave empieza por `['tareas']`, así la cubre cualquier invalidación de tareas). */
export function useTodasLasTareas() {
  return useQuery({ queryKey: CLAVE_TODAS_LAS_TAREAS, queryFn: () => getTareas() })
}
