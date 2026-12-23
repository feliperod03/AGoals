import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/client'
import type { Idea, IdeaRequest } from '@/types/idea'
import { crearAutoguardadoNuevo, nuevaEnMarcha, olvidarAutoguardados, type Dependencias, type Traspaso } from './autoguardado'
import type { Borrador, IntentoIdea } from './borrador'
import type { CamposIdea } from './campos'
import { idea } from './fabrica'

// S1b: idea NUEVA. Un solo dueño (la hoja o la cola), el intento anotado antes del POST, conciliar antes de repetir y el
// traspaso a la cola al quedar sin pantalla sin poder crearla.

function diferido<T>() {
  let resolver!: (v: T) => void
  let rechazar!: (e: unknown) => void
  const promesa = new Promise<T>((res, rej) => {
    resolver = res
    rechazar = rej
  })
  return { promesa, resolver, rechazar }
}

const pasar = (ms = 0) => vi.advanceTimersByTimeAsync(ms)
const VACIOS: CamposIdea = { titulo: '', descripcion: '', conclusion: '', proyectoId: null, objetivoId: null }

function montar({ borrador = null, sinCopia = false }: { borrador?: Borrador | null; sinCopia?: boolean } = {}) {
  const almacen = { borrador }
  const cola: Traspaso[] = []
  const soltarCandado = vi.fn()
  const api = {
    getIdea: vi.fn(async (): Promise<Idea> => idea()),
    actualizarIdea: vi.fn(async (id: number, r: IdeaRequest): Promise<Idea> => idea({ ...r, id, descripcion: r.descripcion ?? '' })),
    crearIdea: vi.fn(async (r: IdeaRequest): Promise<Idea> => idea({ ...r, id: 77, descripcion: r.descripcion ?? '' })),
  }
  const deps = {
    api,
    ideaInicial: null,
    leerBorrador: () => almacen.borrador,
    escribirBorrador: vi.fn((b: CamposIdea, l: CamposIdea, enviado: CamposIdea | null = null, intento: IntentoIdea | null = null) => {
      if (sinCopia) return false
      almacen.borrador = { v: 1, base: b, local: l, ...(enviado ? { enviado } : {}), ...(intento ? { intento } : {}), guardadoEn: '2026-12-23T10:00:00Z' }
      return true
    }),
    borrarBorrador: vi.fn(() => {
      almacen.borrador = null
    }),
    alGuardar: vi.fn(),
    alActualizar: vi.fn(),
    alBorrar: vi.fn(),
    alCreada: vi.fn(),
    sesionConfirmada: vi.fn(() => true),
    conciliar: vi.fn(async (): Promise<Idea | null> => null),
    atribuir: vi.fn(),
    traspasar: vi.fn((t: Traspaso) => {
      cola.push(t)
      return true
    }),
    candado: vi.fn(() => soltarCandado),
  } satisfies Dependencias
  const ctl = crearAutoguardadoNuevo(1, 'tok', deps)
  const desconectar = ctl.conectar()
  return { ctl, desconectar, api, deps, almacen, cola, soltarCandado }
}

