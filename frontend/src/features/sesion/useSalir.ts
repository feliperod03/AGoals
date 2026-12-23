import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'

import { logout } from '@/api/auth'
import { borrarCopias } from '@/lib/almacenamiento'
import { ejecutarAntesDeSalir } from '@/lib/antesDeSalir'
import { CLAVE_SESION, cerrarSesionLocal, marcarSalidaVoluntaria } from './limpiar'
import { borrarUltimoUsuario } from './ultimoUsuario'

/**
 * Salir: POST logout y, salga bien o mal, se limpia todo y se va a /login (sin `volver`: el guard lo sabe por
 * `marcarSalidaVoluntaria`). Sin confirmación ni avisos aunque haya algo por enviar: lo pendiente sigue en este
 * dispositivo, con su usuario, y se envía cuando esa cuenta vuelva a entrar. Se olvida el último usuario (ya no se abre
 * sin red), se borra la copia de los datos de este dispositivo y se cancela un `/yo` en vuelo, para que una respuesta tardía no vuelva a entrar.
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
    // S2: salir sale aunque se esté viendo una copia (ver `app/queryClient`).
    meta: { libreEnCopia: true },
    onSettled: () => {
      marcarSalidaVoluntaria()
      borrarUltimoUsuario()
      // S2, regla C: la copia de los datos se borra (y sube la generación: un volcado pendiente ya no escribe; con la
      // sesión en null tampoco lo hará una respuesta tardía). Lo pendiente y los borradores siguen, como siempre.
      borrarCopias()
      void queryClient.cancelQueries({ queryKey: CLAVE_SESION })
      navigate('/login', { replace: true })
      cerrarSesionLocal(queryClient)
    },
  })
}
