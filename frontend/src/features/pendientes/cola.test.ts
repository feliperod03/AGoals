import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/client'
import type { TareaRequest } from '@/types/tarea'
import { atribuir, escribirPendiente, leerAtribuidos, leerPendiente, leerPendientes, reiniciarAlmacen } from './almacen'
import { encolar, enviarAhora, reintentar, reiniciarCola, ronda, type Dependencias } from './cola'
import type { Pendiente } from './tipos'

const U = 1
const AHORA = new Date('2026-12-22T10:00:00-03:00')
const CUERPO: TareaRequest = { titulo: 'Pagar la luz', descripcion: null, prioridad: null, fecha: '2026-12-23', horaInicio: '09:00', horaFin: null }

function tareaDelServidor(id: number, parcial: Record<string, unknown> = {}) {
  return {
    id,
    titulo: 'Pagar la luz',
    descripcion: '',
    estado: 'PENDIENTE',
    prioridad: null,
    fecha: '2026-12-23',
    horaInicio: '09:00:00',
    horaFin: null,
    padreId: null,
    proyectoId: null,
    objetivoId: null,
    vecesPospuesta: 0,
    fechaCreacion: '2026-12-22T10:00:30-03:00',
    ...parcial,
  }
}

function dependencias(parcial: Partial<Dependencias> = {}) {
  let siguienteId = 100
  const deps = {
    crear: vi.fn(async () => tareaDelServidor(siguienteId++)),
    actualizar: vi.fn(async (_e: unknown, id: number) => ({ id }) as unknown),
    listar: vi.fn(async () => [] as unknown[]),
    alEnviado: vi.fn(),
    usuarioConfirmado: vi.fn(() => U as number | null),
    ...parcial,
  }
  return deps
}

/** Un elemento como lo dejaría una app que murió a mitad de camino. */
function elemento(parcial: Partial<Pendiente> = {}): Pendiente {
  return { v: 1, id: 'e1', tipo: 'tarea', cuerpo: CUERPO, creadoEn: '2026-12-22T09:59:00-03:00', intento: null, rechazo: null, ...parcial } as Pendiente
}

/** Recrea la cola desde localStorage, como una app recién abierta. */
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
  vi.unstubAllGlobals()
})

