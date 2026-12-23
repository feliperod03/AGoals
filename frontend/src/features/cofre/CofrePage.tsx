import { Plus } from 'lucide-react'
import { useMemo, useState } from 'react'

import { ErrorEnLinea, Tarjeta, TextoVacio } from '@/components/Tarjeta'
import { Button } from '@/components/ui/button'
import { DialogosAcciones } from '@/features/agenda/DialogosAcciones'
import { puedeAgendarParaHoy } from '@/features/agenda/formularioTarea'
import { TareaDialog, type EstadoTareaDialog } from '@/features/agenda/TareaDialog'
import { useAccionesTarea } from '@/features/agenda/useAccionesTarea'
import { useAgendarTarea } from '@/features/agenda/useAgendarTarea'
import { useAhora } from '@/features/agenda/useAhora'
import { Aviso } from '@/components/Aviso'
import { useMensajeTemporal } from '@/features/agenda/useMensajeTemporal'
import type { Tarea } from '@/types/tarea'
import { AgendarDialog } from './AgendarDialog'
import { subtareasCandidatas } from './arbol'
import { hayFiltrosActivos, textoSinResultados } from './filtros'
import { ListaCofre } from './ListaCofre'
import { PanelFiltros } from './PanelFiltros'
import { useCofre } from './useCofre'
import { errorVisible } from '@/features/copia/estado'

/**
 * Página Cofre (rebanada 8.3b): inventario de todas las tareas con filtros, orden y subtareas anidadas.
 * Por defecto muestra las abiertas sin fecha. Reutiliza las acciones rápidas de Hoy y agrega "Agendar para hoy".
 */
