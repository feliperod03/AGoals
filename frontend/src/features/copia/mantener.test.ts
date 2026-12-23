import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { crearQueryClient } from '@/app/queryClient'
import { suscribirConexion } from '@/features/sesion/conexion'
import { USUARIO_PRUEBA } from '@/test/sesion'
import { crearMantenimiento, ESPERA_TRAS_INVALIDAR_MS, TIEMPO_MAXIMO_LISTA_MS, VIGENCIA_COPIA_MS } from './mantener'

const RUTAS = ['/api/tareas', '/api/eventos', '/api/recordatorios', '/api/proyectos', '/api/objetivos', '/api/ideas']

function respuesta(cuerpo: unknown) {
  return Promise.resolve(new Response(JSON.stringify(cuerpo), { status: 200 }))
}

let fetchFalso: ReturnType<typeof vi.fn>
let detener: (() => void) | null = null

beforeEach(() => {
  vi.useFakeTimers()
  fetchFalso = vi.fn(() => respuesta([]))
  vi.stubGlobal('fetch', fetchFalso)
})
afterEach(() => {
  detener?.()
  detener = null
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function preparar() {
  const qc = crearQueryClient()
  qc.setQueryData(['sesion'], USUARIO_PRUEBA)
  const m = crearMantenimiento(qc, USUARIO_PRUEBA.id)
  detener = m.detener
  return { qc, m }
}

const rutasPedidas = () => fetchFalso.mock.calls.map(([url]) => String(url))

describe('MantenerCopia (crearMantenimiento)', () => {
  it('trae de a una las seis listas que faltan, sin parámetros', async () => {
    const { m } = preparar()
    let enVuelo = 0
    let maximo = 0
    fetchFalso.mockImplementation(async () => {
      enVuelo++
      maximo = Math.max(maximo, enVuelo)
      await Promise.resolve()
      enVuelo--
      return new Response('[]', { status: 200 })
    })
    m.disparar()
    await vi.runAllTimersAsync()
    expect(rutasPedidas()).toEqual(RUTAS)
    expect(maximo).toBe(1)
  })

  it('no vuelve a traer lo de menos de 5 min; sí lo invalidado o más viejo', async () => {
    const { qc, m } = preparar()
    qc.setQueryData(['tareas', 'todas'], [], { updatedAt: Date.now() })
    qc.setQueryData(['eventos', 'todos'], [], { updatedAt: Date.now() - VIGENCIA_COPIA_MS })
    qc.setQueryData(['ideas'], [], { updatedAt: Date.now() })
    void qc.invalidateQueries({ queryKey: ['ideas'], refetchType: 'none' })
    for (const k of [['recordatorios'], ['proyectos'], ['objetivos']]) qc.setQueryData(k, [], { updatedAt: Date.now() })
    m.disparar()
    await vi.runAllTimersAsync()
    expect(rutasPedidas()).toEqual(['/api/eventos', '/api/ideas'])
  })

  it('sin conexión no pide nada', async () => {
    const { m } = preparar()
    const baja = suscribirConexion(() => undefined)
    window.dispatchEvent(new Event('offline'))
    m.disparar()
    await vi.runAllTimersAsync()
    expect(fetchFalso).not.toHaveBeenCalled()
    baja()
  })

  it('3 s después de invalidarse una de las seis, otra ronda', async () => {
    const { qc } = preparar()
    for (const k of [['tareas', 'todas'], ['eventos', 'todos'], ['recordatorios'], ['proyectos'], ['objetivos'], ['ideas']]) qc.setQueryData(k, [], { updatedAt: Date.now() })
    void qc.invalidateQueries({ queryKey: ['tareas'], refetchType: 'none' })
    await vi.advanceTimersByTimeAsync(ESPERA_TRAS_INVALIDAR_MS - 10)
    expect(fetchFalso).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(20)
    await vi.runAllTimersAsync()
    expect(rutasPedidas()).toEqual(['/api/tareas'])
  })

  it('una lista colgada no traba la ronda: a los 45 s sigue con la siguiente, y otro disparo puede empezar otra', async () => {
    const { m } = preparar()
    fetchFalso.mockImplementation((url: string) => (String(url) === '/api/tareas' ? new Promise(() => undefined) : respuesta([])))
    m.disparar()
    await vi.advanceTimersByTimeAsync(10)
    expect(rutasPedidas()).toEqual(['/api/tareas'])
    m.disparar() // durante la ronda: queda pendiente
    await vi.advanceTimersByTimeAsync(TIEMPO_MAXIMO_LISTA_MS)
    expect(rutasPedidas().slice(0, 6)).toEqual(RUTAS)
    // La segunda ronda: tareas sigue sin datos y se vuelve a intentar (se suma al GET colgado, que sigue en vuelo).
    await vi.advanceTimersByTimeAsync(TIEMPO_MAXIMO_LISTA_MS)
    m.disparar()
    await vi.advanceTimersByTimeAsync(TIEMPO_MAXIMO_LISTA_MS + 10)
    expect(rutasPedidas().filter((r) => r === '/api/ideas').length).toBe(1)
  })
})