describe('cola: orden de los pasos', () => {
  it('escribe, anota el intento ANTES del POST, hace el POST y borra solo tras el 2xx (atribuyendo antes)', async () => {
    const e = encolar(U, { tipo: 'tarea', cuerpo: CUERPO })!
    expect(leerPendiente(U, e.id)).toMatchObject({ cuerpo: CUERPO, intento: null, rechazo: null })
    const deps = dependencias({
      crear: vi.fn(async () => {
        // Durante el POST: el elemento sigue y ya tiene su intento.
        expect(leerPendiente(U, e.id)?.intento).toEqual({ cuerpo: CUERPO, en: '2026-12-22T10:00:00-03:00' })
        return tareaDelServidor(55)
      }),
    })
    await ronda(U, deps)
    expect(deps.crear).toHaveBeenCalledTimes(1)
    expect(leerPendiente(U, e.id)).toBeNull()
    expect(leerAtribuidos(U, AHORA)).toEqual([expect.objectContaining({ tipo: 'tarea', idServidor: 55, idElemento: e.id })])
    expect(deps.alEnviado).toHaveBeenCalledWith('tarea')
  })

  it('app muerta tras escribir (sin intento): al reabrir hace un POST, sin conciliar', async () => {
    encolar(U, { tipo: 'tarea', cuerpo: CUERPO })
    reabrirApp()
    const deps = dependencias()
    await ronda(U, deps)
    expect(deps.listar).not.toHaveBeenCalled()
    expect(deps.crear).toHaveBeenCalledTimes(1)
    expect(leerPendientes(U)).toEqual([])
  })

  it('respuesta perdida CON la tarea ya creada: concilia y hace 0 POST más', async () => {
    escribirPendiente(U, elemento({ intento: { cuerpo: CUERPO, en: '2026-12-22T10:00:00-03:00' } }))
    reabrirApp()
    const deps = dependencias({ listar: vi.fn(async () => [tareaDelServidor(7)]) })
    await ronda(U, deps)
    expect(deps.listar).toHaveBeenCalledWith('tarea')
    expect(deps.crear).not.toHaveBeenCalled()
    expect(leerPendientes(U)).toEqual([])
    expect(leerAtribuidos(U, AHORA)).toEqual([expect.objectContaining({ idServidor: 7, idElemento: 'e1' })])
    expect(deps.alEnviado).toHaveBeenCalledWith('tarea')
  })

  it('respuesta perdida SIN crearse (o app muerta entre el intento y el POST): 1 POST más', async () => {
    escribirPendiente(U, elemento({ intento: { cuerpo: CUERPO, en: '2026-12-22T10:00:00-03:00' } }))
    reabrirApp()
    const deps = dependencias()
    await ronda(U, deps)
    expect(deps.crear).toHaveBeenCalledTimes(1)
    expect(leerPendientes(U)).toEqual([])
  })

  it('app muerta entre atribuir y borrar: reconoce su propia tarea sin GET ni POST', async () => {
    escribirPendiente(U, elemento({ intento: { cuerpo: CUERPO, en: '2026-12-22T10:00:00-03:00' } }))
    atribuir(U, { tipo: 'tarea', idServidor: 7, idElemento: 'e1', en: '2026-12-22T10:00:10-03:00' }, AHORA)
    reabrirApp()
    const deps = dependencias()
    await ronda(U, deps)
    expect(deps.listar).not.toHaveBeenCalled()
    expect(deps.crear).not.toHaveBeenCalled()
    expect(leerPendientes(U)).toEqual([])
  })

  it('una tarea igual pero creada más de 5 min antes del intento no cuenta: se envía', async () => {
    escribirPendiente(U, elemento({ intento: { cuerpo: CUERPO, en: '2026-12-22T10:00:00-03:00' } }))
    const deps = dependencias({ listar: vi.fn(async () => [tareaDelServidor(7, { fechaCreacion: '2026-12-22T09:54:59-03:00' })]) })
    await ronda(U, deps)
    expect(deps.crear).toHaveBeenCalledTimes(1)
  })
})

describe('cola: conciliar sin robar', () => {
  it('dos elementos idénticos con intento y una sola tarea en el servidor: uno la reclama y el otro se envía', async () => {
    const intento = { cuerpo: CUERPO, en: '2026-12-22T10:00:00-03:00' }
    escribirPendiente(U, elemento({ id: 'a', creadoEn: '2026-12-22T09:58:00-03:00', intento }))
    escribirPendiente(U, elemento({ id: 'b', creadoEn: '2026-12-22T09:59:00-03:00', intento }))
    const deps = dependencias({ listar: vi.fn(async () => [tareaDelServidor(7)]) })
    await ronda(U, deps)
    expect(deps.crear).toHaveBeenCalledTimes(1)
    expect(leerPendientes(U)).toEqual([])
    const atribuidos = leerAtribuidos(U, AHORA)
    expect(atribuidos.map((a) => [a.idElemento, a.idServidor]).sort()).toEqual([
      ['a', 7],
      ['b', 100],
    ])
  })

  it('una tarea atribuida a OTRO elemento en una ronda anterior no se reclama', async () => {
    atribuir(U, { tipo: 'tarea', idServidor: 7, idElemento: 'otro', en: '2026-12-22T09:59:30-03:00' }, AHORA)
    escribirPendiente(U, elemento({ intento: { cuerpo: CUERPO, en: '2026-12-22T10:00:00-03:00' } }))
    const deps = dependencias({ listar: vi.fn(async () => [tareaDelServidor(7)]) })
    await ronda(U, deps)
    expect(deps.crear).toHaveBeenCalledTimes(1)
  })

  it('si el GET para conciliar falla, esa ronda no envía nada (tampoco los que no tenían intento)', async () => {
    escribirPendiente(U, elemento({ id: 'a', creadoEn: '2026-12-22T09:58:00-03:00' }))
    escribirPendiente(U, elemento({ id: 'b', intento: { cuerpo: CUERPO, en: '2026-12-22T10:00:00-03:00' } }))
    const deps = dependencias({ listar: vi.fn(async () => Promise.reject(new ApiError(0, 'sin red'))) })
    await ronda(U, deps)
    expect(deps.crear).not.toHaveBeenCalled()
    expect(leerPendientes(U)).toHaveLength(2)
  })
})

