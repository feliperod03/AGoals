import { useLayoutEffect, useRef, type RefObject } from 'react'
import { useLocation, type Location } from 'react-router-dom'

import { animar } from '@/lib/animar'

type Lugar = Pick<Location, 'pathname' | 'state'>
type Entrada = 'tarjetas' | 'fundido' | null

/** Calendario no está: su semana mide posiciones al abrirse (H-30) y una subida de 8 px las desviaría. */
const CON_TARJETAS = ['/', '/cofre', '/proyectos', '/objetivos', '/ideas']

/** Cómo entra la pantalla `actual` viniendo de `anterior`; `null` = no se anima. */
export function entradaDePagina(anterior: Lugar | null, actual: Lugar): Entrada {
  // Primera carga, o solo cambió la búsqueda (filtros, mes, día).
  if (anterior === null || anterior.pathname === actual.pathname) return null
  // La idea nueva recibió su id: es la MISMA hoja (ver `HojaIdeaPage`) y se está escribiendo en ella.
  const hojaDe = (actual.state as { hojaDe?: string } | null)?.hojaDe
  if (anterior.pathname === '/ideas/nueva' && hojaDe !== undefined) return null
  return CON_TARJETAS.includes(actual.pathname) ? 'tarjetas' : 'fundido'
}

/**
 * Anima la entrada de cada página sobre el envoltorio del `Outlet`, sin `key`: nada se desmonta. El envoltorio solo
 * cambia de opacidad (un `transform` haría saltar al `Aviso`, que es `fixed` y está dentro); lo que se mueve son las tarjetas.
 */
export function useEntradaPagina(envoltorio: RefObject<HTMLElement | null>) {
  const lugar = useLocation()
  const anterior = useRef<Lugar | null>(null)

  useLayoutEffect(() => {
    const entrada = entradaDePagina(anterior.current, lugar)
    anterior.current = lugar
    const el = envoltorio.current
    if (entrada === null || !el) return
    // Desde 0,3 y no desde 0: un cuadro vacío se vería como un parpadeo.
    animar(el, { opacidad: [0.3, 1] })
    if (entrada !== 'tarjetas') return
    el.querySelectorAll('[data-tarjeta]').forEach((tarjeta, i) => {
      animar(tarjeta, { transform: ['translateY(8px)', 'none'] }, { retraso: Math.min(i, 2) * 25 })
    })
  }, [lugar, envoltorio])
}
