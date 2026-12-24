import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Estado, Tarea } from '@/types/tarea'
import { BotonEstado } from './BotonEstado'
import type { Acciones } from './useAccionesTarea'

// A1: el rebote confirma lo que se tocó, y solo cuando el estado ya es HECHO.

const proto = Element.prototype as { animate?: unknown }
const animate = vi.fn(() => ({ cancel: vi.fn() }))
const ejecutar = vi.fn()

const vista = (estado: Estado, pendiente = false) => (
  <BotonEstado tarea={{ id: 1, titulo: 'Pan', estado } as Tarea} acciones={{ ejecutar, pendiente } as unknown as Acciones} />
)
const tocar = () => userEvent.setup().click(screen.getByRole('button'))

beforeEach(() => {
  animate.mockClear()
  proto.animate = animate
})
afterEach(() => {
  delete proto.animate
})

describe('BotonEstado: rebote', () => {
  it('rebota una vez cuando lo tocado queda HECHO, no antes', async () => {
    const { rerender } = render(vista('PENDIENTE'))
    await tocar()
    rerender(vista('PENDIENTE', true))
    expect(animate).not.toHaveBeenCalled()
    rerender(vista('HECHO', true))
    rerender(vista('HECHO'))
    expect(animate).toHaveBeenCalledTimes(1)
  })

  it('no rebota al montar una tarea ya hecha ni si HECHO llega sin haberla tocado', () => {
    render(vista('HECHO')).unmount()
    const { rerender } = render(vista('PENDIENTE'))
    rerender(vista('HECHO'))
    expect(animate).not.toHaveBeenCalled()
  })

  it('si la acción falla, un HECHO posterior (otro dispositivo) no rebota', async () => {
    const { rerender } = render(vista('PENDIENTE'))
    await tocar()
    rerender(vista('PENDIENTE', true))
    rerender(vista('PENDIENTE'))
    rerender(vista('HECHO'))
    expect(animate).not.toHaveBeenCalled()
  })
})
