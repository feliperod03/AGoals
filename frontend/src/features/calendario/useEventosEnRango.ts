import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'

import { getEventos } from '@/api/eventos'
import { inicialEventosEnRango } from '@/features/copia/iniciales'

/**
 * Eventos que se solapan con el rango `[desde, hasta)` (ISO con desfase, ver `rangoDeFechas`). La clave
 * `['eventos', 'rango', desde, hasta]` no choca con `['eventos', 'dia', f]`, `['eventos', 'proximos']` ni
 * `['eventos', id]`, y cualquier invalidación de `['eventos']` la cubre.
 *
 * `keepPreviousData` (como `useImpactoBorrado`): al cambiar de mes se siguen mostrando los eventos anteriores
 * hasta que llega la respuesta. Mientras tanto `isPlaceholderData` es true.
 *
 * S2: un rango que no está en la caché nace con lo que sale de la lista de eventos (`initialData`): la consulta tiene
 * datos desde el principio y el placeholder no se usa. Sin la lista, `keepPreviousData` sigue como siempre.
 */
export function useEventosEnRango(rango: { desde: string; hasta: string }) {
  const queryClient = useQueryClient()
  return useQuery({
    ...inicialEventosEnRango(queryClient, rango),
    queryKey: ['eventos', 'rango', rango.desde, rango.hasta],
    queryFn: () => getEventos(rango),
    placeholderData: keepPreviousData,
  })
}
