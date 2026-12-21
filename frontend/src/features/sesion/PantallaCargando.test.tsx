import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { PantallaCargando, UMBRAL_SERVIDOR_DORMIDO_MS } from './PantallaCargando'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('PantallaCargando', () => {
  it('al principio dice «Cargando…»', () => {
    render(<PantallaCargando />)
    expect(screen.getByRole('status')).toHaveTextContent('Cargando…')
    act(() => void vi.advanceTimersByTime(UMBRAL_SERVIDOR_DORMIDO_MS - 1))
    expect(screen.getByRole('status')).toHaveTextContent('Cargando…')
  })

  it('pasado el umbral explica que el servidor está despertando', () => {
    render(<PantallaCargando />)
    act(() => void vi.advanceTimersByTime(UMBRAL_SERVIDOR_DORMIDO_MS))
    expect(screen.getByRole('status')).toHaveTextContent('Despertando el servidor…')
    expect(screen.getByRole('status')).toHaveTextContent('unos 20 segundos')
  })
})
