import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { describe, expect, it, vi } from 'vitest'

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
    expect(actualizar).toHaveBeenCalledTimes(1)
    expect(actualizar).toHaveBeenCalledWith(true)
  })
})
