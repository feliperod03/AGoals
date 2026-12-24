// Animaciones que dependen de un cambio (de página, de mes, de estado) y no caben en una clase. Las duraciones y la
// curva viven en `index.css`; aquí solo se leen.

const RESPALDO = { '--dur-entrar': 200, '--dur-max': 250 }
type Duracion = keyof typeof RESPALDO

function variable(nombre: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(nombre).trim()
}

/** «200ms» o «.2s» (el build puede reescribir una como la otra) en milisegundos. */
export function aMilisegundos(valor: string, respaldo: number): number {
  const n = Number.parseFloat(valor)
  if (!Number.isFinite(n)) return respaldo
  return valor.endsWith('ms') ? n : n * 1000
}

const conMovimientoReducido = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/** La animación en curso de cada elemento: una nueva la cancela, así no se acumulan. */
const enCurso = new WeakMap<Element, Animation>()

interface Fotogramas {
  opacidad?: number[]
  /** Se omite con «reducir movimiento». */
  transform?: string[]
}

/**
 * Anima `el` y lo deja como estaba (sin relleno al terminar: ningún `transform` queda puesto). `retraso` usa el relleno
 * `backwards` para que el elemento espere en su primer fotograma. Sin `element.animate` (jsdom) no hace nada.
 */
export function animar(el: Element | null, { opacidad, transform }: Fotogramas, { duracion = '--dur-entrar', retraso = 0 }: { duracion?: Duracion; retraso?: number } = {}) {
  if (!el) return
  enCurso.get(el)?.cancel()
  enCurso.delete(el)
  const cuadros: PropertyIndexedKeyframes = {}
  if (opacidad) cuadros.opacity = opacidad
  if (transform && !conMovimientoReducido()) cuadros.transform = transform
  if (Object.keys(cuadros).length === 0) return
  const animacion = el.animate?.(cuadros, {
    duration: aMilisegundos(variable(duracion), RESPALDO[duracion]),
    easing: variable('--curva-entrar') || 'ease-out',
    delay: retraso,
    fill: retraso > 0 ? 'backwards' : 'none',
  })
  if (animacion) enCurso.set(el, animacion)
}
