import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'

import { ApiError } from '@/api/client'
import { enfocarDespues, vecinoDe } from '@/components/ui/focoRespaldo'
import { borrarIdea, concluirIdea, crearIdea, reabrirIdea } from '@/api/ideas'
import { CLAVE_SESION } from '@/features/sesion/limpiar'
import type { Usuario } from '@/types/usuario'
import { controladorVivo, type ResultadoAccion } from './autoguardado'
import { borrarBorrador } from './borrador'
import { mensajeIdeaBorrada, mensajeIdeaConcluida, mensajeIdeaCreada, mensajeIdeaReabierta } from '@/lib/fechas'
import type { Idea, IdeaRequest } from '@/types/idea'
import { CLAVE_IDEAS } from './useIdeas'

/** Un diálogo de confirmación (concluir o borrar) con su error y su mutación en curso. */
export interface ConfirmacionIdea {
  idea: Idea
  /** Mensaje del servidor tal cual. El diálogo queda abierto con él. */
  error: string | null
  pendiente: boolean
  cancelar: () => void
}

export interface AccionesIdeas {
  /** El diálogo de crear está abierto (editar se hace en la hoja, `/ideas/:id`). */
  dialogo: boolean
  abrirCrear: () => void
  cerrarDialogo: () => void
  guardar: (request: IdeaRequest) => void
  errorGuardar: string | null
  guardando: boolean
  concluir: (ConfirmacionIdea & { confirmar: (conclusion: string) => void }) | null
  pedirConcluir: (idea: Idea) => void
  /** Directo, sin diálogo. Su error sale en la página (`error`). */
  reabrir: (idea: Idea) => void
  borrado: (ConfirmacionIdea & { confirmar: () => void }) | null
  pedirBorrado: (idea: Idea) => void
  /** Hay una acción en curso: los controles se deshabilitan. */
  pendiente: boolean
  /** Último error de «Reabrir» (la única acción sin diálogo). */
  error: string | null
}

interface Opciones {
  /** Confirmación para el aviso flotante de la página. */
  alMensaje: (mensaje: string) => void
}

/**
 * Foco tras una acción sobre una idea (H-25): al «⋯» de su fila si sigue en la lista (editar) o, si salió de ella
 * (concluir/reabrir con el filtro por defecto), al de la fila vecina; sin ninguna, al encabezado. El vecino se calcula
 * ANTES de la mutación, cuando la fila aún está. Solo se llama tras un éxito.
 */
function enfocarFilaDe(id: number) {
  const vecino = vecinoDe('data-menu-idea', id)
  return () => enfocarDespues([`[data-menu-idea="${id}"]`, vecino ? `[data-menu-idea="${vecino}"]` : null])
}

/**
 * Concluir, reabrir y borrar desde la LISTA: si esa idea tiene un controlador de autoguardado vivo (la hoja se cerró
 * con un PUT en vuelo o con cambios por enviar), la acción pasa por él: espera a lo pendiente y la respuesta pasa a ser
 * su base, así que un PUT tardío ya no puede borrar la conclusión. Sin controlador, va directo.
 */
function resultado<T>(r: ResultadoAccion<T>): T {
  if (r.ok) return r.valor
  throw r.error ?? new Error(r.mensaje)
}

/**
 * Acciones sobre ideas: crear, concluir, reabrir y borrar. Una sola mutación a la vez: el guard es un
 * `useRef` (no `isPending`, que se actualiza en el siguiente render y dejaría pasar un doble clic) y se libera en
 * `onSettled`, o sea cuando terminó también el refresco posterior. Toda mutación invalida `['ideas']`.
 *
 * Errores: el mensaje del servidor se muestra en el diálogo, que queda abierto. Un 404 o 409 significa que la lista
 * estaba vieja (idea borrada o concluida en otra pestaña): se refresca. Un 400 al guardar suele ser un
 * proyecto/objetivo que ya no existe: se refrescan también esas listas para que salga de los candidatos.
 */
