import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/client'
import { crearQueryClient } from '@/app/queryClient'
import { sesionSinConfirmar } from '@/features/sesion/useSesion'
import { borrarCopias } from '@/lib/almacenamiento'
import { USUARIO_PRUEBA } from '@/test/sesion'
import { guardarCopia, leerCopia } from './almacen'
import { AGRUPAR_VOLCADO_MS, hidratar, instalarVolcado } from './volcado'

const TAREA = { id: 1, titulo: 'Comprar pan' }
const OTRA = { id: 2, nombreUsuario: 'otra', email: 'otra@agoals.local' }

let baja: (() => void) | null = null
beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  baja?.()
  baja = null
  vi.useRealTimers()
})

function preparar(sesion: unknown = USUARIO_PRUEBA) {
  const qc = crearQueryClient()
  qc.setQueryData(['sesion'], sesion)
  baja = instalarVolcado(qc)
  return qc
}

const escriturasDeCopia = (espia: ReturnType<typeof vi.spyOn>) => espia.mock.calls.filter((c: unknown[]) => String(c[0]).startsWith('agoals:copia:')).length

describe('volcado de la copia', () => {
  it('agrupa 1 s y escribe con el dataUpdatedAt de la consulta', async () => {
    const qc = preparar()
    const espia = vi.spyOn(Storage.prototype, 'setItem')
    await qc.fetchQuery({ queryKey: ['tareas', 'todas'], queryFn: () => Promise.resolve([TAREA]) })
    await qc.fetchQuery({ queryKey: ['tareas', 'todas'], queryFn: () => Promise.resolve([TAREA, { id: 3, titulo: 'Otra' }]), staleTime: 0 })
    expect(leerCopia(1, 'tareas')).toBeNull()
    vi.advanceTimersByTime(AGRUPAR_VOLCADO_MS)
    expect(escriturasDeCopia(espia)).toBe(1)
    expect(leerCopia(1, 'tareas')).toEqual({ en: qc.getQueryState(['tareas', 'todas'])?.dataUpdatedAt, datos: [TAREA, { id: 3, titulo: 'Otra' }] })
    espia.mockRestore()
  })

  it('pagehide y ocultarse vuelcan enseguida', async () => {
    const qc = preparar()
    await qc.fetchQuery({ queryKey: ['ideas'], queryFn: () => Promise.resolve([{ id: 1, titulo: 'Idea' }]) })
    window.dispatchEvent(new Event('pagehide'))
    expect(leerCopia(1, 'ideas')?.datos).toEqual([{ id: 1, titulo: 'Idea' }])
  })

  it('una clave que solo empieza igual (`[\'recordatorios\', { tareaId }]`) no es la lista', async () => {
    const qc = preparar()
    await qc.fetchQuery({ queryKey: ['recordatorios', { tareaId: 1 }], queryFn: () => Promise.resolve([{ id: 9, fechaHora: '2026-12-24T10:00:00-03:00' }]) })
    vi.advanceTimersByTime(AGRUPAR_VOLCADO_MS)
    expect(leerCopia(1, 'recordatorios')).toBeNull()
  })

  it('un fallo de red conserva la copia anterior', async () => {
    guardarCopia(1, 'tareas', [TAREA], 1000)
    const qc = preparar()
    await qc.fetchQuery({ queryKey: ['tareas', 'todas'], queryFn: () => Promise.reject(new ApiError(0, 'Sin red')) }).catch(() => undefined)
    vi.advanceTimersByTime(AGRUPAR_VOLCADO_MS)
    expect(leerCopia(1, 'tareas')).toEqual({ en: 1000, datos: [TAREA] })
  })

  it('poner la copia en la caché (hidratar) no la reescribe', () => {
    guardarCopia(1, 'tareas', [TAREA], 1000)
    const qc = preparar()
    const espia = vi.spyOn(Storage.prototype, 'setItem')
    hidratar(qc, 1)
    expect(qc.getQueryState(['tareas', 'todas'])).toMatchObject({ data: [TAREA], dataUpdatedAt: 1000 })
    vi.advanceTimersByTime(AGRUPAR_VOLCADO_MS)
    window.dispatchEvent(new Event('pagehide'))
    expect(escriturasDeCopia(espia)).toBe(0)
    espia.mockRestore()
  })

  it('una copia con `en` futuro se pone con updatedAt 0 (vieja) y no pisa lo fresco de la caché', () => {
    const futuro = Date.now() + 24 * 3600_000
    guardarCopia(1, 'tareas', [TAREA], futuro)
    guardarCopia(1, 'ideas', [{ id: 1, titulo: 'Copia' }], futuro)
    const qc = preparar()
    qc.setQueryData(['ideas'], [{ id: 1, titulo: 'Fresca' }])
    hidratar(qc, 1)
    expect(qc.getQueryState(['tareas', 'todas'])).toMatchObject({ data: [TAREA], dataUpdatedAt: 0 })
    expect(qc.getQueryData(['ideas'])).toEqual([{ id: 1, titulo: 'Fresca' }])
  })

  it('hidratar no pisa algo más nuevo de la caché', () => {
    guardarCopia(1, 'tareas', [TAREA], 1000)
    const qc = preparar()
    qc.setQueryData(['tareas', 'todas'], [], { updatedAt: 2000 })
    hidratar(qc, 1)
    expect(qc.getQueryData(['tareas', 'todas'])).toEqual([])
  })

  it('un cambio manual (la hoja de una idea) sí llega al disco, con la fecha que se le dio', () => {
    const qc = preparar()
    qc.setQueryData(['ideas'], [{ id: 1, titulo: 'Texto nuevo' }], { updatedAt: 1500 })
    vi.advanceTimersByTime(AGRUPAR_VOLCADO_MS)
    expect(leerCopia(1, 'ideas')).toEqual({ en: 1500, datos: [{ id: 1, titulo: 'Texto nuevo' }] })
  })

  it('con la sesión sin confirmar no escribe', () => {
    const qc = preparar(sesionSinConfirmar(USUARIO_PRUEBA))
    qc.setQueryData(['ideas'], [{ id: 1, titulo: 'x' }])
    vi.advanceTimersByTime(AGRUPAR_VOLCADO_MS)
    expect(leerCopia(1, 'ideas')).toBeNull()
  })

  it('si la cuenta cambia antes de volcar, se descarta (ni para la una ni para la otra)', () => {
    const qc = preparar()
    qc.setQueryData(['ideas'], [{ id: 1, titulo: 'De la cuenta 1' }])
    qc.setQueryData(['sesion'], OTRA)
    vi.advanceTimersByTime(AGRUPAR_VOLCADO_MS)
    expect(leerCopia(1, 'ideas')).toBeNull()
    expect(leerCopia(2, 'ideas')).toBeNull()
  })

  it('«Salir» (borrar todas) descarta el volcado pendiente y una respuesta tardía no escribe', async () => {
    const qc = preparar()
    qc.setQueryData(['ideas'], [{ id: 1, titulo: 'x' }])
    borrarCopias()
    vi.advanceTimersByTime(AGRUPAR_VOLCADO_MS)
    expect(leerCopia(1, 'ideas')).toBeNull()

    let responder: (v: unknown) => void = () => undefined
    const tarde = qc.fetchQuery({ queryKey: ['tareas', 'todas'], queryFn: () => new Promise((r) => (responder = r)) })
    qc.setQueryData(['sesion'], null) // la sesión ya se cerró
    responder([TAREA])
    await tarde
    vi.advanceTimersByTime(AGRUPAR_VOLCADO_MS)
    window.dispatchEvent(new Event('pagehide'))
    expect(leerCopia(1, 'tareas')).toBeNull()
  })

  it('borrar las de OTROS usuarios no descarta un volcado válido recién programado', () => {
    const qc = preparar()
    qc.setQueryData(['ideas'], [{ id: 1, titulo: 'x' }])
    borrarCopias({ excepto: 1 })
    vi.advanceTimersByTime(AGRUPAR_VOLCADO_MS)
    expect(leerCopia(1, 'ideas')?.datos).toEqual([{ id: 1, titulo: 'x' }])
  })
})
