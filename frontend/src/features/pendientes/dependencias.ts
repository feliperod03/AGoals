import type { QueryClient } from '@tanstack/react-query'

import { actualizarIdea, crearIdea, getIdeas } from '@/api/ideas'
import { crearTarea, getTareas } from '@/api/tareas'
import { usuarioConfirmadoEn } from '@/features/sesion/useSesion'
import { TIEMPO_MAXIMO_POST_MS, type Dependencias } from './cola'
import type { TipoPendiente } from './tipos'

/** Las dependencias reales de la cola: la API, la caché de TanStack y la sesión confirmada. */
export function crearDependencias(queryClient: QueryClient): Dependencias {
  return {
    crear: (e) =>
      e.tipo === 'tarea'
        ? crearTarea(e.cuerpo, { tiempoMaximoMs: TIEMPO_MAXIMO_POST_MS })
        : crearIdea(e.cuerpo, { tiempoMaximoMs: TIEMPO_MAXIMO_POST_MS }),
    actualizar: (e, idServidor) => actualizarIdea(idServidor, e.cuerpo, { tiempoMaximoMs: TIEMPO_MAXIMO_POST_MS }),
    // Con tiempo máximo: un GET colgado no puede retener la ronda (ni el candado entre pestañas) para siempre.
    listar: (tipo: TipoPendiente) =>
      tipo === 'tarea' ? getTareas({ tiempoMaximoMs: TIEMPO_MAXIMO_POST_MS }) : getIdeas({ tiempoMaximoMs: TIEMPO_MAXIMO_POST_MS }),
    // Lo mismo que invalidan hoy las altas directas.
    alEnviado: (tipo) => {
      if (tipo === 'tarea') {
        void queryClient.invalidateQueries({ queryKey: ['agenda'] })
        void queryClient.invalidateQueries({ queryKey: ['tareas'] })
      } else {
        void queryClient.invalidateQueries({ queryKey: ['ideas'] })
      }
    },
    usuarioConfirmado: () => usuarioConfirmadoEn(queryClient),
  }
}
