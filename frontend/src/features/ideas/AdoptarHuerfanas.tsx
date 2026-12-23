import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { ronda } from '@/features/pendientes/cola'
import { crearDependencias } from '@/features/pendientes/dependencias'
import { usuarioConfirmadoEn, useSesion } from '@/features/sesion/useSesion'
import { adoptarHuerfanas } from './huerfanas'

/**
 * Sin interfaz, en el Layout: al montar y al volver a primer plano, los borradores de ideas nuevas sin hoja viva pasan
 * a la cola (la app murió con la hoja abierta). Si la sesión está confirmada, se lanza una ronda para enviarlos ya.
 */
export function AdoptarHuerfanas() {
  const { data: usuario } = useSesion()
  const queryClient = useQueryClient()
  const usuarioId = usuario?.id

  useEffect(() => {
    if (usuarioId === undefined) return
    let activo = true
    const adoptar = () => {
      void adoptarHuerfanas(usuarioId).then((movidas) => {
        if (activo && movidas > 0 && usuarioConfirmadoEn(queryClient) === usuarioId) void ronda(usuarioId, crearDependencias(queryClient))
      })
    }
    adoptar()
    const alVolver = () => {
      if (document.visibilityState === 'visible') adoptar()
    }
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      activo = false
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [usuarioId, queryClient])

  return null
}
