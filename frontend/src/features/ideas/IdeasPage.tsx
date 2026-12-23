import { Plus } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'

import { Aviso } from '@/components/Aviso'
import { ErrorEnLinea, Tarjeta, TextoVacio } from '@/components/Tarjeta'
import { Button } from '@/components/ui/button'
import { useMensajeTemporal } from '@/features/agenda/useMensajeTemporal'
import { CONFIG_OBJETIVO, CONFIG_PROYECTO } from '@/features/jerarquia/config'
import { useListaJerarquia } from '@/features/jerarquia/useListaJerarquia'
import { CLAVE_SESION } from '@/features/sesion/limpiar'
import { hayWebLocks } from '@/lib/candados'
import type { Usuario } from '@/types/usuario'
import { DialogosIdeas } from './DialogosIdeas'
import { idsConBorrador } from './borrador'
import { filtrarIdeas, ordenarIdeas, textoVacioIdeas, type FiltrosIdeas as Filtros } from './filtros'
import { filtrosAQuery, filtrosDesdeQuery } from './filtrosUrl'
import { FiltrosIdeas } from './FiltrosIdeas'
import { ListaIdeas } from './ListaIdeas'
import { useBorradorNuevoOfrecible } from './nuevaIdea'
import { useAccionesIdeas } from './useAccionesIdeas'
import { useIdeas } from './useIdeas'
import { useScrollDeLista } from './useScrollDeLista'
import { ErrorDeCarga } from '@/features/copia/ErrorDeCarga'
import { errorVisible } from '@/features/copia/estado'

/**
 * Página Ideas: lista compacta con filtros (en la URL, con `replace`: recargar o volver con «Atrás» deja la misma vista),
 * crear / concluir / reabrir / borrar y aviso flotante. Editar es abrir la hoja (`/ideas/:id`).
 */
export function IdeasPage() {
  const ideas = useIdeas()
  // Las mismas consultas del Cofre y de Proyectos/Objetivos (comparten caché): nombres del vínculo y candidatos.
  const proyectos = useListaJerarquia(CONFIG_PROYECTO)
  const objetivos = useListaJerarquia(CONFIG_OBJETIVO)
  // Los filtros viven en la URL. La búsqueda, además, en un estado propio: un campo controlado por la URL (que el
  // router actualiza en una transición) podría quedar atrasado respecto de lo que se teclea y mover el cursor.
  const [params, setParams] = useSearchParams()
  const [busqueda, setBusqueda] = useState(() => params.get('q') ?? '')
  const filtros = useMemo<Filtros>(() => ({ ...filtrosDesdeQuery(params), busqueda }), [params, busqueda])
  const cambiarFiltros = (nuevos: Filtros) => {
    setBusqueda(nuevos.busqueda)
    setParams(filtrosAQuery(nuevos), { replace: true })
  }
  const confirmacion = useMensajeTemporal()
  const acciones = useAccionesIdeas({ alMensaje: confirmacion.mostrar })

  // Aviso que deja la hoja al borrar una idea (llega en el estado de la navegación; se limpia para que no se repita).
  const ubicacion = useLocation()
  const navigate = useNavigate()
  const avisoDeLaHoja = (ubicacion.state as { aviso?: string } | null)?.aviso
  const { mostrar } = confirmacion
  useEffect(() => {
    if (!avisoDeLaHoja) return
    mostrar(avisoDeLaHoja)
    navigate({ pathname: ubicacion.pathname, search: ubicacion.search }, { replace: true, state: null })
  }, [avisoDeLaHoja, mostrar, navigate, ubicacion.pathname, ubicacion.search])

  // Filas con un borrador sin guardar en este dispositivo (se lee la sesión sin suscribirse: ya está cargada).
  const queryClient = useQueryClient()
  const usuarioId = queryClient.getQueryData<Usuario | null>(CLAVE_SESION)?.id
  const conBorrador = useMemo(() => (usuarioId === undefined || !ideas.data ? new Set<number>() : idsConBorrador(usuarioId)), [usuarioId, ideas.data])

  const visibles = useMemo(() => (ideas.data ? ordenarIdeas(filtrarIdeas(ideas.data, filtros)) : undefined), [ideas.data, filtros])
  const guardarScroll = useScrollDeLista(visibles !== undefined)
  // Una idea nueva que no llegó a guardarse (el POST falló o se cortó): se avisa y se puede seguir con ella. Solo sin
  // Web Locks: con ellos esos borradores pasan solos a la cola (S1b) y se siguen desde «Por enviar».
  const nuevaSinGuardar = useBorradorNuevoOfrecible(hayWebLocks() ? undefined : usuarioId)
  const listaProyectos = { lista: proyectos.data, error: errorVisible(proyectos) !== null }
  const listaObjetivos = { lista: objetivos.data, error: errorVisible(objetivos) !== null }

  return (
    <div>
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 data-foco-respaldo tabIndex={-1} className="text-4xl outline-none">Ideas</h1>
          <p className="mt-1 text-sm text-mut">Lo que se te ocurre, con su conclusión cuando la cierras. Por defecto, las planteadas.</p>
        </div>
        <Button asChild>
          <Link to="/ideas/nueva" state={{ desdeLista: true }} onClick={guardarScroll}>
            <Plus aria-hidden="true" />
            Nueva idea
          </Link>
        </Button>
      </header>
      <Aviso
        mensaje={confirmacion.mensaje}
        saliendo={confirmacion.saliendo}
        alCerrar={confirmacion.cerrar}
        alPausar={confirmacion.pausar}
        alReanudar={confirmacion.reanudar}
      />

      {nuevaSinGuardar && (
        <p data-nueva-sin-guardar className="mb-4 rounded-xl border border-line px-4 py-3 text-sm">
          Tienes una idea nueva sin guardar: «{nuevaSinGuardar.resumen}».{' '}
          <Link to="/ideas/nueva" state={{ desdeLista: true }} className="rounded-sm font-medium underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            Seguir con ella
          </Link>
        </p>
      )}

      <Tarjeta titulo="Ideas">
        <div className="mb-4">
          <FiltrosIdeas filtros={filtros} alCambiar={cambiarFiltros} proyectos={listaProyectos} objetivos={listaObjetivos} />
        </div>

        {ideas.isPending && <TextoVacio>Cargando ideas…</TextoVacio>}
        <ErrorDeCarga consulta={ideas} />
        {acciones.error && (
          <div className="mb-3">
            <ErrorEnLinea mensaje={acciones.error} />
          </div>
        )}
        {(errorVisible(proyectos) !== null || errorVisible(objetivos) !== null) && (
          <p className="mb-2 text-xs text-mut">No se pudieron cargar los proyectos u objetivos: se muestran con su número.</p>
        )}
        {ideas.data?.length === 0 && <TextoVacio>Aún no tienes ideas.</TextoVacio>}
        {ideas.data && ideas.data.length > 0 && visibles?.length === 0 && (
          <TextoVacio>{textoVacioIdeas(filtros, { proyectos: proyectos.data, objetivos: objetivos.data })}</TextoVacio>
        )}
        {visibles && visibles.length > 0 && (
          <>
            <p className="mb-2 text-sm text-mut">
              {visibles.length} {visibles.length === 1 ? 'idea' : 'ideas'}
            </p>
            <ListaIdeas ideas={visibles} proyectos={proyectos.data} objetivos={objetivos.data} acciones={acciones} conBorrador={conBorrador} alAbrir={guardarScroll} />
          </>
        )}
      </Tarjeta>

      <DialogosIdeas acciones={acciones} />
    </div>
  )
}
