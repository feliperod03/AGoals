import { useQuery, useQueryClient } from '@tanstack/react-query'

import { getTarea } from '@/api/tareas'
import { inicialTarea } from '@/features/copia/iniciales'

/**
 * Título de la tarea madre (para mostrar "Subtarea de «X»" al editar). Si no hay `padreId`, o la carga
 * falla (404, red), devuelve `undefined` y el diálogo simplemente no muestra la línea.
 */
export function useTareaMadre(padreId: number | null | undefined): string | undefined {
  const queryClient = useQueryClient()
  const madre = useQuery({
    queryKey: ['tareas', padreId],
    queryFn: () => getTarea(padreId as number),
    enabled: padreId != null,
    ...inicialTarea(queryClient, padreId),
  })
  return madre.data?.titulo
}
