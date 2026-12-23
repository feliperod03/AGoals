import { useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'

import { CLAVE_SESION } from '@/features/sesion/limpiar'
import type { UsuarioSesion } from '@/features/sesion/useSesion'
import { encolar, enviarAhora, type EnvioEnCurso } from './cola'
import { crearDependencias } from './dependencias'
import type { NuevoPendiente } from './tipos'

/**
 * Para crear algo nuevo pasando por la cola: lo escribe en este dispositivo y lo envía por el mismo camino de las
 * rondas. Devuelve `null` si no hay usuario en la caché o no se pudo escribir: entonces quien llama manda directo,
 * como antes (y si falla, su diálogo queda abierto con lo escrito). La sesión se lee sin suscribirse.
 */
export function useEnviarNueva(): (nuevo: NuevoPendiente) => EnvioEnCurso | null {
  const queryClient = useQueryClient()
  return useCallback(
    (nuevo: NuevoPendiente) => {
      const sesion = queryClient.getQueryData<UsuarioSesion | null>(CLAVE_SESION)
      if (!sesion) return null
      const elemento = encolar(sesion.id, nuevo)
      if (!elemento) return null
      return enviarAhora(sesion.id, elemento.id, crearDependencias(queryClient))
    },
    [queryClient],
  )
}
