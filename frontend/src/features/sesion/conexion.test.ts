import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { get } from '@/api/client'
import { hayConexion, reiniciarConexion, suscribirConexion, useConexion } from './conexion'

afterEach(() => vi.unstubAllGlobals())

describe('conexion', () => {
  it('pasa a false con `offline` o con un fetch que lanza, y a true con `online` o con una respuesta', async () => {
    const oyente = vi.fn()
    const baja = suscribirConexion(oyente)
    expect(hayConexion()).toBe(true)
    window.dispatchEvent(new Event('offline'))
    expect(hayConexion()).toBe(false)
    window.dispatchEvent(new Event('online'))
    expect(hayConexion()).toBe(true)

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await get('/api/tareas').catch(() => undefined)
    expect(hayConexion()).toBe(false)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"mensaje":"x","errores":[]}', { status: 503 })))
    await get('/api/tareas').catch(() => undefined)
    expect(hayConexion()).toBe(true)
    expect(oyente).toHaveBeenCalledTimes(4)
    baja()
  })
})

describe('conexion: lo que vio la API antes de que alguien escuchara', () => {
  it('un fetch que lanza ANTES de suscribirse → useConexion da false; una respuesta HTTP → true y avisa', async () => {
    reiniciarConexion()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await get('/api/auth/yo').catch(() => undefined) // /yo falla antes de que se monte el Layout
    expect(navigator.onLine).toBe(true)

    const { result } = renderHook(() => useConexion())
    expect(result.current).toBe(false)

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"id":1,"nombreUsuario":"a","email":"a@b"}', { status: 200 })))
    await act(async () => void (await get('/api/auth/yo')))
    expect(result.current).toBe(true)
  })
})
