import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect } from 'react'

import { CLAVE_SESION } from './limpiar'
import { alCambiarUltimoUsuarioEnOtraPestana } from './ultimoUsuario'
import { sesionSinConfirmar, type UsuarioSesion } from './useSesion'

/**
 * Devuelve cómo volver a pedir `/yo` (sin cortar uno en vuelo). Con la sesión sin confirmar lo usan los disparadores de
 * la cola: mismo usuario → confirmada; otro → se limpian los datos y se sigue con él; 401 → /login (ver `useSesion`).
 *
 * Además vigila las otras pestañas: si en una entra otra cuenta o se sale (la cookie es compartida), esta deja de dar
 * por buena su sesión (pasa a «sin confirmar», así la cola no envía nada) y la vuelve a pedir.
 */
export function useConfirmarSesion(): () => void {
  const queryClient = useQueryClient()
  const confirmar = useCallback(() => {
    void queryClient.refetchQueries({ queryKey: CLAVE_SESION, exact: true }, { cancelRefetch: false })
  }, [queryClient])

  useEffect(
    () =>
      alCambiarUltimoUsuarioEnOtraPestana((nuevo) => {
        const actual = queryClient.getQueryData<UsuarioSesion | null>(CLAVE_SESION)
        if (!actual || (nuevo && nuevo.id === actual.id)) return
        queryClient.setQueryData(CLAVE_SESION, sesionSinConfirmar(actual))
        confirmar()
      }),
    [queryClient, confirmar],
  )

  return confirmar
}