describe('cola: respuestas', () => {
  function dos() {
    escribirPendiente(U, elemento({ id: 'a', creadoEn: '2026-12-22T09:58:00-03:00' }))
    escribirPendiente(U, elemento({ id: 'b', creadoEn: '2026-12-22T09:59:00-03:00', cuerpo: { ...CUERPO, titulo: 'Otra' } }))
  }
  const fallaPrimero = (error: unknown) => {
    let llamada = 0
    return vi.fn(async () => {
      llamada++
      if (llamada === 1) throw error
      return tareaDelServidor(100 + llamada)
    })
  }

  it('sin conexión (0): conserva y corta la ronda', async () => {
    dos()
    const deps = dependencias({ crear: fallaPrimero(new ApiError(0, 'sin red')) })
    await ronda(U, deps)
    expect(deps.crear).toHaveBeenCalledTimes(1)
    expect(leerPendientes(U).map((e) => e.id)).toEqual(['a', 'b'])
    expect(leerPendiente(U, 'a')?.intento).not.toBeNull()
  })

  it.each([503, 500, 403, 429, 408])('%i: conserva y sigue con el siguiente', async (status) => {
    dos()
    const deps = dependencias({ crear: fallaPrimero(new ApiError(status, 'algo')) })
    await ronda(U, deps)
    expect(deps.crear).toHaveBeenCalledTimes(2)
    expect(leerPendientes(U).map((e) => e.id)).toEqual(['a'])
    expect(leerPendiente(U, 'a')?.rechazo).toBeNull()
  })

  it('401: conserva y corta (actúa el flujo de sesión de siempre)', async () => {
    dos()
    const deps = dependencias({ crear: fallaPrimero(new ApiError(401, 'Inicia sesión')) })
    await ronda(U, deps)
    expect(deps.crear).toHaveBeenCalledTimes(1)
    expect(leerPendientes(U)).toHaveLength(2)
  })

  it('otro 4xx: queda como rechazo con el mensaje, no se reintenta solo y sí con «Reintentar»', async () => {
    dos()
    const deps = dependencias({ crear: fallaPrimero(new ApiError(400, 'La hora de fin debe ser posterior')) })
    await ronda(U, deps)
    expect(leerPendiente(U, 'a')?.rechazo).toEqual({ status: 400, mensaje: 'La hora de fin debe ser posterior' })
    expect(leerPendiente(U, 'b')).toBeNull()
    await ronda(U, deps)
    expect(deps.crear).toHaveBeenCalledTimes(2)
    reintentar(U, 'a')
    await ronda(U, deps)
    expect(deps.crear).toHaveBeenCalledTimes(3)
    expect(leerPendientes(U)).toEqual([])
  })

  it('un 2xx ilegible (ApiError 200) o sin id: conserva y la próxima ronda concilia en vez de repetir', async () => {
    escribirPendiente(U, elemento())
    const deps = dependencias({ crear: vi.fn(async () => Promise.reject(new ApiError(200, 'El servidor respondió algo que no se pudo leer.'))) })
    await ronda(U, deps)
    expect(leerPendiente(U, 'e1')).not.toBeNull()

    const sinId = dependencias({ crear: vi.fn(async () => ({ ok: true })) })
    await ronda(U, sinId)
    expect(leerPendiente(U, 'e1')).not.toBeNull()

    const luego = dependencias({ listar: vi.fn(async () => [tareaDelServidor(7)]) })
    await ronda(U, luego)
    expect(luego.listar).toHaveBeenCalled()
    expect(luego.crear).not.toHaveBeenCalled()
    expect(leerPendientes(U)).toEqual([])
  })

  it('un error que no es de la API: conserva y sigue', async () => {
    dos()
    const deps = dependencias({ crear: fallaPrimero(new TypeError('raro')) })
    await ronda(U, deps)
    expect(leerPendientes(U).map((e) => e.id)).toEqual(['a'])
  })
})

