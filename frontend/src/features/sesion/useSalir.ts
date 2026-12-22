import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'

import { logout } from '@/api/auth'
import { ejecutarAntesDeSalir } from '@/lib/antesDeSalir'
import { cerrarSesionLocal, marcarSalidaVoluntaria } from './limpiar'

/**
 * Salir: POST logout y, salga bien o mal, se limpia todo y se va a /login (sin `volver`: el guard lo sabe por
 * `marcarSalidaVoluntaria`).
 */
export function useSalir() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  return useMutation({
    // Lo que esté por guardarse (la hoja de una idea) termina antes de cerrar la sesión; si no puede, queda en el borrador.
    mutationFn: async () => {
      await ejecutarAntesDeSalir()
      return logout()
    },
    onSettled: () => {
      marcarSalidaVoluntaria()
      navigate('/login', { replace: true })
      cerrarSesionLocal(queryClient)
    },
  })
}
