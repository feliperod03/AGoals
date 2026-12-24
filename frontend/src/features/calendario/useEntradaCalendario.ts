import { useLayoutEffect, useRef, type RefObject } from 'react'

import { animar } from '@/lib/animar'
import type { Vista } from './calendario'

/**
 * Al cambiar de mes o de semana, la cuadrícula entra desde el lado que corresponde (el siguiente, desde la derecha). Sale
 * del cambio de `periodo` («2026-11» o el lunes «2026-11-09», que se ordenan como texto), así sirve para el gesto, ‹ ›,
 * «Hoy», el teclado y «Atrás». Solo horizontal: el scroll inicial de la semana (H-30) mide alturas. No se anima al
 * montar, al cambiar de vista ni cuando llegan datos.
 */
export function useEntradaCalendario(zona: RefObject<HTMLElement | null>, vista: Vista, periodo: string) {
  const anterior = useRef({ vista, periodo })
  useLayoutEffect(() => {
    const antes = anterior.current
    anterior.current = { vista, periodo }
    if (antes.vista !== vista || antes.periodo === periodo) return
    const desde = periodo > antes.periodo ? 12 : -12
    animar(zona.current, { opacidad: [0.3, 1], transform: [`translateX(${desde}px)`, 'none'] })
  }, [zona, vista, periodo])
}