describe('cola: almacenamiento, concurrencia y usuarios', () => {
  it('con localStorage lleno, encolar devuelve null (quien llama manda directo)', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('lleno', 'QuotaExceededError')
    })
    expect(encolar(U, { tipo: 'tarea', cuerpo: CUERPO })).toBeNull()
    vi.restoreAllMocks()
  })

  it('si no se puede anotar el intento, igual se envía (mejor un duplicado que una pérdida)', async () => {
    escribirPendiente(U, elemento())
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('lleno', 'QuotaExceededError')
    })
    const deps = dependencias()
    await ronda(U, deps)
    vi.restoreAllMocks()
    expect(deps.crear).toHaveBeenCalledTimes(1)
    expect(leerPendientes(U)).toEqual([])
  })

  it('dos rondas a la vez: un solo POST por elemento, y la repetición recoge lo encolado mientras tanto', async () => {
    escribirPendiente(U, elemento())
    let soltarPost: () => void = () => undefined
    let llamadas = 0
    const deps = dependencias({
      crear: vi.fn(async () => {
        llamadas++
        if (llamadas === 1) await new Promise<void>((r) => (soltarPost = r))
        return tareaDelServidor(100 + llamadas)
      }),
    })
    const primera = ronda(U, deps)
    await vi.waitFor(() => expect(deps.crear).toHaveBeenCalledTimes(1))
    const segunda = ronda(U, deps)
    encolar(U, { tipo: 'tarea', cuerpo: { ...CUERPO, titulo: 'Nueva' } })
    soltarPost()
    await Promise.all([primera, segunda])
    expect(deps.crear).toHaveBeenCalledTimes(2)
    expect(leerPendientes(U)).toEqual([])
  })

  it('con Web Locks y la ronda en otra pestaña, esta no envía nada', async () => {
    escribirPendiente(U, elemento())
    const request = vi.fn((_nombre: string, _opciones: unknown, cb: (lock: unknown) => Promise<unknown>) => cb(null))
    vi.stubGlobal('navigator', { ...navigator, locks: { request } })
    const deps = dependencias()
    await ronda(U, deps)
    expect(request).toHaveBeenCalledWith('agoals:pendientes:1', { ifAvailable: true }, expect.any(Function))
    expect(deps.crear).not.toHaveBeenCalled()
  })

  it('con Web Locks disponible, envía dentro del candado', async () => {
    escribirPendiente(U, elemento())
    const request = vi.fn((_nombre: string, _opciones: unknown, cb: (lock: unknown) => Promise<unknown>) => cb({ name: 'x' }))
    vi.stubGlobal('navigator', { ...navigator, locks: { request } })
    const deps = dependencias()
    await ronda(U, deps)
    expect(deps.crear).toHaveBeenCalledTimes(1)
  })

  it('nunca lee ni envía elementos de otro usuario', async () => {
    escribirPendiente(2, elemento({ id: 'ajeno' }))
    const deps = dependencias()
    await ronda(U, deps)
    expect(deps.crear).not.toHaveBeenCalled()
    expect(leerPendientes(U)).toEqual([])
    expect(leerPendiente(2, 'ajeno')).not.toBeNull()
  })

  it('con la sesión sin confirmar (o de otro usuario) no sale nada', async () => {
    escribirPendiente(U, elemento())
    await ronda(U, dependencias({ usuarioConfirmado: () => null }))
    const deOtro = dependencias({ usuarioConfirmado: () => 2 })
    await ronda(U, deOtro)
    expect(deOtro.crear).not.toHaveBeenCalled()
    expect(leerPendientes(U)).toHaveLength(1)
  })

  it('si la sesión deja de estar confirmada a mitad de ronda, corta antes del siguiente POST', async () => {
    escribirPendiente(U, elemento({ id: 'a', creadoEn: '2026-12-22T09:58:00-03:00' }))
    escribirPendiente(U, elemento({ id: 'b' }))
    let confirmado: number | null = U
    const deps = dependencias({
      usuarioConfirmado: () => confirmado,
      crear: vi.fn(async () => {
        confirmado = null // «Salir» mientras volaba el primero
        return tareaDelServidor(100)
      }),
    })
    await ronda(U, deps)
    expect(deps.crear).toHaveBeenCalledTimes(1)
    expect(leerPendientes(U).map((e) => e.id)).toEqual(['b'])
  })

  it('lo ilegible no rompe a los demás ni se borra', async () => {
    localStorage.setItem('agoals:pendiente:1:roto', '{no es json')
    localStorage.setItem('agoals:pendiente:1:viejo', JSON.stringify({ v: 9, id: 'viejo' }))
    escribirPendiente(U, elemento())
    const deps = dependencias()
    await ronda(U, deps)
    expect(deps.crear).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem('agoals:pendiente:1:roto')).toBe('{no es json')
    expect(localStorage.getItem('agoals:pendiente:1:viejo')).not.toBeNull()
  })
})

