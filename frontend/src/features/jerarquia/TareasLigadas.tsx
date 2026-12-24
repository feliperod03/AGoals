import { useMemo, useState } from 'react'

import { enfocarDespues, vecinoDe } from '@/components/ui/focoRespaldo'
import { PrioridadChip } from '@/components/PrioridadChip'
import { Button } from '@/components/ui/button'
import { ErrorEnLinea, Tarjeta, TextoVacio } from '@/components/Tarjeta'
import { BuscadorTareas } from '@/features/agenda/BuscadorTareas'
import { EstadoIcono } from '@/features/agenda/EstadoIcono'
import { useTodasLasTareas } from '@/features/agenda/useTodasLasTareas'
import { armarArbol, type NodoCofre } from '@/features/cofre/arbol'
import { formatearDiaMes } from '@/lib/fechas'
import { normalizarTexto } from '@/lib/texto'
import { cn } from '@/lib/utils'
import type { Tarea } from '@/types/tarea'
import { candidatasTareaParaDestino, type TipoVinculo } from './candidatosVinculo'
import { esAbierto } from './tipos'
import { useObjetivos, useProyectos } from './useListasVinculo'
import { useVincularTarea } from './useVincularTarea'
import { ErrorDeCarga } from '@/features/copia/ErrorDeCarga'

interface Props {
  /** Qué vínculo directo de la tarea se mira. */
  campo: 'proyectoId' | 'objetivoId'
  id: number
  titulo: string
  /** Frase bajo el título (p. ej. dónde ver las tareas que no están en esta sección). */
  aclaracion?: string
  textoVacio: string
  /** Nombre del proyecto/objetivo (para los avisos). */
  nombre: string
  /** Solo con el proyecto/objetivo abierto se ofrecen «Nueva tarea» y «Vincular una existente» (como «Agregar proyecto» de 8.4a2). */
  abierto: boolean
  /** «Nueva tarea» (I2): el diálogo lo monta la página, porque esta carpeta no puede importar `TareaDialog`. */
  alNuevaTarea: () => void
  /** Aviso flotante de la página (la región `status` es única por página). */
  alMensaje: (mensaje: string) => void
}

/**
 * Tareas ligadas directamente a un proyecto u objetivo, con «Quitar» en cada una (solo las ligadas directamente,
 * no las subtareas anidadas), «Vincular una existente» (8.4b) y «Nueva tarea» (I2), que solo avisa a la página: ella
 * monta el diálogo con este proyecto u objetivo ya elegido. Sale de `useTodasLasTareas` (`['tareas','todas']`): cada
 * mutación de tarea ya invalida el prefijo `['tareas']`, así que se mantiene fresca sin código extra. Las subtareas ligadas también se anidan bajo su madre.
 */
