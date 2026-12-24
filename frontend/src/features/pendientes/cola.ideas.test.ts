import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/client'
import { simularLocks } from '@/test/locks'
import type { IdeaRequest } from '@/types/idea'
import { atribuir, escribirPendiente, leerAtribuidos, leerPendiente, leerPendientes, reiniciarAlmacen } from './almacen'
import { encolar, reiniciarCola, retirar, ronda, type Dependencias } from './cola'
import type { PendienteIdea } from './tipos'

// S1b: ideas en la cola. Lo nuevo frente a las tareas: el cuerpo puede haber cambiado después del último intento (se
// siguió escribiendo en la hoja tras un POST sin respuesta). Entonces, si ese POST llegó, lo de después sale por PUT,
// salvo que la idea ya haya cambiado en otro dispositivo: ahí NO se pisa y sale como idea nueva.

const U = 1
const AHORA = new Date('2026-12-23T10:00:00-03:00')
const INTENTO_EN = '2026-12-23T09:58:00-03:00'
const ANTES: IdeaRequest = { titulo: 'Huerta', descripcion: 'tomates', proyectoId: null, objetivoId: null, conclusion: null }
const DESPUES: IdeaRequest = { ...ANTES, descripcion: 'tomates\ny albahaca' }

function ideaDelServidor(id: number, cuerpo: IdeaRequest, fechaCreacion = '2026-12-23T09:58:05-03:00') {
  return { id, ...cuerpo, descripcion: cuerpo.descripcion ?? '', estado: 'PLANTEADA', fechaCreacion, fechaCierre: null }
}

function elemento(parcial: Partial<PendienteIdea> = {}): PendienteIdea {
  return { v: 1, id: 'tok', tipo: 'idea', cuerpo: DESPUES, creadoEn: '2026-12-23T09:59:00-03:00', intento: { cuerpo: ANTES, en: INTENTO_EN }, rechazo: null, ...parcial }
}

function dependencias(servidor: unknown[], parcial: Partial<Dependencias> = {}) {
  let siguiente = 500
  return {
    crear: vi.fn(async (e: { cuerpo: object }) => ideaDelServidor(siguiente++, e.cuerpo as IdeaRequest, AHORA.toISOString())),
    actualizar: vi.fn(async (e: PendienteIdea, id: number) => ideaDelServidor(id, e.cuerpo)),
    listar: vi.fn(async () => servidor),
    alEnviado: vi.fn(),
    usuarioConfirmado: vi.fn(() => U as number | null),
    ...parcial,
  }
}

function reabrirApp() {
  reiniciarCola()
  reiniciarAlmacen()
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AHORA)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('encolar con id (el token de la hoja)', () => {
  it('lo escribe con ese id, con su intento y sin rechazo', () => {
    const e = encolar(U, { tipo: 'idea', cuerpo: DESPUES }, { id: 'tok', intento: { cuerpo: ANTES, en: INTENTO_EN } })
    expect(e?.id).toBe('tok')
    expect(leerPendiente(U, 'tok')).toMatchObject({ cuerpo: DESPUES, intento: { cuerpo: ANTES }, rechazo: null })
  })

  it('con el mismo contenido ya en la cola es la misma idea: devuelve la que estaba sin pisarla', () => {
    escribirPendiente(U, elemento({ cuerpo: ANTES, intento: { cuerpo: ANTES, en: INTENTO_EN } }))
    const e = encolar(U, { tipo: 'idea', cuerpo: { ...ANTES, descripcion: 'tomates  ' } }, { id: 'tok', intento: null })
    expect(e?.id).toBe('tok')
    expect(leerPendientes(U)).toHaveLength(1)
    expect(leerPendiente(U, 'tok')?.intento).not.toBeNull() // no se pisó
  })

  it('con OTRO contenido usa un id nuevo: quedan las dos, ninguna pisada', () => {
    escribirPendiente(U, elemento({ cuerpo: ANTES }))
    const e = encolar(U, { tipo: 'idea', cuerpo: { ...ANTES, titulo: 'Otra' } }, { id: 'tok' })
    expect(e?.id).not.toBe('tok')
    expect(leerPendiente(U, 'tok')?.cuerpo).toEqual(ANTES)
    // S3a: con proyectos y objetivos en `Pendiente`, `cuerpo.titulo` exige saber que es una idea.
    const ideas = leerPendientes(U).filter((p): p is PendienteIdea => p.tipo === 'idea')
    expect(ideas.map((p) => p.cuerpo.titulo).sort()).toEqual(['Huerta', 'Otra'])
  })

  it('si ese id ya tiene una idea atribuida (ya se envió), usa un id nuevo', () => {
    atribuir(U, { tipo: 'idea', idServidor: 9, idElemento: 'tok', en: '2026-12-23T09:59:00-03:00' }, AHORA)
    const e = encolar(U, { tipo: 'idea', cuerpo: ANTES }, { id: 'tok' })
    expect(e?.id).not.toBe('tok')
  })

  it('si la clave está ocupada por algo ilegible, no lo pisa', () => {
    localStorage.setItem('agoals:pendiente:1:tok', '{roto')
    const e = encolar(U, { tipo: 'idea', cuerpo: ANTES }, { id: 'tok' })
    expect(e?.id).not.toBe('tok')
    expect(localStorage.getItem('agoals:pendiente:1:tok')).toBe('{roto')
  })
})

