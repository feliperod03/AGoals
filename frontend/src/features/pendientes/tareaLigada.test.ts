import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { TareaRequest } from '@/types/tarea'
import { escribirPendiente, leerAtribuidos, leerPendiente, leerPendientes, reiniciarAlmacen } from './almacen'
import { reiniciarCola, ronda, type Dependencias } from './cola'
import type { Pendiente } from './tipos'

// S3b: tareas con proyecto y objetivo en la cola, y las que guardó en el teléfono la versión anterior (sin esos campos).

const U = 1
const AHORA = new Date('2026-12-24T10:00:00-03:00')
const INTENTO_EN = '2026-12-24T09:58:00-03:00'
const SUELTA: TareaRequest = { titulo: 'Pintar', descripcion: null, prioridad: null, fecha: null, horaInicio: null, horaFin: null }
const LIGADA: TareaRequest = { ...SUELTA, proyectoId: 8, objetivoId: 6 }

/** Tal como lo escribe la versión de hoy (S3a, e222745) tras un POST sin respuesta. No reescribir con objetos. */
const LITERAL_S3A =
  '{"v":1,"id":"vieja","tipo":"tarea","cuerpo":{"titulo":"Pagar la luz","descripcion":null,"prioridad":"ALTA","fecha":"2026-12-24","horaInicio":"09:00","horaFin":null},"creadoEn":"2026-12-24T09:57:00-03:00","intento":{"cuerpo":{"titulo":"Pagar la luz","descripcion":null,"prioridad":"ALTA","fecha":"2026-12-24","horaInicio":"09:00","horaFin":null},"en":"2026-12-24T09:58:00-03:00"},"rechazo":null}'

function delServidor(id: number, cuerpo: TareaRequest) {
  return { id, estado: 'PENDIENTE', padreId: null, proyectoId: null, objetivoId: null, ...cuerpo, fechaCreacion: '2026-12-24T09:58:05-03:00' }
}

function elemento(cuerpo: TareaRequest): Pendiente {
  return { v: 1, id: 't', tipo: 'tarea', cuerpo, creadoEn: '2026-12-24T09:57:00-03:00', intento: { cuerpo, en: INTENTO_EN }, rechazo: null }
}

function dependencias(enServidor: unknown[]) {
  return {
    crear: vi.fn<Dependencias['crear']>(async () => ({ id: 500 })),
    actualizar: vi.fn(async () => ({}) as unknown),
    listar: vi.fn(async () => enServidor),
    alEnviado: vi.fn(),
    usuarioConfirmado: vi.fn(() => U as number | null),
  } satisfies Dependencias
}

const guardarTexto = (id: string, texto: string) => localStorage.setItem(`agoals:pendiente:${U}:${id}`, texto)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AHORA)
})

describe('cola: tarea ligada', () => {
  it('respuesta perdida: concilia y NO repite el POST', async () => {
    escribirPendiente(U, elemento(LIGADA))
    reiniciarCola()
    reiniciarAlmacen()
    const deps = dependencias([delServidor(7, LIGADA)])
    await ronda(U, deps)
    expect(deps.crear).not.toHaveBeenCalled()
    expect(leerPendientes(U)).toEqual([])
    expect(leerAtribuidos(U, AHORA)).toEqual([expect.objectContaining({ tipo: 'tarea', idServidor: 7, idElemento: 't' })])
  })

  it.each([
    ['otro proyecto', { ...LIGADA, proyectoId: 9 }],
    ['sin proyecto', { ...LIGADA, proyectoId: null }],
    ['otro objetivo', { ...LIGADA, objetivoId: 9 }],
    ['sin objetivo', { ...LIGADA, objetivoId: null }],
  ])('una igual pero con %s no es la suya: se envía, con sus ids', async (_caso, otra) => {
    escribirPendiente(U, elemento(LIGADA))
    const deps = dependencias([delServidor(7, otra)])
    await ronda(U, deps)
    expect(deps.crear).toHaveBeenCalledTimes(1)
    expect(deps.crear.mock.calls[0]![0].cuerpo).toEqual(LIGADA)
    expect(leerPendientes(U)).toEqual([])
  })
})

describe('tarea guardada por la versión anterior, sin los campos nuevos', () => {
  it('se lee tal cual', () => {
    guardarTexto('vieja', LITERAL_S3A)
    expect(leerPendiente(U, 'vieja')).toEqual(JSON.parse(LITERAL_S3A))
  })

  it('se concilia con la del servidor, que trae los dos ids en null', async () => {
    guardarTexto('vieja', LITERAL_S3A)
    const { cuerpo } = JSON.parse(LITERAL_S3A) as { cuerpo: TareaRequest }
    const deps = dependencias([delServidor(7, { ...cuerpo, horaInicio: '09:00:00' })])
    await ronda(U, deps)
    expect(deps.crear).not.toHaveBeenCalled()
    expect(leerPendientes(U)).toEqual([])
  })

  it('si no llegó, se envía con el cuerpo de siempre', async () => {
    guardarTexto('vieja', LITERAL_S3A)
    const deps = dependencias([])
    await ronda(U, deps)
    expect(deps.crear).toHaveBeenCalledTimes(1)
    expect(deps.crear.mock.calls[0]![0].cuerpo).toStrictEqual((JSON.parse(LITERAL_S3A) as { cuerpo: TareaRequest }).cuerpo)
    expect(leerPendientes(U)).toEqual([])
  })
})

describe('almacén: ids del vínculo', () => {
  it.each([
    ['ausentes', {}],
    ['null', { proyectoId: null, objetivoId: null }],
    ['enteros', { proyectoId: 8, objetivoId: 6 }],
  ])('acepta %s', (_caso, extra) => {
    guardarTexto('t', JSON.stringify(elemento({ ...SUELTA, ...extra })))
    expect(leerPendiente(U, 't')).not.toBeNull()
  })

  it.each([
    ['proyectoId de texto', { proyectoId: '8' }],
    ['objetivoId decimal', { objetivoId: 1.5 }],
  ])('ignora %s, sin borrarlo', (_caso, extra) => {
    guardarTexto('t', JSON.stringify({ ...elemento(SUELTA), cuerpo: { ...SUELTA, ...extra } }))
    expect(leerPendiente(U, 't')).toBeNull()
    expect(localStorage.getItem(`agoals:pendiente:${U}:t`)).not.toBeNull()
  })
})