export function TareasLigadas({ campo, id, titulo, aclaracion, textoVacio, nombre, abierto, alNuevaTarea, alMensaje }: Props) {
  const tipo: TipoVinculo = campo === 'proyectoId' ? 'proyecto' : 'objetivo'
  const tareas = useTodasLasTareas()
  // Mismas claves que el resto de la app (la página ya las tiene en caché); sirven para nombrar el otro proyecto/objetivo.
  const proyectos = useProyectos()
  const objetivos = useObjetivos()
  const nombres = tipo === 'proyecto' ? proyectos : objetivos
  const vinculo = useVincularTarea({ alMensaje })
  const [vinculando, setVinculando] = useState(false)
  const destino = { id, nombre }
  const candidatas = useMemo(
    () => (tareas.data ? candidatasTareaParaDestino(tipo, id, tareas.data, nombres.data) : []),
    [tipo, id, tareas.data, nombres.data],
  )
  const nodos = useMemo(() => {
    const todas = tareas.data
    if (!todas) return undefined
    const ligadas = todas
      .filter((t) => t[campo] === id)
      .sort((a, b) => Number(!esAbierto(a.estado)) - Number(!esAbierto(b.estado)) || normalizarTexto(a.titulo).localeCompare(normalizarTexto(b.titulo), 'es') || a.id - b.id)
    return { total: ligadas.length, nodos: armarArbol(todas, ligadas) }
  }, [tareas.data, campo, id])

  return (
    <Tarjeta titulo={titulo}>
      {aclaracion && <p className="mb-3 text-sm text-mut">{aclaracion}</p>}
      {abierto && (
        <div className="mb-3 flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            {/* No espera a la lista de tareas: también sirve sin red. */}
            <Button type="button" variant="secondary" size="sm" onClick={alNuevaTarea}>
              Nueva tarea
            </Button>
            {tareas.data && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={vinculo.pendiente}
                aria-expanded={vinculando}
                aria-controls={`ligadas-vincular-${campo}`}
                data-vincular-existente
                onClick={() => setVinculando((v) => !v)}
              >
                Vincular una existente
              </Button>
            )}
          </div>
          {vinculando && tareas.data && (
            <BuscadorTareas
              idInput={`ligadas-buscar-${campo}`}
              idPanel={`ligadas-vincular-${campo}`}
              etiqueta="Buscar tarea"
              candidatas={candidatas}
              deshabilitado={vinculo.pendiente}
              // Solo se cierra tras un éxito: con un error el buscador sigue abierto y el mensaje a la vista.
              alElegir={(tarea) =>
                vinculo.asignar({
                  tipo,
                  tarea,
                  destino,
                  alExito: () => setVinculando(false),
                  // El buscador se desmonta: el foco vuelve al botón que lo abrió (H-21).
                  despues: () => enfocarDespues(['[data-vincular-existente]']),
                })
              }
            />
          )}
        </div>
      )}
      {vinculo.error && (
        <div className="mb-3">
          <ErrorEnLinea mensaje={vinculo.error} />
        </div>
      )}
      {tareas.isPending && <TextoVacio>Cargando tareas…</TextoVacio>}
      <ErrorDeCarga consulta={tareas} />
      {nodos && nodos.total === 0 && <TextoVacio>{textoVacio}</TextoVacio>}
      {nodos && nodos.total > 0 && (
        <ul className="flex flex-col">
          {nodos.nodos.map((nodo) => (
            <Fila key={nodo.tarea.id} nodo={nodo} campo={campo} id={id} tipo={tipo} pendiente={vinculo.pendiente} alQuitar={(tarea) => {
                // La fila sale de la lista: el foco pasa al «Quitar» vecino o, sin ninguno, a «Vincular una existente» (H-21).
                const vecino = vecinoDe('data-quitar', tarea.id)
                vinculo.quitar({ tipo, tarea, destino, despues: () => enfocarDespues([vecino ? `[data-quitar="${vecino}"]` : null, '[data-vincular-existente]']) })
              }} />
          ))}
        </ul>
      )}
    </Tarjeta>
  )
}

interface PropsFila {
  nodo: NodoCofre
  campo: Props['campo']
  id: number
  tipo: TipoVinculo
  pendiente: boolean
  alQuitar: (tarea: Tarea) => void
}

function Fila({ nodo, ...resto }: PropsFila) {
  const { campo, id, tipo, pendiente, alQuitar } = resto
  const { tarea, subtareas, madre } = nodo
  const cerrada = !esAbierto(tarea.estado)
  // Las subtareas anidadas bajo su madre pueden no ser del proyecto/objetivo: solo se quita lo ligado directamente.
  const directa = tarea[campo] === id
  return (
    <li className="border-b border-line last:border-b-0">
      <div className="flex items-center gap-3 py-2">
        <EstadoIcono estado={tarea.estado} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex w-full min-w-0 items-center gap-3">
            <span className={cn('min-w-0 flex-1 truncate', cerrada && 'text-mut line-through')}>{tarea.titulo}</span>
            {tarea.prioridad && <PrioridadChip prioridad={tarea.prioridad} />}
          </span>
          <span className="flex flex-wrap gap-x-3 text-xs text-mut">
            <span>{tarea.fecha ? formatearDiaMes(tarea.fecha) : 'Sin fecha'}</span>
            {madre && <span>Subtarea de «{madre}»</span>}
          </span>
        </div>
        {directa && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={pendiente}
            aria-label={`Quitar «${tarea.titulo}» del ${tipo}`}
            data-quitar={tarea.id}
            onClick={() => alQuitar(tarea)}
          >
            Quitar
          </Button>
        )}
      </div>
      {subtareas.length > 0 && (
        <ul className="ml-6 flex flex-col border-l border-line pl-3">
          {subtareas.map((hija) => (
            <Fila key={hija.tarea.id} nodo={hija} {...resto} />
          ))}
        </ul>
      )}
    </li>
  )
}
