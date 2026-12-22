import { useCallback, useEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

import { tomarIdeaAbierta } from './retornoLista'

const clave = (llave: string) => `agoals:ideas-scroll:${llave}`

/**
 * Al volver a la lista con «Atrás» se recupera el scroll y el foco de la fila que se abrió. (`<ScrollRestoration>` no
 * existe con `BrowserRouter`; el scroll se guarda en `sessionStorage` por entrada del historial.) Devuelve la función
 * que hay que llamar al abrir una fila. `lista` = la lista ya está pintada (hasta entonces no hay a dónde ir).
 */
export function useScrollDeLista(lista: boolean): () => void {
  const { key } = useLocation()
  const tipo = useNavigationType()
  const hecho = useRef(false)

  useEffect(() => {
    if (!lista || hecho.current) return
    hecho.current = true
    if (tipo !== 'POP') return
    try {
      const y = Number(sessionStorage.getItem(clave(key)))
      if (y > 0) window.scrollTo(0, y)
    } catch {
      // Sin sessionStorage no se recupera el scroll.
    }
    const id = tomarIdeaAbierta()
    if (id !== null) document.querySelector<HTMLElement>(`[data-fila-idea="${id}"] a`)?.focus({ preventScroll: true })
  }, [lista, tipo, key])

  return useCallback(() => {
    try {
      sessionStorage.setItem(clave(key), String(window.scrollY))
    } catch {
      // Ídem.
    }
  }, [key])
}