const conIntento = (local: Partial<CamposIdea>, intento: IdeaRequest): Borrador => ({
  v: 1,
  base: VACIOS,
  local: { ...VACIOS, ...local },
  intento: { cuerpo: intento, en: '2026-12-23T09:59:00-03:00' },
  guardadoEn: '2026-12-23T09:59:00Z',
})
const CUERPO = (titulo: string, descripcion: string | null = null): IdeaRequest => ({ titulo, descripcion, proyectoId: null, objetivoId: null, conclusion: null })

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-23T10:00:00-03:00'))
  olvidarAutoguardados()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('Idea nueva: el POST', () => {
  it('el intento (cuerpo e instante) se anota en el borrador ANTES del POST', async () => {
    const t = montar()
    t.api.crearIdea.mockImplementationOnce(async (r) => {
      expect(t.almacen.borrador?.intento).toEqual({ cuerpo: CUERPO('Hola'), en: '2026-12-23T10:00:01-03:00' })
      return idea({ ...r, id: 77 })
    })
    t.ctl.editar({ titulo: 'Hola' })
    await pasar(1000)
    expect(t.api.crearIdea).toHaveBeenCalledTimes(1)
    expect(t.ctl.id).toBe(77)
    expect(t.deps.atribuir).toHaveBeenCalledWith(77) // ningún elemento de la cola la reclama
  })

  it('si no se puede anotar el intento, se manda igual; sin copia, un fallo es «No se guardó» (no «en el dispositivo»)', async () => {
    const t = montar({ sinCopia: true })
    t.api.crearIdea.mockRejectedValueOnce(new ApiError(0, 'sin red'))
    t.ctl.editar({ titulo: 'Hola' })
    await pasar(1000)
    expect(t.api.crearIdea).toHaveBeenCalledTimes(1)
    expect(t.ctl.leer().sinCopia).toBe(true)
    expect(t.ctl.leer().fase).toBe('error')
  })

  it.each([
    ['red', new ApiError(0, 'sin red')],
    ['5xx', new ApiError(503, 'caído')],
    ['tiempo vencido', new ApiError(0, 'El servidor no respondió a tiempo.')],
  ])('un fallo de %s con copia local es «en el dispositivo»', async (_n, error) => {
    const t = montar()
    t.api.crearIdea.mockRejectedValueOnce(error)
    t.ctl.editar({ titulo: 'Hola' })
    await pasar(1000)
    expect(t.ctl.leer().fase).toBe('enDispositivo')
    expect(t.almacen.borrador?.intento?.cuerpo).toEqual(CUERPO('Hola'))
  })

  it('con la sesión sin confirmar no sale ningún POST; al confirmarse y reconectar, sale uno', async () => {
    const t = montar()
    t.deps.sesionConfirmada.mockReturnValue(false)
    t.ctl.editar({ titulo: 'Hola' })
    await pasar(5000)
    expect(t.api.crearIdea).not.toHaveBeenCalled()
    expect(t.ctl.leer().fase).toBe('enDispositivo')
    expect(t.almacen.borrador?.local.titulo).toBe('Hola')
    t.deps.sesionConfirmada.mockReturnValue(true)
    t.ctl.alReconectar()
    await pasar()
    expect(t.api.crearIdea).toHaveBeenCalledTimes(1)
    expect(t.ctl.id).toBe(77)
  })

  it('un 4xx definitivo con la hoja abierta sigue siendo «No se guardó»', async () => {
    const t = montar()
    t.api.crearIdea.mockRejectedValueOnce(new ApiError(400, 'inválida'))
    t.ctl.editar({ titulo: 'Hola' })
    await pasar(1000)
    expect(t.ctl.leer().fase).toBe('error')
    expect(t.cola).toEqual([])
  })
})

describe('Idea nueva: reintento tras una respuesta perdida (conciliar)', () => {
  it('la idea ya estaba creada y se escribió más: 0 POST, adopta su id y lo de después sale por PUT', async () => {
    const t = montar({ borrador: conIntento({ titulo: 'Hola', descripcion: 'y más' }, CUERPO('Hola')) })
    t.deps.conciliar.mockResolvedValueOnce(idea({ id: 40, titulo: 'Hola', descripcion: '' }))
    t.ctl.editar({ descripcion: 'y más.' })
    await pasar(1000)
    expect(t.deps.conciliar).toHaveBeenCalledWith({ cuerpo: CUERPO('Hola'), en: '2026-12-23T09:59:00-03:00' })
    expect(t.api.crearIdea).not.toHaveBeenCalled()
    expect(t.ctl.id).toBe(40)
    expect(t.deps.atribuir).toHaveBeenCalledWith(40)
    expect(t.api.actualizarIdea).toHaveBeenCalledTimes(1)
    expect(t.api.actualizarIdea).toHaveBeenCalledWith(40, expect.objectContaining({ titulo: 'Hola', descripcion: 'y más.' }))
  })

  it('la idea no estaba: 1 POST', async () => {
    const t = montar({ borrador: conIntento({ titulo: 'Hola' }, CUERPO('Hola')) })
    t.ctl.editar({ titulo: 'Hola!' })
    await pasar(1000)
    expect(t.deps.conciliar).toHaveBeenCalledTimes(1)
    expect(t.api.crearIdea).toHaveBeenCalledTimes(1)
    expect(t.api.crearIdea).toHaveBeenCalledWith(CUERPO('Hola!'))
  })

  it('si el GET de conciliar falla, no se envía nada (queda «en el dispositivo»)', async () => {
    const t = montar({ borrador: conIntento({ titulo: 'Hola' }, CUERPO('Hola')) })
    t.deps.conciliar.mockRejectedValueOnce(new ApiError(0, 'sin red'))
    t.ctl.editar({ titulo: 'Hola!' })
    await pasar(1000)
    expect(t.api.crearIdea).not.toHaveBeenCalled()
    expect(t.ctl.leer().fase).toBe('enDispositivo')
    expect(t.almacen.borrador?.intento?.cuerpo).toEqual(CUERPO('Hola')) // el intento viejo no se pierde
  })
})