describe('cola: enviarAhora (el diálogo que lo creó)', () => {
  it('2xx → enviado', async () => {
    const e = encolar(U, { tipo: 'tarea', cuerpo: CUERPO })!
    const envio = enviarAhora(U, e.id, dependencias())
    await expect(envio.resultado).resolves.toEqual({ tipo: 'enviado' })
  })

  it('4xx con alguien esperando → devuelto y fuera de la cola', async () => {
    const e = encolar(U, { tipo: 'tarea', cuerpo: CUERPO })!
    const envio = enviarAhora(U, e.id, dependencias({ crear: vi.fn(async () => Promise.reject(new ApiError(400, 'Título inválido'))) }))
    await expect(envio.resultado).resolves.toEqual({ tipo: 'devuelto', status: 400, mensaje: 'Título inválido' })
    expect(leerPendientes(U)).toEqual([])
  })

  it('si quien esperaba se fue (soltar), un 4xx posterior queda como rechazo', async () => {
    const e = encolar(U, { tipo: 'tarea', cuerpo: CUERPO })!
    let rechazar: (e: unknown) => void = () => undefined
    const deps = dependencias({ crear: vi.fn(() => new Promise((_, r) => (rechazar = r))) })
    const envio = enviarAhora(U, e.id, deps)
    await vi.waitFor(() => expect(deps.crear).toHaveBeenCalled())
    envio.soltar()
    await expect(envio.resultado).resolves.toEqual({ tipo: 'pendiente' })
    rechazar(new ApiError(400, 'Título inválido'))
    await vi.waitFor(() => expect(leerPendiente(U, e.id)?.rechazo).toEqual({ status: 400, mensaje: 'Título inválido' }))
  })

  it('sin conexión o sin sesión confirmada → pendiente, y sigue en la cola', async () => {
    const e = encolar(U, { tipo: 'tarea', cuerpo: CUERPO })!
    const envio = enviarAhora(U, e.id, dependencias({ crear: vi.fn(async () => Promise.reject(new ApiError(0, 'sin red'))) }))
    await expect(envio.resultado).resolves.toEqual({ tipo: 'pendiente' })
    const otro = enviarAhora(U, e.id, dependencias({ usuarioConfirmado: () => null }))
    await expect(otro.resultado).resolves.toEqual({ tipo: 'pendiente' })
    expect(leerPendientes(U)).toHaveLength(1)
  })

  it('pide persistir el almacenamiento una sola vez', () => {
    const persist = vi.fn().mockResolvedValue(true)
    vi.stubGlobal('navigator', { ...navigator, storage: { persist } })
    encolar(U, { tipo: 'tarea', cuerpo: CUERPO })
    encolar(U, { tipo: 'tarea', cuerpo: CUERPO })
    expect(persist).toHaveBeenCalledTimes(1)
  })
})
