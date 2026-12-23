import { QueryClient } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { USUARIO_PRUEBA } from '@/test/sesion'
import { escribirPendiente, leerPendientes } from './almacen'
import { ronda, TIEMPO_MAXIMO_POST_MS } from './cola'
import { crearDependencias } from './dependencias'
import type { Pendiente } from './tipos'

const CUERPO = { titulo: 'Pagar la luz', descripcion: null, prioridad: null, fecha: null, horaInicio: null, horaFin: null }

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('crearDependencias (API real con fetch simulado)', () => {
  it('el GET para conciliar tiene tiempo máximo: colgado, la ronda termina a los 45 s sin enviar nada; la siguiente concilia y envía', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-22T10:00:00-03:00'))
    const queryClient = new QueryClient()
    queryClient.setQueryData(['sesion'], USUARIO_PRUEBA)
    escribirPendiente(1, {
      v: 1,
      id: 'e1',
      tipo: 'tarea',
      cuerpo: CUERPO,
      creadoEn: '2026-12-22T09:58:00-03:00',
      intento: { cuerpo: CUERPO, en: '2026-12-22T09:59:00-03:00' },
      rechazo: null,
    } as Pendiente)

    let redMala = true
    const f = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      if (redMala) return new Promise((_, rechazar) => init?.signal?.addEventListener('abort', () => rechazar(new DOMException('abortado', 'AbortError'))))
      if (init?.method === 'POST') return Promise.resolve(new Response(JSON.stringify({ id: 80, ...CUERPO, fechaCreacion: '2026-12-22T10:01:00-03:00' }), { status: 201 }))
      return Promise.resolve(new Response('[]', { status: 200 })) // GET /api/tareas: no se había creado
    })
    vi.stubGlobal('fetch', f)
    const deps = crearDependencias(queryClient)

    let terminada = false
    const primera = ronda(1, deps).then(() => (terminada = true))
    await vi.advanceTimersByTimeAsync(TIEMPO_MAXIMO_POST_MS - 1)
    expect(terminada).toBe(false)
    expect(f.mock.calls.map((c) => c[0])).toEqual(['/api/tareas'])
    await vi.advanceTimersByTimeAsync(1)
    await primera
    expect(terminada).toBe(true)
    expect(f.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === 'POST')).toBe(false)
    expect(leerPendientes(1)).toHaveLength(1)

    redMala = false
    await ronda(1, deps)
    expect(f.mock.calls.slice(1).map((c) => [(c[1] as RequestInit | undefined)?.method ?? 'GET', c[0]])).toEqual([
      ['GET', '/api/tareas'],
      ['POST', '/api/tareas'],
    ])
    expect(leerPendientes(1)).toEqual([])
  })
})