describe('Idea nueva: traspaso a la cola al quedar sin pantalla', () => {
  it('sin red al salir: primero la cola, DESPUÉS se borra el borrador; con su intento y sin rechazo', async () => {
    const t = montar()
    t.api.crearIdea.mockRejectedValue(new ApiError(0, 'sin red'))
    t.ctl.editar({ titulo: 'Hola', descripcion: 'texto' })
    t.desconectar()
    await pasar()
    expect(t.cola).toEqual([{ cuerpo: CUERPO('Hola', 'texto'), intento: { cuerpo: CUERPO('Hola', 'texto'), en: expect.any(String) }, rechazo: null }])
    expect(t.deps.traspasar.mock.invocationCallOrder[0]).toBeLessThan(t.deps.borrarBorrador.mock.invocationCallOrder.at(-1)!)
    expect(t.almacen.borrador).toBeNull()
    expect(nuevaEnMarcha(1, 'tok')).toBe(false)
    expect(t.soltarCandado).toHaveBeenCalledTimes(1)
  })

  it('con título vacío se usa el título derivado', async () => {
    const t = montar()
    t.api.crearIdea.mockRejectedValue(new ApiError(503, 'caído'))
    t.ctl.editar({ descripcion: 'Primera línea\nsegunda' })
    t.desconectar()
    await pasar()
    expect(t.cola[0]!.cuerpo).toEqual(CUERPO('Primera línea', 'Primera línea\nsegunda'))
  })

  it('si la cola no se pudo escribir, el borrador queda', async () => {
    const t = montar()
    t.api.crearIdea.mockRejectedValue(new ApiError(0, 'sin red'))
    t.deps.traspasar.mockReturnValue(false)
    t.ctl.editar({ titulo: 'Hola' })
    t.desconectar()
    await pasar()
    expect(t.deps.traspasar).toHaveBeenCalledTimes(1)
    expect(t.almacen.borrador?.local.titulo).toBe('Hola')
  })

  it('con la sesión sin confirmar al salir: pasa a la cola sin intentar el POST', async () => {
    const t = montar()
    t.deps.sesionConfirmada.mockReturnValue(false)
    t.ctl.editar({ titulo: 'Hola' })
    t.desconectar()
    await pasar()
    expect(t.api.crearIdea).not.toHaveBeenCalled()
    expect(t.cola).toEqual([{ cuerpo: CUERPO('Hola'), intento: null, rechazo: null }])
    expect(t.almacen.borrador).toBeNull()
  })

  it('un 4xx definitivo sin pantalla pasa a la cola como rechazo', async () => {
    const t = montar()
    t.api.crearIdea.mockRejectedValue(new ApiError(400, 'inválida'))
    t.ctl.editar({ titulo: 'Hola' })
    t.desconectar()
    await pasar()
    expect(t.cola[0]!.rechazo).toEqual({ status: 400, mensaje: 'inválida' })
  })

  it('401 sin pantalla: pasa a la cola SIN rechazo (se envía al volver a entrar)', async () => {
    const t = montar()
    t.api.crearIdea.mockRejectedValue(new ApiError(401, 'no'))
    t.ctl.editar({ titulo: 'Hola' })
    t.desconectar()
    await pasar()
    expect(t.cola).toEqual([expect.objectContaining({ cuerpo: CUERPO('Hola'), rechazo: null })])
  })

  it('401 con la hoja abierta: «sesión cerrada»; al irse la hoja (a /login), pasa a la cola sin rechazo', async () => {
    const t = montar()
    t.api.crearIdea.mockRejectedValueOnce(new ApiError(401, 'no'))
    t.ctl.editar({ titulo: 'Hola' })
    await pasar(1000)
    expect(t.ctl.leer().fase).toBe('sesionPerdida')
    expect(t.cola).toEqual([])
    t.desconectar()
    await pasar()
    expect(t.cola).toEqual([expect.objectContaining({ cuerpo: CUERPO('Hola'), rechazo: null })])
    expect(t.api.crearIdea).toHaveBeenCalledTimes(1)
  })

  it('401 en la conciliación, sin pantalla: a la cola sin rechazo y con el intento viejo', async () => {
    const t = montar({ borrador: conIntento({ titulo: 'Hola' }, CUERPO('Hola')) })
    t.deps.conciliar.mockRejectedValue(new ApiError(401, 'no'))
    t.desconectar()
    await pasar()
    expect(t.cola).toEqual([{ cuerpo: CUERPO('Hola'), intento: { cuerpo: CUERPO('Hola'), en: '2026-12-23T09:59:00-03:00' }, rechazo: null }])
  })

  it('POST en vuelo al salir que después falla: traspaso al terminar (el candado se sostiene hasta entonces)', async () => {
    const t = montar()
    const post = diferido<Idea>()
    t.api.crearIdea.mockImplementationOnce(() => post.promesa)
    t.ctl.editar({ titulo: 'Hola' })
    await pasar(1000)
    t.desconectar()
    await pasar()
    expect(nuevaEnMarcha(1, 'tok')).toBe(true)
    expect(t.soltarCandado).not.toHaveBeenCalled()
    post.rechazar(new ApiError(0, 'sin red'))
    await pasar()
    expect(t.cola).toHaveLength(1)
    expect(t.soltarCandado).toHaveBeenCalledTimes(1)
    expect(t.soltarCandado.mock.invocationCallOrder[0]).toBeGreaterThan(t.deps.traspasar.mock.invocationCallOrder[0]!)
  })

  it('POST en vuelo al salir que sale bien: nada a la cola', async () => {
    const t = montar()
    const post = diferido<Idea>()
    t.api.crearIdea.mockImplementationOnce(() => post.promesa)
    t.ctl.editar({ titulo: 'Hola' })
    t.desconectar()
    await pasar()
    post.resolver(idea({ id: 90, titulo: 'Hola' }))
    await pasar()
    expect(t.cola).toEqual([])
    expect(t.almacen.borrador).toBeNull()
  })

  it('una hoja vacía no deja nada', async () => {
    const t = montar()
    t.desconectar()
    await pasar(3000)
    expect(t.deps.traspasar).not.toHaveBeenCalled()
    expect(t.almacen.borrador).toBeNull()
  })
})

describe('Idea nueva: candado entre pestañas', () => {
  it('se toma una vez al conectar (también con StrictMode) y se suelta al liberarse el controlador', async () => {
    const t = montar()
    // StrictMode: desconecta y vuelve a conectar en el mismo instante.
    t.desconectar()
    const otra = t.ctl.conectar()
    await pasar()
    expect(t.deps.candado).toHaveBeenCalledTimes(1)
    expect(t.soltarCandado).not.toHaveBeenCalled()
    otra()
    await pasar()
    expect(t.soltarCandado).toHaveBeenCalledTimes(1)
  })
})
