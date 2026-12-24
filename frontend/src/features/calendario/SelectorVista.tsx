import { useLayoutEffect, useRef } from 'react'

import { PULSAR } from '@/components/ui/pulsar'
import { TACTIL } from '@/components/ui/tactil'
import { animar } from '@/lib/animar'
import { cn } from '@/lib/utils'
import type { Vista } from './calendario'

const OPCIONES: { vista: Vista; texto: string }[] = [
  { vista: 'mes', texto: 'Mes' },
  { vista: 'semana', texto: 'Semana' },
]

/** «Mes | Semana»: dos botones con `aria-pressed` en un grupo con nombre (no es un radio: cada uno navega). */
export function SelectorVista({ vista, alCambiar }: { vista: Vista; alCambiar: (vista: Vista) => void }) {
  // A1: la píldora ocupa la celda activa; al cambiar, entra desde donde estaba (los dos botones tienen anchos distintos).
  const pildora = useRef<HTMLSpanElement>(null)
  const anterior = useRef<{ vista: Vista; x: number; ancho: number } | null>(null)
  useLayoutEffect(() => {
    const el = pildora.current
    if (!el) return
    const antes = anterior.current
    const ahora = { vista, x: el.offsetLeft, ancho: el.offsetWidth }
    anterior.current = ahora
    if (antes === null || antes.vista === vista || ahora.ancho === 0) return
    animar(el, { transform: [`translateX(${antes.x - ahora.x}px) scaleX(${antes.ancho / ahora.ancho})`, 'none'] })
  }, [vista])

  return (
    <div role="group" aria-label="Vista" className="relative inline-grid grid-flow-col rounded-full border border-line bg-card p-0.5">
      <span
        ref={pildora}
        aria-hidden="true"
        data-pildora={vista}
        className={cn('absolute inset-0 origin-left rounded-full bg-acc', vista === 'mes' ? '[grid-area:1/1/2/2]' : '[grid-area:1/2/2/3]')}
      />
      {OPCIONES.map((opcion) => {
        const activa = opcion.vista === vista
        return (
          <button
            key={opcion.vista}
            type="button"
            aria-pressed={activa}
            onClick={() => alCambiar(opcion.vista)}
            className={cn(
              'relative rounded-full px-3.5 py-1.5 text-sm font-medium', TACTIL, PULSAR, 'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              activa ? 'text-acc-tx' : 'text-tx hover:bg-line/60',
            )}
          >
            {opcion.texto}
          </button>
        )
      })}
    </div>
  )
}