export function useAccionesIdeas({ alMensaje }: Opciones): AccionesIdeas {
  const queryClient = useQueryClient()
  const vivo = (id: number) => {
    const usuarioId = queryClient.getQueryData<Usuario | null>(CLAVE_SESION)?.id
    return usuarioId === undefined ? undefined : controladorVivo(usuarioId, id)
  }
  const [dialogo, setDialogo] = useState(false)
  const [aConcluir, setAConcluir] = useState<Idea | null>(null)
  const [aBorrar, setABorrar] = useState<Idea | null>(null)
  const [errorReabrir, setErrorReabrir] = useState<string | null>(null)
  const enCurso = useRef(false)

  const invalidarIdeas = () => queryClient.invalidateQueries({ queryKey: CLAVE_IDEAS })
  const alFallar = async (e: Error, conListas = false) => {
    const status = e instanceof ApiError ? e.status : 0
    if (status === 404 || status === 409) await invalidarIdeas()
    if (conListas && status === 400) {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['proyectos'] }),
        queryClient.invalidateQueries({ queryKey: ['objetivos'] }),
        invalidarIdeas(),
      ])
    }
  }
  const liberar = () => {
    enCurso.current = false
  }

  const guardar = useMutation({
    mutationFn: (request: IdeaRequest) => crearIdea(request),
    onSuccess: async (_, request) => {
      setDialogo(false)
      alMensaje(mensajeIdeaCreada(request.titulo))
      await invalidarIdeas()
    },
    onError: (e) => alFallar(e, true),
    onSettled: liberar,
  })

  const concluir = useMutation({
    mutationFn: async ({ idea, conclusion }: { idea: Idea; conclusion: string }) => {
      const llamar = () => concluirIdea(idea.id, conclusion.trim() || undefined)
      const ctl = vivo(idea.id)
      return ctl ? resultado(await ctl.accionIdea(llamar)) : llamar()
    },
    onSuccess: async (_, { idea }) => {
      setAConcluir(null)
      alMensaje(mensajeIdeaConcluida(idea.titulo))
      await invalidarIdeas()
    },
    onError: (e) => alFallar(e),
    onSettled: liberar,
  })

  const reabrir = useMutation({
    mutationFn: async (idea: Idea) => {
      const llamar = () => reabrirIdea(idea.id)
      const ctl = vivo(idea.id)
      return ctl ? resultado(await ctl.accionIdea(llamar)) : llamar()
    },
    onSuccess: async (_, idea) => {
      alMensaje(mensajeIdeaReabierta(idea.titulo))
      await invalidarIdeas()
    },
    onError: async (e) => {
      setErrorReabrir(e.message)
      await alFallar(e)
    },
    onSettled: liberar,
  })

  const borrar = useMutation({
    mutationFn: async (idea: Idea) => {
      const ctl = vivo(idea.id)
      if (ctl) {
        resultado(await ctl.borrar(() => borrarIdea(idea.id)))
        return
      }
      await borrarIdea(idea.id)
      // Sin controlador, un borrador local de una idea que ya no existe quedaría marcando «Sin guardar» para siempre.
      const usuarioId = queryClient.getQueryData<Usuario | null>(CLAVE_SESION)?.id
      if (usuarioId !== undefined) borrarBorrador(usuarioId, idea.id)
    },
    onSuccess: async (_, idea) => {
      setABorrar(null)
      alMensaje(mensajeIdeaBorrada(idea.titulo))
      await invalidarIdeas()
    },
    onError: (e) => alFallar(e),
    onSettled: liberar,
  })

  /** Arranca una mutación solo si no hay otra en curso. */
  function lanzar(arrancar: () => void) {
    if (enCurso.current) return
    enCurso.current = true
    arrancar()
  }

  const pendiente = guardar.isPending || concluir.isPending || reabrir.isPending || borrar.isPending

  return {
    dialogo,
    abrirCrear: () => {
      guardar.reset()
      setDialogo(true)
    },
    cerrarDialogo: () => setDialogo(false),
    // Al crear, el foco ya vuelve a «Nueva idea».
    guardar: (request) => lanzar(() => guardar.mutate(request)),
    errorGuardar: guardar.error?.message ?? null,
    guardando: guardar.isPending,
    concluir: aConcluir
      ? {
          idea: aConcluir,
          error: concluir.error?.message ?? null,
          pendiente: concluir.isPending,
          confirmar: (conclusion) =>
            lanzar(() => {
              const despues = enfocarFilaDe(aConcluir.id)
              concluir.mutate({ idea: aConcluir, conclusion }, { onSuccess: despues })
            }),
          cancelar: () => setAConcluir(null),
        }
      : null,
    pedirConcluir: (idea) => {
      concluir.reset()
      setAConcluir(idea)
    },
    reabrir: (idea) =>
      lanzar(() => {
        setErrorReabrir(null)
        const despues = enfocarFilaDe(idea.id)
        reabrir.mutate(idea, { onSuccess: despues })
      }),
    borrado: aBorrar
      ? {
          idea: aBorrar,
          error: borrar.error?.message ?? null,
          pendiente: borrar.isPending,
          confirmar: () => lanzar(() => borrar.mutate(aBorrar)),
          cancelar: () => setABorrar(null),
        }
      : null,
    pedirBorrado: (idea) => {
      borrar.reset()
      setABorrar(idea)
    },
    pendiente,
    error: errorReabrir,
  }
}
