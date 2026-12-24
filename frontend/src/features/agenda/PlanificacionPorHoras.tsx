import { ChevronDown } from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState } from 'react'

import { animar } from '@/lib/animar'
import { aFechaLocal, formatearHoraDelDia, formatearMinutos, minutosDelDia } from '@/lib/fechas'
import { cn } from '@/lib/utils'
import type { Tarea } from '@/types/tarea'
import { enfocarRespaldo } from '@/components/ui/focoRespaldo'
import { PULSAR, PULSAR_BLOQUE } from '@/components/ui/pulsar'
import { TACTIL } from '@/components/ui/tactil'
import {
  PX_POR_HORA,
  calcularRango,
  distribuirSolapes,
  etiquetaPuntual,
  plegarHorasPasadas,
  posicionBloque,
  type Bloque,
  type BloqueColocado,
  type Rango,
  type Recorte,
} from './horario'
import { DibujoPuntual, LineaPuntual } from './MarcaPuntual'
import { ErrorEnLinea, Tarjeta, TextoVacio } from '@/components/Tarjeta'

interface Props {
  bloques: Bloque[]
  /** Día que se muestra (YYYY-MM-DD) y el instante actual, para decidir si va la línea de "ahora". */
  fecha: string
  ahora: Date
  cargando: boolean
  errores: string[]
  alEditar: (tarea: Tarea) => void
}

/**
 * Tarjeta "Planificación por horas": línea de tiempo con tareas con hora y eventos. En el día de hoy (V1) empieza una
 * hora antes de la actual y las horas anteriores se pliegan tras un botón; desplegada se dibuja entera, como otro día.
 */
