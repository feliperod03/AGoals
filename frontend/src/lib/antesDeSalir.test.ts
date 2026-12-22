import { afterEach, describe, expect, it, vi } from 'vitest'

import { ejecutarAntesDeSalir, registrarAntesDeSalir } from './antesDeSalir'

const bajas: Array<() => void> = []
afterEach(() => {
  bajas.splice(0).forEach((b) => b())
  vi.useRealTimers()
})
const registrar = (t: () => Promise<unknown>) => {
  const baja = registrarAntesDeSalir(t)
  bajas.push(baja)
  return baja
}

describe('antesDeSalir', () => {
  it('sin tareas resuelve enseguida', async () => {
    await expect(ejecutarAntesDeSalir()).resolves.toBeUndefined()
  })

  it('espera a todas las tareas', async () => {
    let fin = 0
    registrar(async () => {
      await Promise.resolve()
      fin++
    })
    registrar(async () => {
      await new Promise((r) => setTimeout(r, 5))
      fin++
    })
    await ejecutarAntesDeSalir()
    expect(fin).toBe(2)
  })

  it('una tarea que falla (o lanza) no frena a las demás', async () => {
    const buena = vi.fn(async () => undefined)
    registrar(async () => {
      throw new Error('mal')
    })
    registrar(() => {
      throw new Error('lanza en seco')
    })
    registrar(buena)
    await expect(ejecutarAntesDeSalir()).resolves.toBeUndefined()
    expect(buena).toHaveBeenCalled()
  })

  it('respeta el tiempo máximo: una tarea colgada no deja la salida esperando', async () => {
    vi.useFakeTimers()
    registrar(() => new Promise(() => {}))
    const espera = ejecutarAntesDeSalir(5000)
    await vi.advanceTimersByTimeAsync(5000)
    await expect(espera).resolves.toBeUndefined()
  })

  it('una tarea dada de baja ya no se ejecuta', async () => {
    const tarea = vi.fn(async () => undefined)
    const baja = registrar(tarea)
    baja()
    await ejecutarAntesDeSalir()
    expect(tarea).not.toHaveBeenCalled()
  })
})
