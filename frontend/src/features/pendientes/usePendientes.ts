import { useMemo, useSyncExternalStore } from 'react'

import { leerPendientes, suscribirPendientes, versionPendientes } from './almacen'
import { enviandoAhora } from './cola'
import type { Pendiente } from './tipos'

export interface EstadoPendientes {
  elementos: Pendiente[]
  /** Id del que se está enviando desde esta pestaña. */
  enviando: string | null
  /** Sin rechazo (los que la cola sigue intentando). */
  porEnviar: number
  rechazados: number
}

/** Los pendientes del usuario en este dispositivo, al día con esta pestaña y con las demás. */
export function usePendientes(usuarioId: number): EstadoPendientes {
  const version = useSyncExternalStore(suscribirPendientes, versionPendientes, versionPendientes)
  return useMemo(() => {
    const elementos = leerPendientes(usuarioId)
    const rechazados = elementos.filter((e) => e.rechazo !== null).length
    return { elementos, enviando: enviandoAhora(), porEnviar: elementos.length - rechazados, rechazados }
    // `version` cambia con cada escritura: es la señal para volver a leer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, usuarioId])
}
