import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

import { hayConexion, suscribirConexion } from '@/features/sesion/conexion'
import { CLAVE_SESION, invalidarDatos, limpiarDatos } from '@/features/sesion/limpiar'
import { useSesion } from '@/features/sesion/useSesion'
import { borrarCopias } from '@/lib/almacenamiento'
import { marcarFrescura } from './estado'
import { hidratar, instalarVolcado } from './volcado'

/**
 * Va entre `RequiereSesion` y el Layout (S2). No monta las páginas hasta haber puesto en la caché la copia del usuario
 * de la sesión (confirmada o no): así abren con la última copia. Al cambiar de cuenta vacía la caché y vuelve a montar
 * las páginas: `resetQueries` devolvería a las consultas derivadas los datos con los que nacieron, que eran de la cuenta
 * anterior (regla C).
 *
 * Además: escribe la copia (`instalarVolcado`), marca el momento de frescura al confirmarse la sesión y al volver la
 * conexión (y en ese caso invalida los datos, para que se refresquen y la app deje de estar en copia), y con la sesión
 * confirmada borra las copias de los demás usuarios.
 */
export function ConCopia({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const { data: sesion } = useSesion()
  const id = sesion?.id ?? null
  const confirmada = sesion != null && !sesion.sinConfirmar
  const [hidratadoPara, setHidratadoPara] = useState<number | null>(null)
  const anterior = useRef<number | null>(null)

  // Antes de que se monten las páginas: el momento de frescura (si ya está confirmada) y la copia en la caché.
  useLayoutEffect(() => {
    if (id === null) return
    if (anterior.current !== null && anterior.current !== id) limpiarDatos(queryClient)
    anterior.current = id
    hidratar(queryClient, id)
    // Es a propósito: primero se sincroniza la caché (un sistema externo) y recién entonces se abre la compuerta. Hacerlo
    // al renderizar avisaría a las páginas montadas (cambio de cuenta) en pleno render; un `useLayoutEffect` corre antes
    // de pintar, así que el `null` intermedio no se ve.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHidratadoPara(id)
  }, [id, queryClient])

  useLayoutEffect(() => {
    if (!confirmada || id === null) return
    marcarFrescura(queryClient, queryClient.getQueryState(CLAVE_SESION)?.dataUpdatedAt ?? Date.now())
    borrarCopias({ excepto: id })
  }, [confirmada, id, queryClient])

  useEffect(() => instalarVolcado(queryClient), [queryClient])

  useEffect(
    () =>
      suscribirConexion(() => {
        if (!hayConexion()) return
        // Siempre el instante actual, aunque sea menor (el reloj pudo retroceder).
        marcarFrescura(queryClient, Date.now(), { aunqueMenor: true })
        invalidarDatos(queryClient)
      }),
    [queryClient],
  )

  if (id === null || hidratadoPara !== id) return null
  return children
}