export function PlanificacionPorHoras({ bloques, fecha, ahora, cargando, errores, alEditar }: Props) {
  const idPlanilla = useId()
  const boton = useRef<HTMLButtonElement>(null)
  const planilla = useRef<HTMLDivElement>(null)
  // Fecha en la que se desplegó: al cambiar el día vuelve sola a plegada; salir de Hoy desmonta y también.
  const [desplegadoEn, setDesplegadoEn] = useState<string | null>(null)
  // Último elemento enfocado dentro de la tarjeta, para rescatar el foco si el paso de la hora lo pliega.
  const ultimoFoco = useRef<HTMLElement | null>(null)

  // La línea de "ahora" solo existe si se mira el día de hoy y la hora cae dentro del rango.
  const esHoy = fecha === aFechaLocal(ahora)
  const minAhora = minutosDelDia(ahora, fecha)
  const hoyPlegable = esHoy ? plegarHorasPasadas(bloques, minAhora) : null
  const desplegado = desplegadoEn === fecha
  const pliegue = hoyPlegable?.plegado ?? null
  const plegado = pliegue !== null && !desplegado

  const rango = plegado ? pliegue.rango : (hoyPlegable?.rangoDesplegado ?? calcularRango(bloques))
  const colocados = distribuirSolapes<Bloque & Recorte>(plegado ? pliegue.visibles : bloques)
  const puntuales = colocados.filter(esMarca)
  const conDuracion = colocados.filter((b) => !esMarca(b))
  // Rótulos del eje: cada hora del rango, borde inferior incluido, salvo las 24 (como el calendario, nunca «24:00»).
  const horas = Array.from({ length: rango.finHora - rango.inicioHora + 1 }, (_, i) => rango.inicioHora + i).filter((h) => h < 24)
  const alto = (rango.finHora - rango.inicioHora) * PX_POR_HORA

  const mostrarAhora = esHoy && minAhora >= rango.inicioHora * 60 && minAhora <= rango.finHora * 60
  const topAhora = (minAhora - rango.inicioHora * 60) * (PX_POR_HORA / 60)

  // Si el corte avanzó (o cambió el día) y se plegó lo que tenía el foco, el foco no queda en <body>.
  const corteHora = pliegue?.corteHora ?? null
  useLayoutEffect(() => {
    const previo = ultimoFoco.current
    if (previo && !previo.isConnected && document.activeElement === document.body) {
      if (boton.current) boton.current.focus({ preventScroll: true })
      else enfocarRespaldo()
    }
    if (previo && !previo.isConnected) ultimoFoco.current = null
  }, [corteHora, desplegado, fecha])

  // Mientras carga o si falló algo, el número sería parcial: no se muestra.
  const conNumero = !cargando && errores.length === 0 && pliegue !== null && pliegue.escondidos > 0

  return (
    <Tarjeta titulo="Planificación por horas">
      {cargando && <TextoVacio>Cargando tu agenda…</TextoVacio>}
      {errores.length > 0 && (
        <div className="mb-3 flex flex-col gap-2">
          {errores.map((e) => (
            <ErrorEnLinea key={e} mensaje={e} />
          ))}
        </div>
      )}
      {!cargando && bloques.length === 0 && errores.length === 0 && (
        <TextoVacio>No hay nada planificado por horas para hoy.</TextoVacio>
      )}

      {/* Recuerda el último elemento enfocado dentro (botón, bloques, marcas); se olvida si el foco sale y el elemento sigue. */}
      <div
        onFocus={(e) => {
          ultimoFoco.current = e.target
        }}
        onBlur={() => {
          if (ultimoFoco.current?.isConnected) ultimoFoco.current = null
        }}
      >
        {pliegue !== null && (
          <button
            ref={boton}
            type="button"
            aria-expanded={!plegado}
            aria-controls={idPlanilla}
            onClick={() => {
              setDesplegadoEn(plegado ? fecha : null)
              animar(planilla.current, { opacidad: [0.3, 1] })
            }}
            className={cn(
              'mb-3 inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm text-mut hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              TACTIL,
              PULSAR,
            )}
          >
            {plegado ? 'Ver horas anteriores' + (conNumero ? ` (${pliegue.escondidos})` : '') : 'Ocultar horas anteriores'}
            <ChevronDown className={cn('size-4 motion-safe:transition-transform', !plegado && 'rotate-180')} aria-hidden="true" />
          </button>
        )}

        {/* Sin anclaje de scroll: al desplegar se insertan horas encima de lo visible y el navegador no debe mover la página. */}
        <div ref={planilla} id={idPlanilla} className="py-3 [overflow-anchor:none]">
          <div className="relative" style={{ height: alto }}>
            {horas.map((hora) => (
              <div key={hora} className="absolute inset-x-0" style={{ top: (hora - rango.inicioHora) * PX_POR_HORA }}>
                <span className="absolute top-0 -translate-y-1/2 text-xs text-mut tabular-nums">{formatearMinutos(hora * 60)}</span>
                <div className="absolute right-0 left-14 border-t border-line" />
              </div>
            ))}

            <div className="absolute inset-y-0 right-0 left-14">
              {/* Primero las líneas de las puntuales, después los bloques y al final las marcas: la línea queda detrás de todo. */}
              {puntuales.map((b) => (
                <LineaPuntual key={'linea-' + b.clave} top={topDeMinuto(b.inicioMin, rango)} />
              ))}
              {conDuracion.map((b) => (
                <BloqueVista key={b.clave} bloque={b} rango={rango} alEditar={alEditar} />
              ))}
              {puntuales.map((b) => (
                <MarcaVista key={b.clave} bloque={b} rango={rango} alEditar={alEditar} />
              ))}
            </div>

            {mostrarAhora && (
              <div
                data-testid="linea-ahora"
                role="img"
                aria-label={'Ahora, ' + formatearMinutos(minAhora)}
                className="pointer-events-none absolute right-0 left-12 z-10 flex items-center"
                style={{ top: topAhora }}
              >
                <span className="size-2.5 shrink-0 rounded-full bg-ahora" />
                <span className="h-0.5 flex-1 bg-ahora" />
              </div>
            )}
          </div>
        </div>
      </div>
    </Tarjeta>
  )
}

