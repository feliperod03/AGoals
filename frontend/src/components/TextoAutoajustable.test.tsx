import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'

import { TextoAutoajustable } from './TextoAutoajustable'

function Prueba({ inicial = '' }: { inicial?: string }) {
  const [v, setV] = useState(inicial)
  return <TextoAutoajustable aria-label="Notas" value={v} onChange={setV} className="p-2" />
}

describe('TextoAutoajustable', () => {
  it('una réplica invisible refleja el texto, con un salto final para la última línea', async () => {
    const { container } = render(<Prueba inicial="uno" />)
    const replica = container.querySelector('[data-replica]')!
    expect(replica).toHaveAttribute('aria-hidden', 'true')
    expect(replica.textContent).toBe('uno\n')
    await userEvent.type(screen.getByRole('textbox', { name: 'Notas' }), '\ndos')
    expect(container.querySelector('[data-replica]')!.textContent).toBe('uno\ndos\n')
  })

  it('nunca fija el alto con estilos en línea (así el scroll no salta al crecer)', async () => {
    render(<Prueba />)
    const area = screen.getByRole('textbox', { name: 'Notas' })
    await userEvent.type(area, 'a\nb\nc\nd')
    expect(area.getAttribute('style')).toBeNull()
    expect(area).toHaveClass('resize-none', 'overflow-hidden')
  })

  it('el texto va y viene por onChange; admite pegar un texto muy largo', async () => {
    render(<Prueba />)
    const area = screen.getByRole('textbox', { name: 'Notas' })
    await userEvent.click(area)
    const largo = 'línea de texto\n'.repeat(5000)
    await userEvent.paste(largo)
    expect(area).toHaveValue(largo)
  })
})
