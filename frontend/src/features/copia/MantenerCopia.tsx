import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { hayConexion, suscribirConexion } from '@/features/sesion/conexion'
import { useSesion } from '@/features/sesion/useSesion'
import { crearMantenimiento } from './mantener'

/**
 * Sin interfaz, en el Layout: trae las listas de la copia que falten o estén viejas (ver `crearMantenimiento`). Dispara
 * al confirmarse la sesión (también al montar ya confirmada), al volver la conexión, al volver a primer plano y 3 s
 * después de que se invalide una de las seis.
 */
export function MantenerCopia() {
  const queryClient = useQueryClient()
  const { data: sesion } = useSesion()
  const confirmado = sesion && !sesion.sinConfirmar ? sesion.id : null

  useEffect(() => {
    if (confirmado === null) return
    const mantenimiento = crearMantenimiento(queryClient, confirmado)
    mantenimiento.disparar()
    const bajaConexion = suscribirConexion(() => {
      if (hayConexion()) mantenimiento.disparar()
    })
    const alVolver = () => {
      if (document.visibilityState === 'visible') mantenimiento.disparar()
    }
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      mantenimiento.detener()
      bajaConexion()
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [queryClient, confirmado])

  return null
}
