import { useQuery, useQueryClient } from '@tanstack/react-query'

import { getAgenda } from '@/api/tareas'
import { inicialAgenda } from '@/features/copia/iniciales'

/**
 * Agenda de un día (`fecha` = YYYY-MM-DD). La clave incluye la fecha: cada día se cachea aparte. Un día que aún no está
 * en la caché nace con lo que sale de la lista de tareas (S2: se ve sin red), y se pide igual al servidor.
 */
export function useAgendaDelDia(fecha: string) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: ['agenda', fecha],
    queryFn: () => getAgenda(fecha),
    ...inicialAgenda(queryClient, fecha),
  })
}
