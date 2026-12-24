import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/client'
import type { ObjetivoRequest } from '@/types/objetivo'
import type { ProyectoRequest } from '@/types/proyecto'
import { atribuir, escribirPendiente, leerAtribuidos, leerPendiente, leerPendientes, reiniciarAlmacen } from './almacen'
import { reiniciarCola, ronda, type Dependencias } from './cola'
import type { Pendiente, TipoPendiente } from './tipos'

// S3a: proyectos y objetivos en la cola. Mismo camino que las tareas: intento antes del POST, conciliar antes de repetir.

const U = 1
const AHORA = new Date('2026-12-23T10:00:00-03:00')
const INTENTO_EN = '2026-12-23T09:58:00-03:00'
const PROYECTO: ProyectoRequest = { nombre: 'Casa', descripcion: null, estado: 'PENDIENTE', prioridad: null, padreId: 4, objetivoId: 6 }
const OBJETIVO: ObjetivoRequest = { nombre: 'Casa', descripcion: null, estado: 'PENDIENTE', prioridad: null, padreId: null }

/** Como lo devuelve el backend: descripcion "" en vez de null. */
function delServidor(id: number, cuerpo: ProyectoRequest | ObjetivoRequest, fechaCreacion = '2026-12-23T09:58:05-03:00') {
  return { id, ...cuerpo, descripcion: cuerpo.descripcion ?? '', fechaCreacion }
}

function elemento(id: string, tipo: 'proyecto' | 'objetivo', parcial: Partial<Pendiente> = {}): Pendiente {
  const cuerpo = tipo === 'proyecto' ? PROYECTO : OBJETIVO
  return { v: 1, id, tipo, cuerpo, creadoEn: '2026-12-23T09:57:00-03:00', intento: { cuerpo, en: INTENTO_EN }, rechazo: null, ...parcial } as Pendiente
}

