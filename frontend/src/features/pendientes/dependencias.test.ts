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

// S3a
const PROYECTO = { nombre: 'Casa', descripcion: null, estado: 'PENDIENTE', prioridad: null, padreId: null, objetivoId: 6 }
const OBJETIVO = { nombre: 'Salud', descripcion: null, estado: 'PENDIENTE', prioridad: null, padreId: null }

describe.each([
  { tipo: 'proyecto' as const, cuerpo: PROYECTO, ruta: '/api/proyectos' },
  { tipo: 'objetivo' as const, cuerpo: OBJETIVO, ruta: '/api/objetivos' },
])('crearDependencias: $tipo', ({ tipo, cuerpo, ruta }) => {
  function preparar(responder: (url: string, init?: RequestInit) => Promise<Response>) {
    const queryClient = new QueryClient()
    queryClient.setQueryData(['sesion'], USUARIO_PRUEBA)
    const invalidar = vi.spyOn(queryClient, 'invalidateQueries')
    const f = vi.fn().mockImplementation(responder)
    vi.stubGlobal('fetch', f)
    return { deps: crearDependencias(queryClient), f, invalidar }
  }
  const colgada = (_url: string, init?: RequestInit) =>
    new Promise<Response>((_, rechazar) => init?.signal?.addEventListener('abort', () => rechazar(new DOMException('abortado', 'AbortError'))))

  it(`POST a ${ruta} con el cuerpo, e invalida las dos listas`, async () => {
    const { deps, f, invalidar } = preparar(async (_url, init) =>
      init?.method === 'POST' ? new Response(JSON.stringify({ id: 80, ...cuerpo, fechaCreacion: '2026-12-22T10:01:00-03:00' }), { status: 201 }) : new Response('[]'),
    )
    escribirPendiente(1, { v: 1, id: 'e1', tipo, cuerpo, creadoEn: '2026-12-22T09:58:00-03:00', intento: null, rechazo: null } as Pendiente)
    await ronda(1, deps)
    const post = f.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === 'POST')
    expect(post?.[0]).toBe(ruta)
    expect(JSON.parse(String((post?.[1] as RequestInit).body))).toEqual(cuerpo)
    expect(leerPendientes(1)).toEqual([])
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['proyectos'] })
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['objetivos'] })
    expect(invalidar).not.toHaveBeenCalledWith({ queryKey: ['tareas'] })
  })

  it('el GET para conciliar va a su lista y tiene tiempo máximo', async () => {
    vi.useFakeTimers()
    const { deps, f } = preparar(colgada)
    let error: unknown = null
    const pedido = deps.listar(tipo).catch((e: unknown) => (error = e))
    await vi.advanceTimersByTimeAsync(TIEMPO_MAXIMO_POST_MS - 1)
    expect(error).toBeNull()
    await vi.advanceTimersByTimeAsync(1)
    await pedido
    expect(error).not.toBeNull()
    expect(f.mock.calls.map((c) => c[0])).toEqual([ruta])
  })

  it('el POST tiene tiempo máximo', async () => {
    vi.useFakeTimers()
    const { deps } = preparar(async (url, init) => (init?.method === 'POST' ? colgada(url, init) : new Response('[]')))
    let error: unknown = null
    const pedido = deps.crear({ v: 1, id: 'e1', tipo, cuerpo, creadoEn: '2026-12-22T09:58:00-03:00', intento: null, rechazo: null } as Pendiente).catch((e: unknown) => (error = e))
    await vi.advanceTimersByTimeAsync(TIEMPO_MAXIMO_POST_MS)
    await pedido
    expect(error).not.toBeNull()
  })
})

describe('crearDependencias: tareas e ideas invalidan lo de siempre', () => {
  it.each([
    ['tarea' as const, [['agenda'], ['tareas']]],
    ['idea' as const, [['ideas']]],
  ])('%s', (tipo, claves) => {
    const queryClient = new QueryClient()
    const invalidar = vi.spyOn(queryClient, 'invalidateQueries')
    crearDependencias(queryClient).alEnviado(tipo)
    expect(invalidar.mock.calls.map((c) => c[0])).toEqual(claves.map((queryKey) => ({ queryKey })))
  })
})