export function CofrePage() {
  const { hoy } = useAhora()
  const cofre = useCofre(hoy)
  // `{}` = diálogo para crear; `{ tarea }` = para editar; `{ padre }` = subtarea de `padre`; `null` = cerrado.
  const [dialogo, setDialogo] = useState<EstadoTareaDialog | null>(null)
  const [aAgendar, setAAgendar] = useState<{ tarea: Tarea; candidatas: number } | null>(null)
  const confirmacion = useMensajeTemporal()
  const acciones = useAccionesTarea({
    alMensaje: confirmacion.mostrar,
    alTerminar: (tareaId) => setDialogo((actual) => (actual?.tarea?.id === tareaId ? null : actual)),
    alSubtarea: (madre) => setDialogo({ padre: madre }),
  })
  const agendar = useAgendarTarea({ hoy, alAgendar: confirmacion.mostrar })

  const proyectos = useMemo(() => new Map((cofre.proyectos.data ?? []).map((p) => [p.id, p.nombre])), [cofre.proyectos.data])
  const objetivos = useMemo(() => new Map((cofre.objetivos.data ?? []).map((o) => [o.id, o.nombre])), [cofre.objetivos.data])
  const nombres = { proyectos, objetivos }
  const errorListados = errorVisible(cofre.proyectos)?.message ?? errorVisible(cofre.objetivos)?.message ?? null
  const errorTareas = errorVisible(cofre.tareas)
  // Mientras se agenda también se bloquean las demás acciones.
  const accionesOcupadas = { ...acciones, pendiente: acciones.pendiente || agendar.isPending }

  function pedirAgendar(tarea: Tarea) {
    agendar.reset()
    const candidatas = subtareasCandidatas(tarea, cofre.tareas.data ?? [], hoy).length
    // Sin subtareas candidatas no hay nada que preguntar: se agenda directo y un error sale en el cartel de la página.
    if (candidatas === 0) agendar.mutate({ tarea, incluirSubtareas: false })
    else setAAgendar({ tarea, candidatas })
  }

  const confirmarAgendar = (tarea: Tarea, incluirSubtareas: boolean) =>
    agendar.mutate({ tarea, incluirSubtareas }, { onSuccess: () => setAAgendar(null) })

  const filtrando = hayFiltrosActivos(cofre.filtros)

  return (
    <div>
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 data-foco-respaldo tabIndex={-1} className="text-4xl outline-none">Cofre</h1>
          <p className="mt-1 text-sm text-mut">Todas tus tareas, con filtros. Por defecto, las abiertas que aún no tienen fecha.</p>
        </div>
        <Button
          onClick={() => {
            // El aviso flotante va sobre los diálogos (z-[60]): al anotar varias seguidas taparía «Guardar».
            confirmacion.cerrarTemporal()
            setDialogo({})
          }}
        >
          <Plus aria-hidden="true" />
          Nueva tarea
        </Button>
      </header>
      <Aviso
        mensaje={confirmacion.mensaje}
        saliendo={confirmacion.saliendo}
        persistente={confirmacion.persistente}
        alCerrar={confirmacion.cerrar}
        alPausar={confirmacion.pausar}
        alReanudar={confirmacion.reanudar}
      />

      <Tarjeta titulo="Tareas">
        <div className="mb-4">
          <PanelFiltros
            filtros={cofre.filtros}
            alCambiarFiltros={cofre.setFiltros}
            alVolverALaVistaPorDefecto={cofre.volverALaVistaPorDefecto}
            orden={cofre.orden}
            sentido={cofre.sentido}
            alCambiarOrden={cofre.setOrden}
            alInvertirSentido={cofre.invertirSentido}
            anclados={cofre.anclados}
            alCambiarAnclados={cofre.cambiarAnclados}
            proyectos={cofre.proyectos.data}
            objetivos={cofre.objetivos.data}
            errorListados={errorListados}
            nombres={nombres}
          />
        </div>

        {cofre.tareas.isPending && <TextoVacio>Cargando tus tareas…</TextoVacio>}
        {errorTareas && <ErrorEnLinea mensaje={errorTareas.message} />}
        {acciones.error && (
          <div className="mb-3">
            <ErrorEnLinea mensaje={acciones.error} alDescartar={acciones.limpiarError} />
          </div>
        )}
        {agendar.error && !aAgendar && (
          <div className="mb-3">
            <ErrorEnLinea mensaje={agendar.error.message} alDescartar={agendar.reset} />
          </div>
        )}
        {cofre.arbol && cofre.arbol.filtradas.length === 0 && (
          <TextoVacio>{filtrando ? textoSinResultados(cofre.filtros, nombres) : 'No hay tareas sin fecha.'}</TextoVacio>
        )}
        {cofre.arbol && cofre.arbol.filtradas.length > 0 && (
          <>
            <p className="mb-2 text-sm text-mut">
              {cofre.arbol.filtradas.length} {cofre.arbol.filtradas.length === 1 ? 'tarea' : 'tareas'}
            </p>
            <ListaCofre
              nodos={cofre.arbol.nodos}
              hoy={hoy}
              proyectos={proyectos}
              objetivos={objetivos}
              acciones={accionesOcupadas}
              alEditar={(tarea) => setDialogo({ tarea })}
              alAgendar={pedirAgendar}
              puedeAgendar={(tarea) => puedeAgendarParaHoy(tarea, hoy)}
            />
          </>
        )}
      </Tarjeta>

      <TareaDialog
        abierto={dialogo}
        alCerrar={() => {
          // El error de una acción lanzada desde el diálogo es del diálogo: no queda colgado en la lista.
          acciones.limpiarError()
          setDialogo(null)
        }}
        alGuardar={confirmacion.mostrar}
        acciones={acciones}
      />
      <AgendarDialog
        abierto={aAgendar}
        pendiente={agendar.isPending}
        error={agendar.error?.message ?? null}
        alConfirmar={confirmarAgendar}
        alCerrar={() => {
          setAAgendar(null)
          agendar.reset()
        }}
      />
      <DialogosAcciones acciones={acciones} hoy={hoy} />
    </div>
  )
}
