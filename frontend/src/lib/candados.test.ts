import { describe, expect, it, vi } from 'vitest'

import { simularLocks } from '@/test/locks'
import { conCandado, hayWebLocks, sostenerCandado } from './candados'

describe('candados', () => {
  it('sin Web Locks: conCandado hace el trabajo y sostenerCandado no hace nada (avisa enseguida)', async () => {
    expect(hayWebLocks()).toBe(false)
    const trabajo = vi.fn()
    expect(await conCandado('x', trabajo)).toBe(true)
    expect(trabajo).toHaveBeenCalledTimes(1)
    const alObtener = vi.fn()
    sostenerCandado('x', alObtener)()
    expect(alObtener).toHaveBeenCalledTimes(1)
  })

  it('con Web Locks: mientras alguien lo sostiene, conCandado (ifAvailable) no hace el trabajo; al soltarlo, sí', async () => {
    const locks = simularLocks()
    const soltar = sostenerCandado('x')
    expect(locks.tomado('x')).toBe(true)
    const trabajo = vi.fn()
    expect(await conCandado('x', trabajo)).toBe(false)
    expect(trabajo).not.toHaveBeenCalled()
    soltar()
    await vi.waitFor(() => expect(locks.tomado('x')).toBe(false))
    expect(await conCandado('x', trabajo)).toBe(true)
    expect(trabajo).toHaveBeenCalledTimes(1)
  })

  it('soltar antes de que se conceda: al concederse se suelta en el acto', async () => {
    const locks = simularLocks()
    const otra = locks.sostenerDesdeOtraPestana('x')
    const alObtener = vi.fn()
    const soltar = sostenerCandado('x', alObtener)
    soltar()
    otra()
    await vi.waitFor(() => expect(alObtener).toHaveBeenCalledTimes(1))
    await vi.waitFor(() => expect(locks.tomado('x')).toBe(false))
  })
})
