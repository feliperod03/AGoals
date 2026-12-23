import { useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'

import { ApiError } from '@/api/client'
import { ErrorEnLinea } from '@/components/Tarjeta'
import { Button } from '@/components/ui/button'
import { hayCopiaDe } from '@/lib/almacenamiento'
import { CLAVE_SESION, esSalidaVoluntaria } from './limpiar'
import { PantallaCargando } from './PantallaCargando'
import { leerUltimoUsuario } from './ultimoUsuario'
import { sesionSinConfirmar, useSesion } from './useSesion'
import { rutaParaVolver, urlLogin } from './volver'

function sesionSinConexion(e: unknown) {
  return e instanceof ApiError && e.status === 0
}

/**
 * Guard de rutas: no monta nada hasta que `/yo` responda. Sin sesión lleva a `/login?volver=<ruta actual>`.
 * Si `/yo` falla por red o por el servidor, ofrece reintentar en vez de mandar a /login (con el backend caído
 * el login tampoco funcionaría). Sin conexión y con un último usuario en este dispositivo, `useSesion` ya devuelve ese
 * usuario sin confirmar y se entra igual (para anotar); mientras `/yo` tarda, «Anotar mientras tanto» hace lo mismo.
 */
export function RequiereSesion({ children }: { children?: ReactNode }) {
  const sesion = useSesion()
  const ubicacion = useLocation()
  const queryClient = useQueryClient()
  const [ultimo] = useState(leerUltimoUsuario)
  const [conCopia] = useState(() => (ultimo ? hayCopiaDe(ultimo.id) : false))

  if (sesion.data === null) {
    return <Navigate replace to={esSalidaVoluntaria() ? '/login' : urlLogin(rutaParaVolver(ubicacion))} />
  }
  if (sesion.data === undefined) {
    if (!sesion.isError) {
      return (
        <PantallaCargando
          alAnotar={ultimo ? () => queryClient.setQueryData(CLAVE_SESION, sesionSinConfirmar(ultimo)) : undefined}
          conCopia={conCopia}
        />
      )
    }
    return (
      <div className="grid min-h-screen place-items-center bg-bg p-4">
        <div className="flex w-full max-w-sm flex-col gap-4">
          <h1 className="font-serif text-2xl text-tx">
            {sesionSinConexion(sesion.error) ? 'Sin conexión' : 'No se pudo comprobar la sesión'}
          </h1>
          <ErrorEnLinea mensaje={sesion.error.message} />
          <Button onClick={() => void sesion.refetch()} disabled={sesion.isFetching}>
            {sesion.isFetching ? 'Reintentando…' : 'Reintentar'}
          </Button>
        </div>
      </div>
    )
  }
  return children ?? <Outlet />
}
