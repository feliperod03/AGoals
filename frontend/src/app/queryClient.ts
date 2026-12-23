import { MutationCache, QueryClient } from '@tanstack/react-query'

import { ApiError } from '@/api/client'
import { enCopia, MENSAJE_COPIA } from '@/features/copia/estado'
import { LISTAS } from '@/features/copia/listas'

/**
 * El cliente de TanStack de la app.
 * - Sin reintentos automáticos: un error de la API se muestra enseguida con su mensaje.
 * - `networkMode: 'always'`: con el modo por defecto, un evento `offline` deja PAUSADAS consultas y mutaciones
 *   («Guardando…» colgado sin error). Así fallan enseguida con status 0 y cada pantalla muestra su error; la cola de
 *   pendientes se ocupa de lo anotado. Con `'always'` TanStack apaga `refetchOnReconnect`: se vuelve a encender.
 * - S2, regla B: mientras se vea una copia (`enCopia`), ninguna mutación sale. El `onMutate` de la MutationCache corre
 *   antes que el de la mutación y antes del `mutationFn`: lanzar aquí deja la petición sin salir y el error llega por
 *   `onError` y `onSettled` (así se liberan los guards). Exentas con `meta: { libreEnCopia: true }`: login y salir. La cola y
 *   el autoguardado de ideas no usan `useMutation`: concilian o piden un GET fresco por su cuenta.
 * - S2: las seis listas de la copia no se borran por estar sin pantalla (`gcTime: Infinity`; por defecto serían 5 min y
 *   el Cofre saldría vacío sin red). Coincide por prefijo: alcanza también a `['recordatorios', …]`, que son pocas.
 */
export function crearQueryClient(): QueryClient {
  const cliente: QueryClient = new QueryClient({
    mutationCache: new MutationCache({
      onMutate: (_variables, mutation) => {
        if (mutation.meta?.libreEnCopia === true) return
        if (enCopia(cliente)) throw new ApiError(0, MENSAJE_COPIA)
      },
    }),
    defaultOptions: {
      queries: { retry: false, refetchOnWindowFocus: false, networkMode: 'always', refetchOnReconnect: true },
      mutations: { networkMode: 'always' },
    },
  })
  for (const lista of LISTAS) cliente.setQueryDefaults(lista.clave, { gcTime: Infinity })
  return cliente
}