describe('cola: idea con texto escrito después del intento', () => {
  it('atribuida a sí misma (la app murió entre atribuir y borrar): PUT con los cinco campos y NO se pierde lo de después', async () => {
    escribirPendiente(U, elemento())
    atribuir(U, { tipo: 'idea', idServidor: 7, idElemento: 'tok', en: INTENTO_EN }, AHORA)
    reabrirApp()
    const deps = dependencias([ideaDelServidor(7, ANTES)])
    await ronda(U, deps)
    expect(deps.actualizar).toHaveBeenCalledTimes(1)
    expect(deps.actualizar).toHaveBeenCalledWith(expect.objectContaining({ cuerpo: DESPUES }), 7)
    expect(vi.mocked(deps.actualizar).mock.calls[0]![0].cuerpo).toEqual({ titulo: 'Huerta', descripcion: 'tomates\ny albahaca', proyectoId: null, objetivoId: null, conclusion: null })
    expect(deps.crear).not.toHaveBeenCalled()
    expect(leerPendientes(U)).toEqual([])
    expect(deps.alEnviado).toHaveBeenCalledWith('idea')
  })

  it('respuesta perdida con la idea creada y texto agregado: concilia por el intento y hace 1 PUT y 0 POST', async () => {
    escribirPendiente(U, elemento())
    const deps = dependencias([ideaDelServidor(7, ANTES)])
    await ronda(U, deps)
    expect(deps.crear).not.toHaveBeenCalled()
    expect(deps.actualizar).toHaveBeenCalledTimes(1)
    expect(leerAtribuidos(U, AHORA)).toEqual([expect.objectContaining({ idServidor: 7, idElemento: 'tok' })])
    expect(leerPendientes(U)).toEqual([])
  })

  it('respuesta perdida con la idea creada y SIN texto agregado: 0 POST y 0 PUT', async () => {
    escribirPendiente(U, elemento({ cuerpo: ANTES }))
    const deps = dependencias([ideaDelServidor(7, ANTES)])
    await ronda(U, deps)
    expect(deps.crear).not.toHaveBeenCalled()
    expect(deps.actualizar).not.toHaveBeenCalled()
    expect(leerPendientes(U)).toEqual([])
  })

  it('la atribuida cambió en otro dispositivo: NO se pisa; sale como idea nueva', async () => {
    escribirPendiente(U, elemento())
    atribuir(U, { tipo: 'idea', idServidor: 7, idElemento: 'tok', en: INTENTO_EN }, AHORA)
    const deps = dependencias([ideaDelServidor(7, { ...ANTES, titulo: 'Huerta del balcón' })])
    await ronda(U, deps)
    expect(deps.actualizar).not.toHaveBeenCalled()
    expect(deps.crear).toHaveBeenCalledTimes(1)
    expect(deps.crear).toHaveBeenCalledWith(expect.objectContaining({ cuerpo: DESPUES }))
    expect(leerPendientes(U)).toEqual([])
  })

  it('cambiada en otro dispositivo y con la respuesta del POST nuevo perdida: la siguiente ronda NO la da por enviada', async () => {
    escribirPendiente(U, elemento())
    atribuir(U, { tipo: 'idea', idServidor: 7, idElemento: 'tok', en: INTENTO_EN }, AHORA)
    const cambiada = ideaDelServidor(7, { ...ANTES, titulo: 'Huerta del balcón' })
    const primera = dependencias([cambiada], { crear: vi.fn(async () => Promise.reject(new ApiError(0, 'sin red'))) })
    await ronda(U, primera)
    expect(leerPendiente(U, 'tok')).not.toBeNull()
    reabrirApp()
    // El POST no había llegado: la siguiente ronda vuelve a crearla (no la borra por «propia»).
    const segunda = dependencias([cambiada])
    await ronda(U, segunda)
    expect(segunda.crear).toHaveBeenCalledTimes(1)
    expect(segunda.actualizar).not.toHaveBeenCalled()
    expect(leerPendientes(U)).toEqual([])
  })

  it('… y si el POST nuevo SÍ había llegado, la siguiente ronda la concilia: 0 POST más', async () => {
    escribirPendiente(U, elemento())
    atribuir(U, { tipo: 'idea', idServidor: 7, idElemento: 'tok', en: INTENTO_EN }, AHORA)
    const cambiada = ideaDelServidor(7, { ...ANTES, titulo: 'Huerta del balcón' })
    await ronda(U, dependencias([cambiada], { crear: vi.fn(async () => Promise.reject(new ApiError(0, 'sin red'))) }))
    reabrirApp()
    const segunda = dependencias([cambiada, ideaDelServidor(8, DESPUES, AHORA.toISOString())])
    await ronda(U, segunda)
    expect(segunda.crear).not.toHaveBeenCalled()
    expect(segunda.actualizar).not.toHaveBeenCalled()
    expect(leerPendientes(U)).toEqual([])
  })

  it('la atribuida ya no está en la lista (se borró en otro lado): sale como idea nueva', async () => {
    escribirPendiente(U, elemento())
    atribuir(U, { tipo: 'idea', idServidor: 7, idElemento: 'tok', en: INTENTO_EN }, AHORA)
    const deps = dependencias([])
    await ronda(U, deps)
    expect(deps.actualizar).not.toHaveBeenCalled()
    expect(deps.crear).toHaveBeenCalledTimes(1)
  })

  it('PUT con la respuesta perdida: la siguiente ronda ve lo último en el servidor y la borra sin otro envío', async () => {
    escribirPendiente(U, elemento())
    atribuir(U, { tipo: 'idea', idServidor: 7, idElemento: 'tok', en: INTENTO_EN }, AHORA)
    await ronda(U, dependencias([ideaDelServidor(7, ANTES)], { actualizar: vi.fn(async () => Promise.reject(new ApiError(0, 'sin red'))) }))
    expect(leerPendiente(U, 'tok')).not.toBeNull()
    reabrirApp()
    const deps = dependencias([ideaDelServidor(7, DESPUES)])
    await ronda(U, deps)
    expect(deps.actualizar).not.toHaveBeenCalled()
    expect(deps.crear).not.toHaveBeenCalled()
    expect(leerPendientes(U)).toEqual([])
  })

  it.each([0, 503])('PUT fallido (%i): el elemento queda con su texto', async (status) => {
    escribirPendiente(U, elemento())
    atribuir(U, { tipo: 'idea', idServidor: 7, idElemento: 'tok', en: INTENTO_EN }, AHORA)
    const deps = dependencias([ideaDelServidor(7, ANTES)], { actualizar: vi.fn(async () => Promise.reject(new ApiError(status, 'falló'))) })
    await ronda(U, deps)
    expect(deps.crear).not.toHaveBeenCalled()
    expect(leerPendiente(U, 'tok')).toMatchObject({ cuerpo: DESPUES, rechazo: null })
  })

  it('PUT 401: queda SIN rechazo (se envía al volver a entrar)', async () => {
    escribirPendiente(U, elemento())
    atribuir(U, { tipo: 'idea', idServidor: 7, idElemento: 'tok', en: INTENTO_EN }, AHORA)
    await ronda(U, dependencias([ideaDelServidor(7, ANTES)], { actualizar: vi.fn(async () => Promise.reject(new ApiError(401, 'no'))) }))
    expect(leerPendiente(U, 'tok')).toMatchObject({ cuerpo: DESPUES, rechazo: null })
  })

  it('PUT 404 (se borró entre el GET y el PUT): sale como idea nueva', async () => {
    escribirPendiente(U, elemento())
    atribuir(U, { tipo: 'idea', idServidor: 7, idElemento: 'tok', en: INTENTO_EN }, AHORA)
    const deps = dependencias([ideaDelServidor(7, ANTES)], { actualizar: vi.fn(async () => Promise.reject(new ApiError(404, 'no existe'))) })
    await ronda(U, deps)
    expect(deps.crear).toHaveBeenCalledTimes(1)
    expect(leerPendientes(U)).toEqual([])
  })

  it('PUT 400: queda como rechazo, con su texto', async () => {
    escribirPendiente(U, elemento())
    atribuir(U, { tipo: 'idea', idServidor: 7, idElemento: 'tok', en: INTENTO_EN }, AHORA)
    await ronda(U, dependencias([ideaDelServidor(7, ANTES)], { actualizar: vi.fn(async () => Promise.reject(new ApiError(400, 'inválida'))) }))
    expect(leerPendiente(U, 'tok')).toMatchObject({ cuerpo: DESPUES, rechazo: { status: 400, mensaje: 'inválida' } })
  })
})

