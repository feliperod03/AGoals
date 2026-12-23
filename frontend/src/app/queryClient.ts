import { QueryClient } from '@tanstack/react-query'

/**
 * El cliente de TanStack de la app.
 * - Sin reintentos automáticos: un error de la API se muestra enseguida con su mensaje.
 * - `networkMode: 'always'`: con el modo por defecto, un evento `offline` deja PAUSADAS consultas y mutaciones
 *   («Guardando…» colgado sin error). Así fallan enseguida con status 0 y cada pantalla muestra su error; la cola de
 *   pendientes se ocupa de lo anotado. Con `'always'` TanStack apaga `refetchOnReconnect`: se vuelve a encender.
 */
export function crearQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, refetchOnWindowFocus: false, networkMode: 'always', refetchOnReconnect: true },
      mutations: { networkMode: 'always' },
    },
  })
}
