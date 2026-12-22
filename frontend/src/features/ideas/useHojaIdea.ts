import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useSyncExternalStore } from 'react'

import { actualizarIdea, crearIdea, getIdea } from '@/api/ideas'
import { CLAVE_SESION } from '@/features/sesion/limpiar'
import type { Idea } from '@/types/idea'
import type { Usuario } from '@/types/usuario'
import { obtenerAutoguardado, type Autoguardado, type Dependencias, type EstadoHoja } from './autoguardado'
import { borrarBorrador, escribirBorrador, leerBorrador } from './borrador'
import { CLAVE_IDEAS } from './useIdeas'

/** Pone la idea confirmada en la lista en caché (si la lista está cargada), sin pedir nada al servidor. */
function ponerEnLista(queryClient: QueryClient, idea: Idea) {
  queryClient.setQueryData<Idea[]>(CLAVE_IDEAS, (lista) => {
    if (!lista) return undefined
    return lista.some((i) => i.id === idea.id) ? lista.map((i) => (i.id === idea.id ? idea : i)) : [...lista, idea]
  })
}

/**
 * Con la hoja ya cerrada, un GET de `useIdeas` que salió antes del guardado puede llegar después y pisar lo que se
 * acaba de poner en la caché (A2): se cancela la consulta en curso y se invalida UNA vez. Con la hoja abierta no se
 * invalida nada: la lista no está montada y se pone al día sola al volver.
 */
async function refrescarLista(queryClient: QueryClient) {
  await queryClient.cancelQueries({ queryKey: CLAVE_IDEAS })
  await queryClient.invalidateQueries({ queryKey: CLAVE_IDEAS })
}

/** Las dependencias reales del controlador: la API, el borrador local y la caché de la lista de ideas. */
export function dependenciasReales(queryClient: QueryClient, usuarioId: number, id: number): Dependencias {
  // Una respuesta que llega después de cambiar de cuenta no toca la caché de la cuenta nueva.
  const esElMismoUsuario = () => queryClient.getQueryData<Usuario | null>(CLAVE_SESION)?.id === usuarioId
  return {
    api: { getIdea, actualizarIdea, crearIdea },
    ideaInicial: queryClient.getQueryData<Idea[]>(CLAVE_IDEAS)?.find((i) => i.id === id) ?? null,
    leerBorrador: () => leerBorrador(usuarioId, id),
    escribirBorrador: (base, local, enviado) => escribirBorrador(usuarioId, id, base, local, enviado),
    borrarBorrador: () => borrarBorrador(usuarioId, id),
    alGuardar: (idea, desmontada) => {
      if (!esElMismoUsuario()) return
      ponerEnLista(queryClient, idea)
      if (desmontada) void refrescarLista(queryClient)
    },
    alActualizar: (idea) => {
      if (esElMismoUsuario()) ponerEnLista(queryClient, idea)
    },
    alBorrar: (borrada, desmontada) => {
      if (!esElMismoUsuario()) return
      queryClient.setQueryData<Idea[]>(CLAVE_IDEAS, (lista) => lista?.filter((i) => i.id !== borrada))
      if (desmontada) void refrescarLista(queryClient)
    },
  }
}

/**
 * Conecta la hoja de una idea con su controlador de autoguardado (que vive fuera de React) y con los eventos de la
 * página: a segundo plano o al irse, la copia local y lo pendiente salen ya; al volver a primer plano se comprueba
 * la versión del servidor; al volver la conexión se reintenta; y con cambios sin confirmar el PC pregunta antes de
 * cerrar o recargar (en la PWA de Android `beforeunload` no es fiable: ahí vale el borrador).
 */
export function useHojaIdea(id: number, usuarioId: number): { controlador: Autoguardado; estado: EstadoHoja } {
  const queryClient = useQueryClient()
  const controlador = useMemo(
    () => obtenerAutoguardado(usuarioId, id, () => dependenciasReales(queryClient, usuarioId, id)),
    [queryClient, usuarioId, id],
  )

  useEffect(() => controlador.conectar(), [controlador])

  useEffect(() => {
    const alCambiarVisibilidad = () => {
      if (document.visibilityState === 'hidden') controlador.alOcultarse()
      else controlador.refrescarAlVolver()
    }
    const alIrse = () => controlador.alOcultarse()
    const alVolverLaRed = () => controlador.alReconectar()
    const preguntar = (e: BeforeUnloadEvent) => {
      if (!controlador.leer().pendiente) return
      e.preventDefault()
      e.returnValue = ''
    }
    document.addEventListener('visibilitychange', alCambiarVisibilidad)
    window.addEventListener('pagehide', alIrse)
    window.addEventListener('online', alVolverLaRed)
    window.addEventListener('beforeunload', preguntar)
    return () => {
      document.removeEventListener('visibilitychange', alCambiarVisibilidad)
      window.removeEventListener('pagehide', alIrse)
      window.removeEventListener('online', alVolverLaRed)
      window.removeEventListener('beforeunload', preguntar)
    }
  }, [controlador])

  const estado = useSyncExternalStore(controlador.suscribir, controlador.leer)
  return { controlador, estado }
}
