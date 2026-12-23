import type { QueryClient } from '@tanstack/react-query'

import { hayConexion } from '@/features/sesion/conexion'
import { usuarioConfirmadoEn } from '@/features/sesion/useSesion'
import { LISTAS, listaDeHash } from './listas'

/** Una lista con datos más viejos que esto se vuelve a traer. */
export const VIGENCIA_COPIA_MS = 5 * 60_000
/** Tras invalidarse una de las seis se espera esto (agrupa ráfagas; la página que la muestra ya la está pidiendo). */
export const ESPERA_TRAS_INVALIDAR_MS = 3000
/** Como mucho esto por lista: `fetchQuery` puede sumarse a un GET de la página sin tiempo máximo. */
export const TIEMPO_MAXIMO_LISTA_MS = 45_000

/**
 * Mantiene al día las seis listas de la copia SIN `useQuery` permanentes (los `await invalidateQueries` de los
 * diálogos esperarían a las seis): las trae de a una con `fetchQuery` si faltan, están invalidadas o tienen más de
 * 5 min. Solo con la sesión confirmada de ese usuario y con conexión; sin errores a la vista. Un disparo durante una
 * ronda deja otra pendiente para cuando termine (y ninguna ronda pasa de 45 s por lista).
 */
export function crearMantenimiento(queryClient: QueryClient, usuarioId: number) {
  let corriendo = false
  let otraVez = false
  let detenido = false
  let espera: ReturnType<typeof setTimeout> | undefined

  const puede = () => !detenido && hayConexion() && usuarioConfirmadoEn(queryClient) === usuarioId

  const hayQueTraer = (clave: readonly unknown[]) => {
    const estado = queryClient.getQueryState(clave)
    if (!estado || estado.data === undefined || estado.isInvalidated) return true
    return Date.now() - estado.dataUpdatedAt >= VIGENCIA_COPIA_MS
  }

  async function traer(lista: (typeof LISTAS)[number]) {
    let reloj: ReturnType<typeof setTimeout> | undefined
    const limite = new Promise<void>((resolver) => {
      reloj = setTimeout(resolver, TIEMPO_MAXIMO_LISTA_MS)
    })
    const pedido = queryClient
      .fetchQuery({ queryKey: lista.clave, queryFn: lista.cargar, staleTime: VIGENCIA_COPIA_MS, gcTime: Infinity })
      .then(
        () => undefined,
        () => undefined,
      )
    try {
      await Promise.race([pedido, limite])
    } finally {
      clearTimeout(reloj)
    }
  }

  async function ronda() {
    if (corriendo) {
      otraVez = true
      return
    }
    corriendo = true
    try {
      do {
        otraVez = false
        for (const lista of LISTAS) {
          if (!puede()) return
          if (hayQueTraer(lista.clave)) await traer(lista)
        }
      } while (otraVez && puede())
    } finally {
      corriendo = false
      otraVez = false
    }
  }

  const disparar = () => {
    if (puede()) void ronda()
  }

  const bajaCache = queryClient.getQueryCache().subscribe((evento) => {
    if (evento.type !== 'updated' || evento.action.type !== 'invalidate' || !listaDeHash(evento.query.queryHash)) return
    clearTimeout(espera)
    espera = setTimeout(disparar, ESPERA_TRAS_INVALIDAR_MS)
  })

  return {
    disparar,
    detener() {
      detenido = true
      clearTimeout(espera)
      bajaCache()
    },
  }
}