describe('retirar («Seguir escribiendo»)', () => {
  it('primero pasa la copia al dueño y DESPUÉS la quita de la cola', async () => {
    escribirPendiente(U, elemento())
    const pasar = vi.fn(() => {
      expect(leerPendiente(U, 'tok')).not.toBeNull() // al pasar, todavía está en la cola
      return true
    })
    expect(await retirar(U, 'tok', pasar)).toBe('retirado')
    expect(pasar).toHaveBeenCalledWith(expect.objectContaining({ id: 'tok', intento: { cuerpo: ANTES, en: INTENTO_EN } }))
    expect(leerPendiente(U, 'tok')).toBeNull()
  })

  it('si no se pudo pasar la copia, sigue en la cola', async () => {
    escribirPendiente(U, elemento())
    expect(await retirar(U, 'tok', () => false)).toBe('sin-copia')
    expect(leerPendiente(U, 'tok')).not.toBeNull()
  })

  it('si no se pudo quitar de la cola, lo dice (quien llama deshace su copia)', async () => {
    escribirPendiente(U, elemento())
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('bloqueado')
    })
    expect(await retirar(U, 'tok', () => true)).toBe('no-se-quito')
  })

  it('no está disponible mientras se envía', async () => {
    escribirPendiente(U, elemento({ intento: null }))
    let soltar: () => void = () => {}
    const deps = dependencias([], { crear: vi.fn(() => new Promise<unknown>((r) => (soltar = () => r(ideaDelServidor(9, DESPUES))))) })
    const enCurso = ronda(U, deps)
    await vi.waitFor(() => expect(deps.crear).toHaveBeenCalledTimes(1))
    const pasar = vi.fn(() => true)
    expect(await retirar(U, 'tok', pasar)).toBe('enviando')
    expect(pasar).not.toHaveBeenCalled()
    soltar()
    await enCurso
  })

  it('con Web Locks y la cola tomada por otra pestaña: no está disponible', async () => {
    const locks = simularLocks()
    escribirPendiente(U, elemento())
    const soltar = locks.sostenerDesdeOtraPestana('agoals:pendientes:1')
    const pasar = vi.fn(() => true)
    expect(await retirar(U, 'tok', pasar)).toBe('enviando')
    expect(pasar).not.toHaveBeenCalled()
    expect(leerPendiente(U, 'tok')).not.toBeNull()
    soltar()
  })

  it('si ya no estaba: no-esta', async () => {
    expect(await retirar(U, 'nada', () => true)).toBe('no-esta')
  })
})
