import { useCallback, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'

import type { SeguirEscribiendo } from '@/features/pendientes/PendientesDelLayout'
import { pasarABorrador } from './huerfanas'
import { soltarReservas } from './reservas'

/** La acción «Seguir escribiendo» de «Por enviar»: vuelve a borrador y abre SU hoja (por token). */
export function useSeguirEscribiendo(): SeguirEscribiendo {
  const navigate = useNavigate()
  // Si el Layout se va, ninguna hoja llegará a tomar el candado de una reserva pendiente.
  useEffect(() => () => soltarReservas(), [])
  return useCallback(
    async (usuarioId, elemento) => {
      const r = await pasarABorrador(usuarioId, elemento)
      if ('motivo' in r) return r.motivo
      navigate('/ideas/nueva', { state: { token: r.token } })
      return null
    },
    [navigate],
  )
}
