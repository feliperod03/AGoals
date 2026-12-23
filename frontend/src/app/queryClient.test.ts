import { MutationObserver, onlineManager, QueryClient } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { crearQueryClient } from './queryClient'

afterEach(() => onlineManager.setOnline(true))

const montados: QueryClient[] = []
afterEach(() => {
  for (const qc of montados.splice(0)) qc.unmount()
})

function mutarSinRed(queryClient: QueryClient) {
  // Montado, como en la app: así TanStack escucha los eventos `online`/`offline` de la ventana.
  queryClient.mount()
  montados.push(queryClient)
  window.dispatchEvent(new Event('offline'))
  const observador = new MutationObserver(queryClient, {
    mutationFn: () => Promise.reject(new Error('sin conexión')),
  })
  const promesa = observador.mutate().catch((e: unknown) => e)
  return { observador, promesa }
}

describe('crearQueryClient', () => {
  it('con el evento offline, una mutación falla enseguida en vez de quedar en pausa', async () => {
    const { observador, promesa } = mutarSinRed(crearQueryClient())
    await expect(promesa).resolves.toBeInstanceOf(Error)
    expect(observador.getCurrentResult().isError).toBe(true)
    expect(observador.getCurrentResult().isPaused).toBe(false)
  })

  it('(así era antes: con el modo por defecto queda en pausa)', async () => {
    const { observador } = mutarSinRed(new QueryClient())
    await vi.waitFor(() => expect(observador.getCurrentResult().isPaused).toBe(true))
  })

  it('las consultas tampoco se pausan y siguen refrescando al reconectar', () => {
    const opciones = crearQueryClient().getDefaultOptions()
    expect(opciones.queries).toMatchObject({ networkMode: 'always', refetchOnReconnect: true, retry: false, refetchOnWindowFocus: false })
    expect(opciones.mutations).toMatchObject({ networkMode: 'always' })
  })
})
