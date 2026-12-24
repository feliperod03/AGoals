import { afterEach, describe, expect, it, vi } from 'vitest'

import { aMilisegundos, animar } from './animar'

const proto = Element.prototype as { animate?: unknown }

afterEach(() => {
  delete proto.animate
  vi.unstubAllGlobals()
})

describe('animar', () => {
  it('sin element.animate (jsdom) o sin elemento no falla', () => {
    expect(() => animar(document.createElement('div'), { opacidad: [0, 1] })).not.toThrow()
    expect(() => animar(null, { opacidad: [0, 1] })).not.toThrow()
  })

  it('una animación nueva cancela la anterior del mismo elemento', () => {
    const cancel = vi.fn()
    const animate = vi.fn(() => ({ cancel }))
    proto.animate = animate
    const el = document.createElement('div')
    animar(el, { opacidad: [0, 1] })
    expect(cancel).not.toHaveBeenCalled()
    animar(el, { opacidad: [0, 1] })
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(animate).toHaveBeenCalledTimes(2)
  })

  it('con «reducir movimiento» no hay transform: queda el fundido, o nada si solo había movimiento', () => {
    const animate = vi.fn<(cuadros: PropertyIndexedKeyframes) => { cancel: () => void }>(() => ({ cancel: () => undefined }))
    proto.animate = animate
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    animar(document.createElement('div'), { opacidad: [0, 1], transform: ['scale(2)', 'none'] })
    expect(animate.mock.calls[0]?.[0]).toEqual({ opacity: [0, 1] })
    animar(document.createElement('div'), { transform: ['scale(2)', 'none'] })
    expect(animate).toHaveBeenCalledTimes(1)
  })

  it('lee la duración en ms o en s (el build puede reescribirla)', () => {
    expect(aMilisegundos('200ms', 1)).toBe(200)
    expect(aMilisegundos('.2s', 1)).toBe(200)
    expect(aMilisegundos('', 7)).toBe(7)
  })
})
