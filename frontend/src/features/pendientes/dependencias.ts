import type { QueryClient } from '@tanstack/react-query'

import { actualizarIdea, crearIdea, getIdeas } from '@/api/ideas'
import { crearObjetivo, getObjetivos } from '@/api/objetivos'
import { crearProyecto, getProyectos } from '@/api/proyectos'
import { crearTarea, getTareas } from '@/api/tareas'
import { usuarioConfirmadoEn } from '@/features/sesion/useSesion'
import { CLAVE_IDEAS, CLAVE_OBJETIVOS, CLAVE_PROYECTOS } from '@/lib/clavesListas'
import { TIEMPO_MAXIMO_POST_MS, type Dependencias } from './cola'
import type { Pendiente, TipoPendiente } from './tipos'

// Cada función de `api/` se llama DENTRO de un `switch`, nunca se lee al importar este módulo: muchos tests simulan
// `@/api/proyectos` u otros con solo algunas funciones, y Vitest lanza al leer un export que el mock no define.

const OPCIONES = { tiempoMaximoMs: TIEMPO_MAXIMO_POST_MS }

function sinCaso(tipo: never): never {
  throw new Error(`Tipo de pendiente desconocido: ${String(tipo)}`)
}

function crear(e: Pendiente): Promise<unknown> {
  switch (e.tipo) {
    case 'tarea':
      return crearTarea(e.cuerpo, OPCIONES)
    case 'idea':
      return crearIdea(e.cuerpo, OPCIONES)
    case 'proyecto':
      return crearProyecto(e.cuerpo, OPCIONES)
    case 'objetivo':
      return crearObjetivo(e.cuerpo, OPCIONES)
    default:
      return sinCaso(e)
  }
}

// Con tiempo máximo: un GET colgado no puede retener la ronda (ni el candado entre pestañas) para siempre.
function listar(tipo: TipoPendiente): Promise<readonly unknown[]> {
  switch (tipo) {
    case 'tarea':
      return getTareas(OPCIONES)
    case 'idea':
      return getIdeas(OPCIONES)
    case 'proyecto':
      return getProyectos(OPCIONES)
    case 'objetivo':
      return getObjetivos(OPCIONES)
    default:
      return sinCaso(tipo)
  }
}

/** Las dependencias reales de la cola: la API, la caché de TanStack y la sesión confirmada. */
export function crearDependencias(queryClient: QueryClient): Dependencias {
  return {
    crear,
    actualizar: (e, idServidor) => actualizarIdea(idServidor, e.cuerpo, OPCIONES),
    listar,
    // Lo mismo que invalidan hoy las altas directas.
    alEnviado: (tipo) => {
      switch (tipo) {
        case 'tarea':
          void queryClient.invalidateQueries({ queryKey: ['agenda'] })
          void queryClient.invalidateQueries({ queryKey: ['tareas'] })
          return
        case 'idea':
          void queryClient.invalidateQueries({ queryKey: CLAVE_IDEAS })
          return
        // Como `invalidarJerarquia`: las dos listas (el nombre de un objetivo se ve en los proyectos y viceversa).
        case 'proyecto':
        case 'objetivo':
          void queryClient.invalidateQueries({ queryKey: CLAVE_PROYECTOS })
          void queryClient.invalidateQueries({ queryKey: CLAVE_OBJETIVOS })
          return
        default:
          sinCaso(tipo)
      }
    },
    usuarioConfirmado: () => usuarioConfirmadoEn(queryClient),
  }
}
