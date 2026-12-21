import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Button, buttonVariants } from './button'
import { claseChip } from './chip'
import { TACTIL, TACTIL_CUADRADO } from './tactil'

// M1a (H-40): el mínimo táctil de 44 px vive en un solo lugar (`tactil.ts`) y las primitivas lo heredan.
// jsdom no evalúa `@media (pointer: coarse)`: aquí se comprueban las clases; las medidas reales, con Playwright.
describe('mínimo táctil', () => {
  it('las constantes son min-h-11 (y min-w-11 en los cuadrados) bajo pointer-coarse', () => {
    expect(TACTIL).toBe('pointer-coarse:min-h-11')
    expect(TACTIL_CUADRADO).toBe('pointer-coarse:min-h-11 pointer-coarse:min-w-11')
  })

  it('las variantes de tamaño de Button lo incluyen', () => {
    expect(buttonVariants({ size: 'default' })).toContain('pointer-coarse:min-h-11')
    expect(buttonVariants({ size: 'sm' })).toContain('pointer-coarse:min-h-11')
    const icono = buttonVariants({ size: 'icon' })
    expect(icono).toContain('pointer-coarse:min-h-11')
    expect(icono).toContain('pointer-coarse:min-w-11')
  })

  it('conserva el tamaño de escritorio (h-10, h-8, size-10) junto al mínimo', () => {
    expect(buttonVariants({ size: 'default' })).toContain('h-10')
    expect(buttonVariants({ size: 'sm' })).toContain('h-8')
    expect(buttonVariants({ size: 'icon' })).toContain('size-10')
  })

  it('un Button renderizado lleva la clase', () => {
    render(<Button size="sm">Guardar</Button>)
    expect(screen.getByRole('button', { name: 'Guardar' })).toHaveClass('h-8', 'pointer-coarse:min-h-11')
  })

  it('los chips lo incluyen, activos o no, y aceptan clases extra', () => {
    expect(claseChip(false)).toContain('pointer-coarse:min-h-11')
    expect(claseChip(true)).toContain('pointer-coarse:min-h-11')
    expect(claseChip(true)).toContain('bg-acc')
    expect(claseChip(false, 'disabled:opacity-60')).toContain('disabled:opacity-60')
  })
})
