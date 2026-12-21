import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// M1b: con el teclado de Android, Chrome (por defecto «resizes-visual») achica solo el visual viewport: `dvh` y los
// elementos fixed no se mueven y el pie de un diálogo queda detrás del teclado. `resizes-content` achica también el
// layout viewport. Se comprueba el texto del meta; el efecto real solo se ve en un teléfono (informe M1b).
describe('meta viewport de index.html', () => {
  const html = readFileSync(resolve(__dirname, '../../index.html'), 'utf8')
  const contenido = /<meta\s+name="viewport"\s+content="([^"]*)"/.exec(html)?.[1] ?? ''

  it('pide que el teclado redimensione el contenido', () => {
    expect(contenido).toContain('interactive-widget=resizes-content')
  })

  it('conserva el ancho del dispositivo y la zona segura', () => {
    expect(contenido).toContain('width=device-width')
    expect(contenido).toContain('viewport-fit=cover')
  })

  it('la regla que oculta la barra inferior con un campo de texto enfocado existe en index.css, solo táctil y móvil', () => {
    const css = readFileSync(resolve(__dirname, '../index.css'), 'utf8')
    expect(css).toMatch(/@media \(max-width: 47\.99rem\) and \(pointer: coarse\)/)
    expect(css).toContain('[data-nav-movil]')
    expect(css).toContain("textarea")
  })
})
