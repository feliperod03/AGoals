import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'

import { yo } from '@/api/auth'
import { ApiError } from '@/api/client'
import type { Usuario } from '@/types/usuario'
import { CLAVE_SESION, invalidarDatos, reiniciarDatos } from './limpiar'
import { guardarUltimoUsuario, leerUltimoUsuario } from './ultimoUsuario'

/**
 * Usuario de la sesión. `sinConfirmar`: `/yo` no pudo llegar al servidor (sin red o sin respuesta a tiempo) y se usa el
 * último usuario de este dispositivo para poder anotar. Con ella nada se envía al servidor (lo vigila la cola).
 */
export type UsuarioSesion = Usuario & { sinConfirmar?: true }

/** `/yo` espera como mucho esto (el arranque en frío del servidor tarda 13–20 s). */
export const TIEMPO_MAXIMO_YO_MS = 45_000

export function sesionSinConfirmar(usuario: Usuario): UsuarioSesion {
  return { id: usuario.id, nombreUsuario: usuario.nombreUsuario, email: usuario.email, sinConfirmar: true }
}

/** Id del usuario de la sesión confirmada que hay en la caché, o `null` (sin sesión, cargando o sin confirmar). */
export function usuarioConfirmadoEn(queryClient: QueryClient): number | null {
  const sesion = queryClient.getQueryData<UsuarioSesion | null>(CLAVE_SESION)
  return sesion && !sesion.sinConfirmar ? sesion.id : null
}

/**
 * El usuario de la sesión, o `null` si no hay (un 401 de `/yo` es «sin sesión», no un error). Sin conexión (status 0)
 * y con un último usuario en este dispositivo, ese usuario sin confirmar; sin él, error. Un 5xx sigue siendo error.
 */
export function useSesion() {
  const queryClient = useQueryClient()
  return useQuery<UsuarioSesion | null>({
    queryKey: CLAVE_SESION,
    queryFn: async ({ signal }) => {
      try {
        const usuario = await yo({ tiempoMaximoMs: TIEMPO_MAXIMO_YO_MS })
        // «Salir» cancela esta consulta: una respuesta tardía no vuelve a guardar el último usuario ni toca la caché.
        if (signal.aborted) return null
        const previo = queryClient.getQueryData<UsuarioSesion | null>(CLAVE_SESION)
        guardarUltimoUsuario(usuario)
        if (previo && previo.id !== usuario.id) reiniciarDatos(queryClient)
        else if (previo?.sinConfirmar) invalidarDatos(queryClient)
        return usuario
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null
        if (e instanceof ApiError && e.status === 0 && !signal.aborted) {
          const ultimo = leerUltimoUsuario()
          if (ultimo) return sesionSinConfirmar(ultimo)
        }
        throw e
      }
    },
    staleTime: Infinity,
    retry: false,
  })
}
