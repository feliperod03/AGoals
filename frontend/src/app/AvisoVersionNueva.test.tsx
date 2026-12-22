import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { describe, expect, it, vi } from 'vitest'

import { registrarAntesDeSalir } from '@/lib/antesDeSalir'
import { AvisoVersionNueva } from './AvisoVersionNueva'

function simular(hayNueva: boolean, actualizar = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useRegisterSW).mockReturnValue({
    needRefresh: [hayNueva, vi.fn()],
    offlineReady: [false, vi.fn()],
    updateServiceWorker: actualizar,
  })
  return actualizar
}

describe('AvisoVersionNueva', () => {
  it('no muestra nada si no hay versión nueva', () => {
    simular(false)
    render(<AvisoVersionNueva />)
    expect(screen.queryByText('Hay una versión nueva')).not.toBeInTheDocument()
  })

  it('con versión nueva muestra el aviso y «Actualizar» llama a updateServiceWorker', async () => {
    const actualizar = simular(true)
    render(<AvisoVersionNueva />)
    expect(screen.getByText('Hay una versión nueva')).toBeInTheDocument()
    expect(actualizar).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Actualizar' }))
    await waitFor(() => expect(actualizar).toHaveBeenCalledTimes(1))
    expect(actualizar).toHaveBeenCalledWith(true)
  })

  it('«Actualizar» recarga la página: antes espera a que termine de guardarse lo pendiente', async () => {
    const actualizar = simular(true)
    let terminar!: () => void
    const baja = registrarAntesDeSalir(() => new Promise<void>((r) => (terminar = r)))
    render(<AvisoVersionNueva />)
    await userEvent.click(screen.getByRole('button', { name: 'Actualizar' }))
    await new Promise((r) => setTimeout(r, 20))
    expect(actualizar).not.toHaveBeenCalled()
    terminar()
    await waitFor(() => expect(actualizar).toHaveBeenCalledWith(true))
    baja()
  })
})