/** Una tarea puntual con su tarea (la que se abre al tocarla). */
function esMarca<T extends Bloque>(b: T): b is T & { tarea: Tarea } {
  return b.puntual === true && b.tarea !== undefined
}

const topDeMinuto = (minuto: number, rango: Rango) => (minuto - rango.inicioHora * 60) * (PX_POR_HORA / 60)

/**
 * Tarea puntual: marca a su minuto. El botón se centra en el minuto y mide 28 px (la banda de ±15 min); en táctil
 * `TACTIL` lo lleva a 44 px aunque el dibujo siga fino. Se abre lo mismo que un bloque de tarea (la edición).
 */
function MarcaVista({ bloque, rango, alEditar }: { bloque: BloqueColocado & { tarea: Tarea }; rango: Rango; alEditar: (tarea: Tarea) => void }) {
  const hora = formatearHoraDelDia(bloque.inicioMin)
  return (
    <button
      type="button"
      onClick={() => alEditar(bloque.tarea)}
      aria-label={etiquetaPuntual(bloque.tarea, bloque.inicioMin)}
      title={'TAREA · ' + hora + ' — ' + bloque.titulo}
      data-testid="marca-puntual"
      className={cn(
        'absolute flex h-7 -translate-y-1/2 items-center rounded-full text-left focus-visible:z-20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
        TACTIL,
        PULSAR_BLOQUE,
      )}
      style={{
        top: topDeMinuto(bloque.inicioMin, rango),
        left: (bloque.columna / bloque.totalColumnas) * 100 + '%',
        width: 'calc(' + 100 / bloque.totalColumnas + '% - 4px)',
      }}
    >
      <DibujoPuntual hora={hora} titulo={bloque.titulo} estado={bloque.tarea.estado} prioridad={bloque.prioridad} />
    </button>
  )
}

function BloqueVista({ bloque, rango, alEditar }: { bloque: BloqueColocado & Recorte; rango: Rango; alEditar: (tarea: Tarea) => void }) {
  const { top, height } = posicionBloque(bloque.inicioMin, bloque.finMin, rango)
  const esEvento = bloque.tipo === 'evento'
  const cerrada = bloque.estado === 'HECHO' || bloque.estado === 'CANCELADO'
  // Recortado por el pliegue: se dibuja desde el corte, pero el texto conserva sus horas reales.
  const recortado = bloque.inicioRealMin !== undefined
  const etiqueta =
    (esEvento ? 'EVENTO' : 'TAREA') + ' · ' + formatearHoraDelDia(bloque.inicioRealMin ?? bloque.inicioMin) + '–' + formatearHoraDelDia(bloque.finMin)
  const corto = height < 48

  const tarea = bloque.tarea
  const Elemento = tarea ? 'button' : 'div'

  return (
    <Elemento
      {...(tarea ? { type: 'button' as const, onClick: () => alEditar(tarea) } : {})}
      className={cn(
        'absolute overflow-hidden rounded-xl px-2.5 py-1 text-left text-xs',
        esEvento ? 'bg-evento text-evento-tx' : 'bg-tarea text-tarea-tx',
        corto ? 'flex items-center gap-2' : 'flex flex-col justify-start',
        recortado && 'rounded-t-none',
        tarea && 'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
        tarea && PULSAR_BLOQUE,
      )}
      title={etiqueta + ' — ' + bloque.titulo}
      style={{
        top,
        height: height - 2,
        left: (bloque.columna / bloque.totalColumnas) * 100 + '%',
        width: 'calc(' + 100 / bloque.totalColumnas + '% - 4px)',
      }}
    >
      <span className="min-w-0 truncate font-semibold tracking-wide whitespace-nowrap">{etiqueta}</span>
      <span className={cn('min-w-0 truncate text-sm', cerrada && 'line-through opacity-80')}>{bloque.titulo}</span>
    </Elemento>
  )
}
