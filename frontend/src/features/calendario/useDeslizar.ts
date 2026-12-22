import { useRef, type MouseEvent, type PointerEvent } from 'react'

/** Recorrido horizontal mínimo, en px. */
export const DESLIZAR_MIN_PX = 60
/** El recorrido horizontal debe ser al menos esta cantidad de veces el vertical (si no, es scroll o diagonal). */
export const DESLIZAR_PROPORCION = 1.5
/** Más que esto es una pulsación larga, no un deslizamiento. */
export const DESLIZAR_MAX_MS = 700
/** Franja de cada borde de la VENTANA reservada al gesto Atrás de Android. */
export const DESLIZAR_MARGEN_BORDE_PX = 32

export type Sentido = 'anterior' | 'siguiente'
interface Punto {
  x: number
  y: number
}

/**
 * Decide si un toque que fue de `inicio` a `fin` en `duracionMs` es un deslizamiento horizontal. Dedo hacia la
 * izquierda = `siguiente`; hacia la derecha = `anterior`. `null` si no lo es (corto, diagonal, lento o nacido en un
 * borde de la ventana, donde Android usa el gesto Atrás).
 */
export function sentidoDelDeslizamiento(inicio: Punto, fin: Punto, duracionMs: number, anchoVentana: number): Sentido | null {
  if (inicio.x < DESLIZAR_MARGEN_BORDE_PX || inicio.x > anchoVentana - DESLIZAR_MARGEN_BORDE_PX) return null
  if (duracionMs > DESLIZAR_MAX_MS) return null
  const dx = fin.x - inicio.x
  const dy = fin.y - inicio.y
  if (Math.abs(dx) < DESLIZAR_MIN_PX || Math.abs(dx) < DESLIZAR_PROPORCION * Math.abs(dy)) return null
  return dx < 0 ? 'siguiente' : 'anterior'
}

/**
 * C1: manejadores de puntero para esparcir en la zona del gesto (que además lleva `touch-pan-y touch-pinch-zoom`: el
 * navegador se queda con el scroll vertical y el zoom y manda `pointercancel`, que descarta el gesto). Solo un dedo
 * táctil; mouse y lápiz no hacen nada. Se decide en `pointerup`. No hace falta `pointermove` ni `setPointerCapture`:
 * en táctil el puntero queda capturado de forma implícita por el elemento donde empezó.
 */
export function useDeslizar(alDeslizar: (sentido: Sentido) => void) {
  const gesto = useRef<{ id: number; x: number; y: number; t: number } | null>(null)
  const suprimirClic = useRef(false)

  return {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      suprimirClic.current = false // cualquier toque nuevo vuelve a valer (D7)
      if (e.pointerType !== 'touch') return
      // Un segundo dedo descarta el gesto; uno primario SIEMPRE empieza uno nuevo (si se perdió un pointerup, no se atasca).
      if (!e.isPrimary) {
        gesto.current = null
        return
      }
      gesto.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp }
    },
    onPointerUp(e: PointerEvent<HTMLElement>) {
      const g = gesto.current
      if (g === null || e.pointerId !== g.id) return
      gesto.current = null
      const sentido = sentidoDelDeslizamiento(g, { x: e.clientX, y: e.clientY }, e.timeStamp - g.t, window.innerWidth)
      if (sentido === null) return
      suprimirClic.current = true
      alDeslizar(sentido)
    },
    onPointerCancel(e: PointerEvent<HTMLElement>) {
      if (gesto.current?.id === e.pointerId) gesto.current = null
    },
    /** Fase de captura: corta el clic del día, del evento o del hueco tras un deslizamiento. `detail === 0` es teclado. */
    onClickCapture(e: MouseEvent<HTMLElement>) {
      if (suprimirClic.current && e.detail > 0) {
        e.preventDefault()
        e.stopPropagation()
      }
    },
  }
}
