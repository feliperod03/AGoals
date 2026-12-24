import { useEffect, useRef } from 'react'

import { animar } from '@/lib/animar'
import { cn } from '@/lib/utils'
import { PULSAR } from '@/components/ui/pulsar'
import { TACTIL_CUADRADO } from '@/components/ui/tactil'
import type { Tarea } from '@/types/tarea'
import { EstadoIcono } from './EstadoIcono'
import type { Acciones } from './useAccionesTarea'

const FOCO = 'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'

/** Botón con el icono de estado de una tarea: marca hecha o reabre. Deshabilitado si está cancelada o hay una acción en curso. A1: el ícono rebota cuando el servidor confirma HECHO. */
export function BotonEstado({ tarea, acciones }: { tarea: Tarea; acciones: Acciones }) {
  const cancelada = tarea.estado === 'CANCELADO'
  const hecha = tarea.estado === 'HECHO'
  const etiqueta = cancelada
    ? `«${tarea.titulo}» está cancelada`
    : hecha
      ? `Reabrir «${tarea.titulo}»`
      : `Marcar «${tarea.titulo}» como hecha`

  // Solo rebota lo que se tocó aquí: ni al montar, ni si un refresco trae HECHO de otro dispositivo. La marca se borra si la
  // acción termina sin HECHO (la lista se refresca antes de que `pendiente` vuelva a false).
  const icono = useRef<HTMLSpanElement>(null)
  const tocada = useRef(false)
  useEffect(() => {
    if (hecha && tocada.current) animar(icono.current, { transform: ['scale(1)', 'scale(1.2)', 'scale(1)'] }, { duracion: '--dur-max' })
    if (hecha || !acciones.pendiente) tocada.current = false
  }, [hecha, acciones.pendiente])

  return (
    <button
      type="button"
      aria-label={etiqueta}
      disabled={cancelada || acciones.pendiente}
      onClick={() => {
        tocada.current = !hecha
        acciones.ejecutar(hecha ? 'reabrir' : 'hecha', tarea)
      }}
      className={cn('inline-flex size-9 shrink-0 items-center justify-center rounded-full hover:bg-muted active:bg-muted disabled:pointer-events-none disabled:opacity-60', TACTIL_CUADRADO, PULSAR, FOCO)}
    >
      <span ref={icono} className="inline-flex">
        <EstadoIcono estado={tarea.estado} />
      </span>
    </button>
  )
}
