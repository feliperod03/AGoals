import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { login } from '@/api/auth'
import { CLAVE_SESION, limpiarDatos, olvidarSalidaVoluntaria } from './limpiar'
import { guardarUltimoUsuario } from './ultimoUsuario'
import { volverSeguro } from './volver'

/**
 * Entrar: al éxito se descarta todo dato anterior (para no mezclar cuentas), se fija `['sesion']` y se va a
 * `volver` (validado) o a «/». Se guarda como último usuario del dispositivo (para abrir sin red).
 */
export function useLogin() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const volver = params.get('volver')

  return useMutation({
    mutationFn: login,
    // S2: entrar no escribe datos: sale aunque se esté viendo una copia (ver `app/queryClient`).
    meta: { libreEnCopia: true },
    onSuccess: (usuario) => {
      olvidarSalidaVoluntaria()
      guardarUltimoUsuario(usuario)
      limpiarDatos(queryClient)
      queryClient.setQueryData(CLAVE_SESION, usuario)
      navigate(volverSeguro(volver), { replace: true })
    },
  })
}
