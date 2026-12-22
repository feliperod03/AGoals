import { describe, expect, it } from 'vitest'

import { sentidoDelDeslizamiento } from './useDeslizar'

const ANCHO = 400
const desde = (x: number, y = 300) => ({ x, y })

describe('sentidoDelDeslizamiento', () => {
  it('dedo a la izquierda = siguiente; a la derecha = anterior', () => {
    expect(sentidoDelDeslizamiento(desde(300), desde(200), 200, ANCHO)).toBe('siguiente')
    expect(sentidoDelDeslizamiento(desde(100), desde(200), 200, ANCHO)).toBe('anterior')
  })

  it('bajo el umbral no es un deslizamiento; justo en 60 px sí', () => {
    expect(sentidoDelDeslizamiento(desde(200), desde(141), 200, ANCHO)).toBeNull()
    expect(sentidoDelDeslizamiento(desde(200), desde(140), 200, ANCHO)).toBe('siguiente')
  })

  it('una diagonal no cuenta: hace falta 1,5 veces más recorrido horizontal que vertical', () => {
    expect(sentidoDelDeslizamiento(desde(200, 300), desde(120, 360), 200, ANCHO)).toBeNull()
    expect(sentidoDelDeslizamiento(desde(200, 300), desde(110, 360), 200, ANCHO)).toBe('siguiente')
  })

  it('un arrastre vertical no cuenta', () => {
    expect(sentidoDelDeslizamiento(desde(200, 300), desde(190, 500), 200, ANCHO)).toBeNull()
  })

  it('lento (más de 700 ms) no cuenta; 700 ms sí', () => {
    expect(sentidoDelDeslizamiento(desde(300), desde(200), 701, ANCHO)).toBeNull()
    expect(sentidoDelDeslizamiento(desde(300), desde(200), 700, ANCHO)).toBe('siguiente')
  })

  it('un toque que nace a menos de 32 px de cualquier borde de la ventana se ignora', () => {
    expect(sentidoDelDeslizamiento(desde(31), desde(200), 200, ANCHO)).toBeNull()
    expect(sentidoDelDeslizamiento(desde(32), desde(200), 200, ANCHO)).toBe('anterior')
    expect(sentidoDelDeslizamiento(desde(369), desde(200), 200, ANCHO)).toBeNull()
    expect(sentidoDelDeslizamiento(desde(368), desde(200), 200, ANCHO)).toBe('siguiente')
  })
})
