import { EstadoIcono } from '@/features/agenda/EstadoIcono'
import { cn } from '@/lib/utils'
import type { Estado, Prioridad } from '@/types/tarea'

/**
 * Línea fina discontinua a lo ancho, a la altura de una tarea puntual. Va ANTES de los bloques en el DOM, así queda
 * detrás de ellos. Es de color de tarea, 1 px y discontinua: la de «ahora» es del color `ahora`, sólida y de 2 px.
 */
export function LineaPuntual({ top }: { top: number }) {
  return (
    <div
      data-testid="linea-puntual"
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 border-t border-dashed border-tarea-tx/40"
      style={{ top }}
    />
  )
}

/**
 * Punto de prioridad, que se distingue por forma y relleno, no solo por color: ALTA grande y del color `alta`, MEDIA
 * mediano y relleno con el color del texto, BAJA solo contorno (el relleno de `media` casi no se ve sobre la píldora).
 */
function PuntoPrioridad({ prioridad }: { prioridad: Prioridad }) {
  return (
    <span
      className={cn(
        'hidden shrink-0 rounded-full @min-[150px]:inline-block',
        prioridad === 'ALTA' && 'size-2.5 bg-alta ring-1 ring-tarea-tx/60',
        prioridad === 'MEDIA' && 'size-2 bg-tarea-tx/60',
        prioridad === 'BAJA' && 'size-2 ring-1 ring-tarea-tx/60',
      )}
    />
  )
}

interface DibujoProps {
  hora: string
  titulo: string
  estado: Estado
  prioridad: Prioridad | null
}

/**
 * Lo que se ve de una tarea puntual: un punto hueco y una píldora con la hora, el estado, la prioridad y el título en una
 * línea. Es solo decoración (`aria-hidden`): el nombre accesible lo pone quien lo usa (`etiquetaPuntual`). Es su propio
 * container query: en una media columna estrecha (< 150 px) la prioridad se oculta y el título cede, pero la hora siempre se ve.
 */
export function DibujoPuntual({ hora, titulo, estado, prioridad }: DibujoProps) {
  const cerrada = estado === 'HECHO' || estado === 'CANCELADO'
  return (
    <span aria-hidden="true" className="@container flex w-full min-w-0 items-center gap-1">
      <span className="size-2.5 shrink-0 rounded-full border-2 border-tarea-tx bg-card" />
      <span
        className={cn(
          'flex min-w-0 flex-1 items-center gap-1 overflow-hidden rounded-full bg-tarea px-1.5 py-0.5 text-xs leading-4',
          cerrada ? 'text-mut' : 'text-tarea-tx',
        )}
      >
        <span className="shrink-0 font-semibold tabular-nums">{hora}</span>
        <span className="inline-flex shrink-0 [&_svg]:size-3.5">
          <EstadoIcono estado={estado} decorativo />
        </span>
        {prioridad && <PuntoPrioridad prioridad={prioridad} />}
        <span className={cn('min-w-0 truncate', cerrada && 'line-through')}>{titulo}</span>
      </span>
    </span>
  )
}