function dependencias(servidor: Partial<Record<TipoPendiente, unknown[]>>, parcial: Partial<Dependencias> = {}) {
  let siguiente = 500
  return {
    crear: vi.fn(async (e: Pendiente) => delServidor(siguiente++, e.cuerpo as ProyectoRequest, AHORA.toISOString())),
    actualizar: vi.fn(async () => ({}) as unknown),
    listar: vi.fn(async (tipo: TipoPendiente) => servidor[tipo] ?? []),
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

describe('cola: proyectos y objetivos', () => {
  it('sin intento previo: POST, atribuye y borra; avisa con su tipo', async () => {
    escribirPendiente(U, elemento('p', 'proyecto', { intento: null }))
    const deps = dependencias({})
    await ronda(U, deps)
    expect(deps.crear).toHaveBeenCalledTimes(1)
    expect(deps.listar).not.toHaveBeenCalled()
    expect(leerPendientes(U)).toEqual([])
    expect(deps.alEnviado).toHaveBeenCalledWith('proyecto')
    expect(leerAtribuidos(U, AHORA)).toEqual([expect.objectContaining({ tipo: 'proyecto', idServidor: 500, idElemento: 'p' })])
  })

  it.each(['proyecto', 'objetivo'] as const)('%s: respuesta perdida → concilia con la lista de su tipo y NO repite el POST', async (tipo) => {
    escribirPendiente(U, elemento('e', tipo))
    reabrirApp()
    const deps = dependencias({ [tipo]: [delServidor(7, tipo === 'proyecto' ? PROYECTO : OBJETIVO)] })
    await ronda(U, deps)
    expect(deps.listar).toHaveBeenCalledWith(tipo)
    expect(deps.crear).not.toHaveBeenCalled()
    expect(leerPendientes(U)).toEqual([])
    expect(leerAtribuidos(U, AHORA)).toEqual([expect.objectContaining({ tipo, idServidor: 7, idElemento: 'e' })])
    expect(deps.alEnviado).toHaveBeenCalledWith(tipo)
  })

  it('un proyecto igual pero sin el objetivo elegido no es el suyo: se envía', async () => {
    escribirPendiente(U, elemento('p', 'proyecto'))
    const deps = dependencias({ proyecto: [delServidor(7, { ...PROYECTO, objetivoId: null })] })
    await ronda(U, deps)
    expect(deps.crear).toHaveBeenCalledTimes(1)
    expect(leerAtribuidos(U, AHORA)).toEqual([expect.objectContaining({ idServidor: 500, idElemento: 'p' })])
  })

  it('un proyecto y un objetivo con el mismo nombre no se confunden: cada uno concilia en su lista', async () => {
    // Solo existe el objetivo: el proyecto no puede tomarlo por suyo.
    escribirPendiente(U, elemento('p', 'proyecto', { cuerpo: { ...PROYECTO, padreId: null, objetivoId: null }, intento: { cuerpo: { ...PROYECTO, padreId: null, objetivoId: null }, en: INTENTO_EN } }))
    escribirPendiente(U, elemento('o', 'objetivo'))
    const deps = dependencias({ objetivo: [delServidor(7, OBJETIVO)], proyecto: [] })
    await ronda(U, deps)
    expect(deps.crear).toHaveBeenCalledTimes(1)
    expect(vi.mocked(deps.crear).mock.calls[0]![0].tipo).toBe('proyecto')
    expect(leerPendientes(U)).toEqual([])
  })

  it('el mismo id de servidor en un proyecto y en un objetivo no se cruza en las atribuciones', async () => {
    // El objetivo 7 ya es de otro elemento; el proyecto 7 (otro recurso) sigue libre para el proyecto.
    atribuir(U, { tipo: 'objetivo', idServidor: 7, idElemento: 'otro', en: INTENTO_EN }, AHORA)
    escribirPendiente(U, elemento('p', 'proyecto'))
    const deps = dependencias({ proyecto: [delServidor(7, PROYECTO)] })
    await ronda(U, deps)
    expect(deps.crear).not.toHaveBeenCalled()
    expect(leerAtribuidos(U, AHORA)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ tipo: 'objetivo', idServidor: 7, idElemento: 'otro' }),
        expect.objectContaining({ tipo: 'proyecto', idServidor: 7, idElemento: 'p' }),
      ]),
    )
  })

  it('dos proyectos idénticos no reclaman el mismo recurso: uno concilia y el otro se envía', async () => {
    escribirPendiente(U, elemento('a', 'proyecto', { creadoEn: '2026-12-23T09:57:00-03:00' }))
    escribirPendiente(U, elemento('b', 'proyecto', { creadoEn: '2026-12-23T09:57:30-03:00' }))
    const deps = dependencias({ proyecto: [delServidor(7, PROYECTO)] })
    await ronda(U, deps)
    expect(deps.crear).toHaveBeenCalledTimes(1)
    expect(leerPendientes(U)).toEqual([])
    const ids = leerAtribuidos(U, AHORA).map((a) => a.idServidor).sort()
    expect(ids).toEqual([500, 7].sort())
  })

  it.each(['proyecto', 'objetivo'] as const)('%s: la app muere entre atribuir y borrar → al reabrir no se duplica', async (tipo) => {
    escribirPendiente(U, elemento('e', tipo))
    atribuir(U, { tipo, idServidor: 7, idElemento: 'e', en: INTENTO_EN }, AHORA)
    reabrirApp()
    // El servidor ya no lo lista (p. ej. se borró en otro dispositivo): igual es suyo y ya se envió.
    const deps = dependencias({})
    await ronda(U, deps)
    expect(deps.crear).not.toHaveBeenCalled()
    expect(leerPendientes(U)).toEqual([])
  })

  it('un 400 (padre inexistente) sin nadie esperando queda como rechazo, con el texto y lo escrito', async () => {
    escribirPendiente(U, elemento('p', 'proyecto', { intento: null }))
    const deps = dependencias({}, { crear: vi.fn(async () => Promise.reject(new ApiError(400, 'El proyecto padre no existe: 4'))) })
    await ronda(U, deps)
    expect(leerPendiente(U, 'p')).toMatchObject({ cuerpo: PROYECTO, rechazo: { status: 400, mensaje: 'El proyecto padre no existe: 4' } })
    expect(deps.alEnviado).not.toHaveBeenCalled()
  })
})
