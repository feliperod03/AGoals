import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/client'
import { ejecutarAntesDeSalir } from '@/lib/antesDeSalir'
import type { Idea, IdeaRequest } from '@/types/idea'
import { Autoguardado, controladorVivo, crearAutoguardadoNuevo, nuevaEnMarcha, obtenerAutoguardado, olvidarAutoguardados, type Dependencias } from './autoguardado'
import type { Borrador } from './borrador'
import { camposDe, type CamposIdea } from './campos'
import { idea } from './fabrica'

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

interface Opciones {
  /** La idea que ya estaba en la caché de la lista. `null` = sin caché. */
  inicial?: Idea | null
  borrador?: Borrador | null
  servidor?: Partial<Idea>
}

/** Un «servidor» en memoria y las dependencias del controlador; todo lo observable queda en mocks. */
function montar({ inicial, borrador = null, servidor = {} }: Opciones = {}) {
  const base = idea({ id: 1, titulo: 'Idea', descripcion: 'hola', ...servidor })
  const estadoServidor = { idea: base }
  const enVuelo = { ahora: 0, maximo: 0 }
  const almacen = { borrador }
  const api = {
    getIdea: vi.fn(async (): Promise<Idea> => ({ ...estadoServidor.idea })),
    actualizarIdea: vi.fn(async (_id: number, r: IdeaRequest): Promise<Idea> => {
      enVuelo.ahora++
      enVuelo.maximo = Math.max(enVuelo.maximo, enVuelo.ahora)
      try {
        await Promise.resolve()
        estadoServidor.idea = { ...estadoServidor.idea, titulo: r.titulo, descripcion: r.descripcion ?? '', proyectoId: r.proyectoId, objetivoId: r.objetivoId, conclusion: r.conclusion }
        return { ...estadoServidor.idea }
      } finally {
        enVuelo.ahora--
      }
    }),
    crearIdea: vi.fn(async (r: IdeaRequest): Promise<Idea> => idea({ ...r, id: 77, descripcion: r.descripcion })),
  }
  const deps: Dependencias = {
    api,
    ideaInicial: inicial === undefined ? { ...base } : inicial,
    leerBorrador: () => almacen.borrador,
    escribirBorrador: vi.fn((b: CamposIdea, l: CamposIdea, enviado: CamposIdea | null = null) => {
      almacen.borrador = { v: 1, base: b, local: l, ...(enviado ? { enviado } : {}), guardadoEn: '2026-12-21T10:00:00Z' }
      return true
    }),
    borrarBorrador: vi.fn(() => {
      almacen.borrador = null
    }),
    alGuardar: vi.fn(),
    alActualizar: vi.fn(),
    alBorrar: vi.fn(),
  }
  const ctl = new Autoguardado(1, deps)
  const desconectar = ctl.conectar()
  const cuerpos = () => api.actualizarIdea.mock.calls.map((c) => c[1])
  return { ctl, desconectar, api, deps, servidor: estadoServidor, almacen, enVuelo, cuerpos }
}

const local = (t: ReturnType<typeof montar>) => t.ctl.leer().local!

beforeEach(() => {
  vi.useFakeTimers()
  olvidarAutoguardados()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('Autoguardado: envío', () => {
  it('varias teclas producen un solo PUT con los cinco campos, con el vínculo y la conclusión vigentes', async () => {
    const t = montar({ servidor: { proyectoId: 5, conclusion: 'previa' } })
    await pasar()
    t.ctl.editar({ descripcion: 'h' })
    await pasar(300)
    t.ctl.editar({ descripcion: 'ho' })
    await pasar(500)
    t.ctl.editar({ descripcion: 'hol' })
    await pasar(900)
    expect(t.api.actualizarIdea).not.toHaveBeenCalled()
    await pasar(200)
    expect(t.api.actualizarIdea).toHaveBeenCalledTimes(1)
    expect(t.cuerpos()[0]).toEqual({ titulo: 'Idea', descripcion: 'hol', proyectoId: 5, objetivoId: null, conclusion: 'previa' })
    expect(t.ctl.leer().fase).toBe('limpio')
  })

  it('la descripción no se recorta: sangrías y saltos finales viajan tal cual', async () => {
    const t = montar()
    await pasar()
    t.ctl.editar({ descripcion: '  - uno\n  - dos\n\n' })
    await pasar(1000)
    expect(t.cuerpos()[0]?.descripcion).toBe('  - uno\n  - dos\n\n')
  })

  it('escribir durante un PUT en curso produce otro al terminar, con lo último, y nunca hay dos a la vez', async () => {
    const t = montar()
    await pasar()
    const primero = diferido<Idea>()
    t.api.actualizarIdea.mockImplementationOnce(() => primero.promesa)
    t.ctl.editar({ descripcion: 'uno' })
    await pasar(1000)
    expect(t.api.actualizarIdea).toHaveBeenCalledTimes(1)
    expect(t.ctl.leer().fase).toBe('guardando')
    t.ctl.editar({ descripcion: 'dos' })
    t.ctl.editar({ descripcion: 'tres' })
    await pasar(2000)
    expect(t.api.actualizarIdea).toHaveBeenCalledTimes(1) // sigue en vuelo: no sale otro encima
    primero.resolver({ ...t.servidor.idea, descripcion: 'uno' })
    await pasar()
    expect(t.api.actualizarIdea).toHaveBeenCalledTimes(2)
    expect(t.cuerpos()[1]?.descripcion).toBe('tres')
    expect(t.enVuelo.maximo).toBeLessThanOrEqual(1)
    expect(t.ctl.leer().fase).toBe('limpio')
  })

  it('una respuesta tardía no pisa lo que se está escribiendo', async () => {
    const t = montar()
    await pasar()
    const primero = diferido<Idea>()
    const segundo = diferido<Idea>()
    t.api.actualizarIdea.mockImplementationOnce(() => primero.promesa).mockImplementationOnce(() => segundo.promesa)
    t.ctl.editar({ descripcion: 'uno' })
    await pasar(1000)
    t.ctl.editar({ descripcion: 'uno y más' })
    primero.resolver({ ...t.servidor.idea, descripcion: 'uno' })
    await pasar()
    // El segundo PUT todavía vuela: lo que se ve es lo escrito, no lo que contestó el primero.
    expect(local(t).descripcion).toBe('uno y más')
    expect(t.ctl.leer().base?.descripcion).toBe('uno')
    segundo.resolver({ ...t.servidor.idea, descripcion: 'uno y más' })
    await pasar()
    expect(local(t).descripcion).toBe('uno y más')
  })

  it('un título vacío no se envía: el PUT lleva el último título válido y la descripción nueva', async () => {
    const t = montar()
    await pasar()
    t.ctl.editar({ titulo: '   ', descripcion: 'sigo escribiendo' })
    expect(t.ctl.leer().tituloVacio).toBe(true)
    await pasar(1000)
    expect(t.cuerpos()[0]).toMatchObject({ titulo: 'Idea', descripcion: 'sigo escribiendo' })
    // En pantalla sigue vacío (la persona lo está reescribiendo).
    expect(local(t).titulo).toBe('   ')
  })

  it('un título de más de 200 caracteres tampoco se envía', async () => {
    const t = montar()
    await pasar()
    t.ctl.editar({ titulo: 'x'.repeat(201) })
    await pasar(1000)
    expect(t.api.actualizarIdea).not.toHaveBeenCalled()
  })

  it('«vaciar» envía ya lo pendiente, sin esperar el segundo', async () => {
    const t = montar()
    await pasar()
    t.ctl.editar({ descripcion: 'urgente' })
    const ok = await t.ctl.vaciar()
    expect(ok).toBe(true)
    expect(t.cuerpos()).toHaveLength(1)
  })

  it('un cambio de vínculo se guarda en el acto, junto con lo pendiente', async () => {
    const t = montar()
    await pasar()
    t.ctl.editar({ descripcion: 'pendiente' })
    const ok = await t.ctl.cambiarVinculo(7, null)
    expect(ok).toBe(true)
    expect(t.cuerpos()).toEqual([{ titulo: 'Idea', descripcion: 'pendiente', proyectoId: 7, objetivoId: null, conclusion: null }])
  })
})

describe('Autoguardado: salidas', () => {
  it('al desmontar la pantalla con cambios pendientes, se guardan sin esperar y se avisa que ya no hay pantalla', async () => {
    const t = montar()
    await pasar()
    t.ctl.editar({ descripcion: 'antes de irme' })
    t.desconectar()
    await pasar()
    expect(t.cuerpos()[0]?.descripcion).toBe('antes de irme')
    // `desmontada = true`: la página refresca la lista una vez (A2).
    expect(t.deps.alGuardar).toHaveBeenCalledWith(expect.objectContaining({ descripcion: 'antes de irme' }), true)
  })

  it('con la pantalla puesta, un guardado se confirma con desmontada = false (sin invalidaciones)', async () => {
    const t = montar()
    await pasar()
    t.ctl.editar({ descripcion: 'x' })
    await pasar(1000)
    expect(t.deps.alGuardar).toHaveBeenCalledWith(expect.anything(), false)
  })

  it('alOcultarse (segundo plano) escribe la copia local y envía sin esperar', async () => {
    const t = montar()
    await pasar()
    t.ctl.editar({ descripcion: 'minimizada' })
    t.ctl.alOcultarse()
    expect(t.almacen.borrador?.local.descripcion).toBe('minimizada')
    await pasar()
    expect(t.cuerpos()).toHaveLength(1)
  })

  it('«Salir» y «Actualizar» (antesDeSalir) esperan a que termine el guardado', async () => {
    const t = montar()
    await pasar()
    t.ctl.editar({ descripcion: 'último' })
    const espera = ejecutarAntesDeSalir()
    await pasar()
    await espera
    expect(t.cuerpos()[0]?.descripcion).toBe('último')
    t.desconectar()
    await pasar()
  })

  it('StrictMode (conectar, desconectar y volver a conectar) no cierra el controlador ni duplica el GET ni los PUT', async () => {
    const t = montar()
    t.desconectar() // el desmontaje simulado
    const otra = t.ctl.conectar()
    await pasar()
    expect(t.api.getIdea).toHaveBeenCalledTimes(1)
    t.ctl.editar({ descripcion: 'sigue viva' })
    await pasar(1000)
    expect(t.cuerpos()).toHaveLength(1)
    expect(t.ctl.leer().fase).toBe('limpio')
    otra()
  })

  it('sin pantalla y sin nada pendiente, el controlador se libera del registro', async () => {
    const crear = vi.fn(() => montar().deps)
    const a = obtenerAutoguardado(1, 1, crear)
    expect(obtenerAutoguardado(1, 1, crear)).toBe(a)
    expect(crear).toHaveBeenCalledTimes(1)
    const desconectar = a.conectar()
    await pasar()
    desconectar()
    await pasar()
    expect(obtenerAutoguardado(1, 1, crear)).not.toBe(a)
    expect(crear).toHaveBeenCalledTimes(2)
  })

  it('con un guardado en vuelo al irse la pantalla, termina y se avisa con desmontada = true', async () => {
    const t = montar()
    await pasar()
    const lento = diferido<Idea>()
    t.api.actualizarIdea.mockImplementationOnce(() => lento.promesa)
    t.ctl.editar({ descripcion: 'x' })
    await pasar(1000)
    t.desconectar()
    await pasar()
    lento.resolver({ ...t.servidor.idea, descripcion: 'x' })
    await pasar()
    expect(t.deps.alGuardar).toHaveBeenCalledWith(expect.anything(), true)
  })
})

describe('Autoguardado: fallos', () => {
  it('un fallo de red conserva el texto y el borrador; «Reintentar» lo guarda y borra el borrador', async () => {
    const t = montar()
    await pasar()
    t.api.actualizarIdea.mockRejectedValueOnce(new ApiError(0, 'No se pudo conectar con el servidor'))
    t.ctl.editar({ descripcion: 'sin red' })
    await pasar(1000)
    expect(t.ctl.leer().fase).toBe('error')
    expect(t.ctl.leer().mensajeError).toMatch(/No se pudo conectar/)
    expect(local(t).descripcion).toBe('sin red')
    expect(t.almacen.borrador?.local.descripcion).toBe('sin red')

    await t.ctl.reintentar()
    expect(t.ctl.leer().fase).toBe('limpio')
    expect(t.cuerpos()).toHaveLength(2)
    expect(t.almacen.borrador).toBeNull()
  })

  it('al volver la conexión se reintenta solo', async () => {
    const t = montar()
    await pasar()
    t.api.actualizarIdea.mockRejectedValueOnce(new ApiError(0, 'sin red'))
    t.ctl.editar({ descripcion: 'x' })
    await pasar(1000)
    expect(t.ctl.leer().fase).toBe('error')
    t.ctl.alReconectar()
    await pasar()
    expect(t.ctl.leer().fase).toBe('limpio')
  })

  it('seguir escribiendo después de un fallo vuelve a intentar con lo último', async () => {
    const t = montar()
    await pasar()
    t.api.actualizarIdea.mockRejectedValueOnce(new ApiError(503, 'Error del servidor (503)'))
    t.ctl.editar({ descripcion: 'a' })
    await pasar(1000)
    expect(t.ctl.leer().fase).toBe('error')
    t.ctl.editar({ descripcion: 'ab' })
    expect(t.ctl.leer().fase).toBe('esperando')
    await pasar(1000)
    expect(t.cuerpos().at(-1)?.descripcion).toBe('ab')
    expect(t.ctl.leer().fase).toBe('limpio')
  })

  it('401: no se reintenta, el texto y el borrador quedan, y ya no se puede editar', async () => {
    const t = montar()
    await pasar()
    t.api.actualizarIdea.mockRejectedValueOnce(new ApiError(401, 'No autenticado'))
    t.ctl.editar({ descripcion: 'tarde' })
    await pasar(1000)
    expect(t.ctl.leer().fase).toBe('sesionPerdida')
    expect(local(t).descripcion).toBe('tarde')
    expect(t.almacen.borrador?.local.descripcion).toBe('tarde')
    t.ctl.editar({ descripcion: 'otra' })
    await pasar(5000)
    expect(t.api.actualizarIdea).toHaveBeenCalledTimes(1)
  })

  it('404: avisa que ya no existe, no borra lo escrito y permite guardarla como idea nueva', async () => {
    const t = montar({ servidor: { proyectoId: 5 } })
    await pasar()
    t.api.actualizarIdea.mockRejectedValueOnce(new ApiError(404, 'No existe la idea 1'))
    t.ctl.editar({ descripcion: 'huérfana' })
    await pasar(1000)
    expect(t.ctl.leer().fase).toBe('noExiste')
    expect(local(t).descripcion).toBe('huérfana')
    expect(t.almacen.borrador?.local.descripcion).toBe('huérfana')

    const nueva = await t.ctl.guardarComoNueva()
    expect(nueva?.id).toBe(77)
    expect(t.api.crearIdea).toHaveBeenCalledWith({ titulo: 'Idea', descripcion: 'huérfana', proyectoId: null, objetivoId: null, conclusion: null })
    expect(t.almacen.borrador).toBeNull()
  })

  /** Lleva la hoja a 'noExiste' (404 en el PUT) con algo escrito. */
  async function aNoExiste() {
    const t = montar()
    await pasar()
    t.api.actualizarIdea.mockRejectedValueOnce(new ApiError(404, 'No existe la idea 1'))
    t.ctl.editar({ descripcion: 'huérfana' })
    await pasar(1000)
    expect(t.ctl.leer().fase).toBe('noExiste')
    return t
  }

  it('«Guardarla como idea nueva» dos veces seguidas: un solo POST y la misma promesa', async () => {
    const t = await aNoExiste()
    const post = diferido<Idea>()
    t.api.crearIdea.mockImplementationOnce(() => post.promesa)
    const primera = t.ctl.guardarComoNueva()
    const segunda = t.ctl.guardarComoNueva()
    expect(segunda).toBe(primera)
    expect(t.ctl.leer().guardandoComoNueva).toBe(true)
    await pasar()
    expect(t.api.crearIdea).toHaveBeenCalledTimes(1)
    post.resolver(idea({ id: 77, titulo: 'Idea', descripcion: 'huérfana' }))
    expect((await primera)?.id).toBe(77)
    expect((await segunda)?.id).toBe(77)
    expect(t.api.crearIdea).toHaveBeenCalledTimes(1)
    expect(t.ctl.leer().guardandoComoNueva).toBe(false)
    expect(t.ctl.leer().fase).toBe('cerrado')
  })

  it('«Guardarla como idea nueva» que falla se libera y se puede reintentar', async () => {
    const t = await aNoExiste()
    t.api.crearIdea.mockRejectedValueOnce(new ApiError(0, 'sin red'))
    expect(await t.ctl.guardarComoNueva()).toBeNull()
    expect(t.ctl.leer().guardandoComoNueva).toBe(false)
    expect(t.ctl.leer().mensajeError).toBe('sin red')
    expect(t.ctl.leer().fase).toBe('noExiste')

    const nueva = await t.ctl.guardarComoNueva()
    expect(nueva?.id).toBe(77)
    expect(t.api.crearIdea).toHaveBeenCalledTimes(2)
    expect(t.ctl.leer().fase).toBe('cerrado')
  })

  it('400 (el proyecto ligado se borró): pide la idea fresca y reintenta UNA vez con el vínculo vigente', async () => {
    const t = montar({ servidor: { proyectoId: 5 } })
    await pasar()
    t.api.actualizarIdea.mockImplementationOnce(async () => {
      t.servidor.idea = { ...t.servidor.idea, proyectoId: null } // el servidor ya lo soltó
      throw new ApiError(400, 'El proyecto no existe: 5')
    })
    t.ctl.editar({ descripcion: 'cambio' })
    await pasar(1000)
    expect(t.api.actualizarIdea).toHaveBeenCalledTimes(2)
    expect(t.cuerpos()[1]).toMatchObject({ descripcion: 'cambio', proyectoId: null })
    expect(t.ctl.leer().fase).toBe('limpio')
  })

  it('400 que se repite: muestra el error y no entra en un bucle', async () => {
    const t = montar()
    await pasar()
    t.api.actualizarIdea.mockRejectedValue(new ApiError(400, 'La solicitud no es válida.'))
    t.ctl.editar({ descripcion: 'x' })
    await pasar(5000)
    expect(t.api.actualizarIdea).toHaveBeenCalledTimes(2)
    expect(t.ctl.leer().fase).toBe('error')
  })
})

describe('Autoguardado: acciones (concluir, reabrir, vínculo, borrar) con un guardado pendiente', () => {
  it('Concluir espera a lo pendiente, y el PUT que sigue lleva la conclusión nueva (no la pisa)', async () => {
    const t = montar()
    await pasar()
    const orden: string[] = []
    t.api.actualizarIdea.mockImplementation(async (_id, r) => {
      orden.push('PUT')
      t.servidor.idea = { ...t.servidor.idea, ...r, descripcion: r.descripcion ?? '' }
      return { ...t.servidor.idea }
    })
    t.ctl.editar({ descripcion: 'pendiente' })
    const r = await t.ctl.accionIdea(async () => {
      orden.push('PATCH')
      t.servidor.idea = { ...t.servidor.idea, estado: 'CONCLUIDA', conclusion: 'Salió bien', fechaCierre: '2026-12-21T10:00:00-03:00' }
      return { ...t.servidor.idea }
    })
    expect(r.ok).toBe(true)
    expect(orden).toEqual(['PUT', 'PATCH'])
    expect(t.ctl.leer().base?.estado).toBe('CONCLUIDA')
    expect(local(t).conclusion).toBe('Salió bien')

    t.ctl.editar({ titulo: 'Nuevo título' })
    await pasar(1000)
    expect(t.cuerpos().at(-1)).toMatchObject({ titulo: 'Nuevo título', conclusion: 'Salió bien' })
  })

  it('mientras Concluir vuela, lo que se escribe no sale; sale al terminar', async () => {
    const t = montar()
    await pasar()
    const patch = diferido<Idea>()
    const r = t.ctl.accionIdea(() => patch.promesa)
    await pasar()
    t.ctl.editar({ descripcion: 'durante' })
    await pasar(3000)
    expect(t.api.actualizarIdea).not.toHaveBeenCalled()
    patch.resolver({ ...t.servidor.idea, estado: 'CONCLUIDA', conclusion: null })
    await r
    await pasar(1000)
    expect(t.cuerpos()[0]?.descripcion).toBe('durante')
  })

  it('si lo pendiente no se puede guardar, la acción no se hace', async () => {
    const t = montar()
    await pasar()
    t.api.actualizarIdea.mockRejectedValue(new ApiError(0, 'sin red'))
    t.ctl.editar({ descripcion: 'x' })
    const accion = vi.fn()
    const r = await t.ctl.accionIdea(async () => {
      accion()
      return idea()
    })
    expect(r.ok).toBe(false)
    expect(accion).not.toHaveBeenCalled()
  })

  it('Reabrir conserva la conclusión y el texto escrito', async () => {
    const t = montar({ servidor: { estado: 'CONCLUIDA', conclusion: 'Vieja', fechaCierre: '2026-12-01T10:00:00-03:00' } })
    await pasar()
    const r = await t.ctl.accionIdea(async () => ({ ...t.servidor.idea, estado: 'PLANTEADA', fechaCierre: null }))
    expect(r.ok).toBe(true)
    expect(t.ctl.leer().base?.estado).toBe('PLANTEADA')
    t.ctl.editar({ descripcion: 'reabierta' })
    await pasar(1000)
    expect(t.cuerpos()[0]).toMatchObject({ descripcion: 'reabierta', conclusion: 'Vieja' })
  })

  it('Borrar con un guardado pendiente: no se guarda, se borra y se elimina el borrador', async () => {
    const t = montar()
    await pasar()
    t.ctl.editar({ descripcion: 'inútil' })
    await pasar(400) // ya hay borrador
    expect(t.almacen.borrador).not.toBeNull()
    const borrar = vi.fn(async () => undefined)
    const r = await t.ctl.borrar(borrar)
    expect(r.ok).toBe(true)
    expect(borrar).toHaveBeenCalled()
    expect(t.api.actualizarIdea).not.toHaveBeenCalled()
    expect(t.almacen.borrador).toBeNull()
    expect(t.deps.alBorrar).toHaveBeenCalledWith(1, false)
    expect(t.ctl.leer().fase).toBe('cerrado')
    await pasar(5000)
    expect(t.api.actualizarIdea).not.toHaveBeenCalled()
  })

  it('Borrar espera a un PUT en vuelo antes de borrar', async () => {
    const t = montar()
    await pasar()
    const lento = diferido<Idea>()
    t.api.actualizarIdea.mockImplementationOnce(() => lento.promesa)
    t.ctl.editar({ descripcion: 'x' })
    await pasar(1000)
    const orden: string[] = []
    const r = t.ctl.borrar(async () => {
      orden.push('DELETE')
    })
    await pasar()
    expect(orden).toEqual([])
    lento.resolver({ ...t.servidor.idea, descripcion: 'x' })
    await r
    expect(orden).toEqual(['DELETE'])
  })

  it('si Borrar falla, se reanuda el guardado normal', async () => {
    const t = montar()
    await pasar()
    const r = await t.ctl.borrar(async () => {
      throw new ApiError(0, 'sin red')
    })
    expect(r.ok).toBe(false)
    t.ctl.editar({ descripcion: 'sigo' })
    await pasar(1000)
    expect(t.cuerpos()).toHaveLength(1)
  })
})

describe('Autoguardado: verificación con el servidor (datos viejos)', () => {
  it('con la idea en caché se escribe al instante, pero no sale ningún PUT hasta el GET fresco', async () => {
    const t = montar()
    const get = diferido<Idea>()
    t.api.getIdea.mockReset()
    t.api.getIdea.mockImplementationOnce(() => get.promesa)
    const c = new Autoguardado(1, { ...t.deps, ideaInicial: { ...t.servidor.idea } })
    c.conectar()
    expect(c.leer().fase).toBe('verificando')
    c.editar({ descripcion: 'escrito antes del GET' })
    await pasar(5000)
    expect(t.api.actualizarIdea).not.toHaveBeenCalled()
    expect(t.almacen.borrador?.local.descripcion).toBe('escrito antes del GET')
    get.resolver({ ...t.servidor.idea })
    await pasar(1000)
    expect(t.api.actualizarIdea).toHaveBeenCalledTimes(1)
    expect(c.leer().fase).toBe('limpio')
  })

  it('sin caché: «cargando» hasta el GET, y la hoja queda con lo que contestó el servidor', async () => {
    const t = montar({ inicial: null })
    expect(t.ctl.leer().fase).toBe('cargando')
    expect(t.ctl.leer().local).toBeNull()
    await pasar()
    expect(t.ctl.leer().fase).toBe('limpio')
    expect(local(t).descripcion).toBe('hola')
  })

  it('el GET fresco con cambios ajenos y sin ediciones propias reemplaza lo que se ve', async () => {
    const t = montar({ inicial: idea({ id: 1, titulo: 'Idea', descripcion: 'vieja' }), servidor: { descripcion: 'nueva desde el PC' } })
    await pasar()
    expect(local(t).descripcion).toBe('nueva desde el PC')
    expect(t.deps.alActualizar).toHaveBeenCalled()
    expect(t.api.actualizarIdea).not.toHaveBeenCalled()
  })

  it('A4: falla el GET inicial con la idea en caché: se escribe al borrador, no sale ningún PUT y se avisa; «Reintentar» repite el GET primero', async () => {
    const t = montar()
    t.api.getIdea.mockReset()
    t.api.getIdea.mockRejectedValueOnce(new ApiError(0, 'sin conexión'))
    const c = new Autoguardado(1, { ...t.deps, ideaInicial: { ...t.servidor.idea } })
    c.conectar()
    await pasar()
    expect(c.leer().fase).toBe('limpio') // nada que guardar: no se muestra error
    c.editar({ descripcion: 'sin GET' })
    await pasar(3000)
    expect(t.api.actualizarIdea).not.toHaveBeenCalled()
    expect(c.leer().fase).toBe('error')
    expect(t.almacen.borrador?.local.descripcion).toBe('sin GET')

    t.api.getIdea.mockResolvedValueOnce({ ...t.servidor.idea })
    await c.reintentar()
    expect(t.api.getIdea).toHaveBeenCalledTimes(2) // primero el GET...
    expect(t.api.actualizarIdea).toHaveBeenCalledTimes(1) // ...y después el PUT
    expect(c.leer().fase).toBe('limpio')
  })

  it('A4: sin caché, un fallo del GET es «errorCarga» (nunca «no existe»); un 404 sí es «no existe»', async () => {
    const t = montar({ inicial: null })
    t.api.getIdea.mockReset()
    t.api.getIdea.mockRejectedValueOnce(new ApiError(503, 'Error del servidor (503)'))
    const c = new Autoguardado(1, { ...t.deps, ideaInicial: null })
    c.conectar()
    await pasar()
    expect(c.leer().fase).toBe('errorCarga')
    t.api.getIdea.mockResolvedValueOnce({ ...t.servidor.idea })
    await c.reintentar()
    expect(c.leer().fase).toBe('limpio')

    const t2 = montar({ inicial: null })
    t2.api.getIdea.mockReset()
    t2.api.getIdea.mockRejectedValueOnce(new ApiError(404, 'No existe'))
    const c2 = new Autoguardado(1, { ...t2.deps, ideaInicial: null })
    c2.conectar()
    await pasar()
    expect(c2.leer().fase).toBe('noExiste')
  })
})

describe('Autoguardado: borrador local', () => {
  const borradorDe = (servidor: Idea, cambios: Partial<CamposIdea>): Borrador => ({
    v: 1,
    base: camposDe(servidor),
    local: { ...camposDe(servidor), ...cambios },
    guardadoEn: '2026-12-21T09:00:00Z',
  })

  it('recupera el borrador cuando el servidor no cambió: se guarda solo y el borrador se borra al confirmarse', async () => {
    const servidor = idea({ id: 1, titulo: 'Idea', descripcion: 'hola' })
    const t = montar({ borrador: borradorDe(servidor, { descripcion: 'recuperada' }) })
    expect(local(t).descripcion).toBe('recuperada') // se ve de inmediato
    await pasar(1000)
    expect(t.cuerpos()).toEqual([{ titulo: 'Idea', descripcion: 'recuperada', proyectoId: null, objetivoId: null, conclusion: null }])
    await pasar()
    expect(t.almacen.borrador).toBeNull()
    expect(t.ctl.leer().fase).toBe('limpio')
  })

  it('con el servidor cambiado en OTRO campo, se fusiona sin preguntar', async () => {
    const original = idea({ id: 1, titulo: 'Idea', descripcion: 'hola' })
    const t = montar({ borrador: borradorDe(original, { descripcion: 'mía' }), servidor: { titulo: 'Título nuevo (PC)' } })
    await pasar(1000)
    expect(t.ctl.leer().conflicto).toBeNull()
    expect(t.cuerpos()[0]).toMatchObject({ titulo: 'Título nuevo (PC)', descripcion: 'mía' })
  })

  it('con el MISMO campo cambiado en los dos lados hay conflicto: no sale nada hasta que se elige', async () => {
    const original = idea({ id: 1, titulo: 'Idea', descripcion: 'hola' })
    const t = montar({ borrador: borradorDe(original, { descripcion: 'la mía' }), servidor: { descripcion: 'la del PC' } })
    await pasar(5000)
    expect(t.ctl.leer().fase).toBe('conflicto')
    expect(t.ctl.leer().conflicto?.campos).toEqual(['descripcion'])
    expect(t.ctl.leer().conflicto?.servidor.descripcion).toBe('la del PC')
    expect(t.api.actualizarIdea).not.toHaveBeenCalled()
    expect(t.almacen.borrador?.local.descripcion).toBe('la mía')
    t.ctl.editar({ descripcion: 'ignorado' }) // de solo lectura mientras se decide
    expect(local(t).descripcion).toBe('la mía')
  })

  it('conflicto → «Quedarme con lo mío» guarda lo escrito', async () => {
    const original = idea({ id: 1, titulo: 'Idea', descripcion: 'hola' })
    const t = montar({ borrador: borradorDe(original, { descripcion: 'la mía' }), servidor: { descripcion: 'la del PC' } })
    await pasar()
    t.ctl.resolverConflicto('mias')
    await pasar()
    expect(t.cuerpos()[0]?.descripcion).toBe('la mía')
    expect(t.almacen.borrador).toBeNull()
  })

  it('conflicto → «Usar la del servidor» descarta lo escrito en ese campo y no envía nada', async () => {
    const original = idea({ id: 1, titulo: 'Idea', descripcion: 'hola' })
    const t = montar({ borrador: borradorDe(original, { descripcion: 'la mía' }), servidor: { descripcion: 'la del PC' } })
    await pasar()
    t.ctl.resolverConflicto('servidor')
    await pasar(3000)
    expect(local(t).descripcion).toBe('la del PC')
    expect(t.api.actualizarIdea).not.toHaveBeenCalled()
    expect(t.almacen.borrador).toBeNull()
    expect(t.ctl.leer().fase).toBe('limpio')
  })

  it('si el borrador local no se puede escribir (localStorage lleno) se avisa y el guardado sigue', async () => {
    const t = montar()
    ;(t.deps.escribirBorrador as ReturnType<typeof vi.fn>).mockReturnValue(false)
    await pasar()
    t.ctl.editar({ descripcion: 'x' })
    await pasar(400)
    expect(t.ctl.leer().sinCopia).toBe(true)
    await pasar(1000)
    expect(t.cuerpos()).toHaveLength(1)
    expect(t.ctl.leer().sinCopia).toBe(false)
  })

  it('el borrador se escribe con una espera corta al teclear, no en cada tecla', async () => {
    const t = montar()
    await pasar()
    t.ctl.editar({ descripcion: 'a' })
    t.ctl.editar({ descripcion: 'ab' })
    t.ctl.editar({ descripcion: 'abc' })
    expect(t.deps.escribirBorrador).not.toHaveBeenCalled()
    await pasar(300)
    expect(t.deps.escribirBorrador).toHaveBeenCalledTimes(1)
  })
})

describe('Autoguardado: volver a primer plano (A3)', () => {
  it('con todo guardado, pide la versión fresca y reemplaza lo que se ve', async () => {
    const t = montar()
    await pasar()
    t.servidor.idea = { ...t.servidor.idea, descripcion: 'cambió en el celular' }
    t.ctl.refrescarAlVolver()
    await pasar()
    expect(local(t).descripcion).toBe('cambió en el celular')
  })

  it('si escribo mientras viaja el GET, la respuesta pasa por la fusión y no reemplaza mi texto', async () => {
    const t = montar()
    await pasar()
    const get = diferido<Idea>()
    t.api.getIdea.mockImplementationOnce(() => get.promesa)
    t.ctl.refrescarAlVolver()
    t.ctl.editar({ descripcion: 'lo que escribo' })
    get.resolver({ ...t.servidor.idea, titulo: 'Título desde el PC' })
    await pasar()
    expect(local(t).descripcion).toBe('lo que escribo')
    expect(local(t).titulo).toBe('Título desde el PC')
    expect(t.ctl.leer().conflicto).toBeNull()
  })

  it('C1(c): al volver a primer plano y escribir con el GET lento, ningún PUT sale antes del GET y no se pierde el cambio ajeno', async () => {
    const t = montar()
    await pasar()
    const get = diferido<Idea>()
    t.api.getIdea.mockImplementationOnce(() => get.promesa)
    t.ctl.refrescarAlVolver()
    t.ctl.editar({ descripcion: 'lo que escribo al volver' })
    await pasar(3000) // mucho más que la espera del autoguardado: el GET sigue sin llegar
    expect(t.cuerpos()).toHaveLength(0)
    expect(t.deps.escribirBorrador).toHaveBeenCalled() // lo escrito va al borrador
    // Mientras tanto, el otro dispositivo cambió el título.
    t.servidor.idea = { ...t.servidor.idea, titulo: 'Título desde el PC' }
    get.resolver({ ...t.servidor.idea })
    await pasar()
    expect(t.ctl.leer().conflicto).toBeNull()
    await pasar(1000)
    expect(t.cuerpos()).toEqual([expect.objectContaining({ titulo: 'Título desde el PC', descripcion: 'lo que escribo al volver' })])
  })

  it('si al volver hay una escritura en vuelo, el GET espera a que termine y va después', async () => {
    const t = montar()
    await pasar()
    const put = diferido<Idea>()
    t.api.actualizarIdea.mockImplementationOnce(() => put.promesa)
    t.ctl.editar({ descripcion: 'uno' })
    await pasar(1000)
    expect(t.api.actualizarIdea).toHaveBeenCalledTimes(1)
    const gets = t.api.getIdea.mock.calls.length
    t.ctl.refrescarAlVolver()
    await pasar()
    expect(t.api.getIdea).toHaveBeenCalledTimes(gets) // todavía no: la escritura sigue volando
    put.resolver({ ...t.servidor.idea, descripcion: 'uno' })
    await pasar()
    expect(t.api.getIdea).toHaveBeenCalledTimes(gets + 1)
  })

  it('un 404 al volver (se borró en otro dispositivo) pasa a «no existe»', async () => {
    const t = montar()
    await pasar()
    t.api.getIdea.mockRejectedValueOnce(new ApiError(404, 'No existe'))
    t.ctl.refrescarAlVolver()
    await pasar()
    expect(t.ctl.leer().fase).toBe('noExiste')
  })

  it('un fallo de red al volver no molesta: se sigue con lo que se ve', async () => {
    const t = montar()
    await pasar()
    t.api.getIdea.mockRejectedValueOnce(new ApiError(0, 'sin red'))
    t.ctl.refrescarAlVolver()
    await pasar()
    expect(t.ctl.leer().fase).toBe('limpio')
  })
})

describe('Autoguardado: tras un fallo o al volver, ningún PUT sin un GET fresco (C1)', () => {
  const sinRed = () => new ApiError(0, 'sin conexión')

  it('(a) fallo de red, cambio ajeno en el MISMO campo, vuelve la red: conflicto y ningún PUT', async () => {
    const t = montar()
    await pasar()
    t.api.actualizarIdea.mockRejectedValueOnce(sinRed())
    t.ctl.editar({ descripcion: 'mía' })
    await pasar(1000)
    expect(t.ctl.leer().fase).toBe('error')
    t.servidor.idea = { ...t.servidor.idea, descripcion: 'ajena' }
    t.ctl.alReconectar()
    await pasar()
    expect(t.ctl.leer().fase).toBe('conflicto')
    expect(t.ctl.leer().conflicto?.campos).toEqual(['descripcion'])
    await pasar(5000)
    expect(t.api.actualizarIdea).toHaveBeenCalledTimes(1) // solo el que falló
    expect(t.servidor.idea.descripcion).toBe('ajena')
  })

  it('(b) lo mismo en OTRO campo: se fusiona y el PUT lleva los dos cambios', async () => {
    const t = montar()
    await pasar()
    t.api.actualizarIdea.mockRejectedValueOnce(sinRed())
    t.ctl.editar({ descripcion: 'mía' })
    await pasar(1000)
    t.servidor.idea = { ...t.servidor.idea, titulo: 'Título ajeno' }
    t.ctl.alReconectar()
    await pasar(100)
    expect(t.ctl.leer().conflicto).toBeNull()
    expect(t.cuerpos().at(-1)).toEqual(expect.objectContaining({ titulo: 'Título ajeno', descripcion: 'mía' }))
    expect(t.servidor.idea).toEqual(expect.objectContaining({ titulo: 'Título ajeno', descripcion: 'mía' }))
    expect(t.ctl.leer().fase).toBe('limpio')
  })

  it('el botón Reintentar y la tecla siguiente también hacen el GET antes del PUT', async () => {
    const t = montar()
    await pasar()
    t.api.actualizarIdea.mockRejectedValueOnce(new ApiError(503, 'Error del servidor'))
    t.ctl.editar({ descripcion: 'mía' })
    await pasar(1000)
    t.servidor.idea = { ...t.servidor.idea, descripcion: 'ajena' }
    await t.ctl.reintentar()
    expect(t.ctl.leer().fase).toBe('conflicto')
    expect(t.api.actualizarIdea).toHaveBeenCalledTimes(1)

    const u = montar()
    await pasar()
    u.api.actualizarIdea.mockRejectedValueOnce(sinRed())
    u.ctl.editar({ descripcion: 'mía' })
    await pasar(1000)
    u.servidor.idea = { ...u.servidor.idea, descripcion: 'ajena' }
    u.ctl.editar({ descripcion: 'mía y más' })
    await pasar(3000)
    expect(u.ctl.leer().fase).toBe('conflicto')
    expect(u.api.actualizarIdea).toHaveBeenCalledTimes(1)
  })

  it('vaciar y el desmontaje tampoco saltan el GET', async () => {
    const t = montar()
    await pasar()
    t.api.actualizarIdea.mockRejectedValueOnce(sinRed())
    t.ctl.editar({ descripcion: 'mía' })
    await pasar(1000)
    t.servidor.idea = { ...t.servidor.idea, descripcion: 'ajena' }
    const ok = await t.ctl.vaciar()
    expect(ok).toBe(false)
    expect(t.ctl.leer().fase).toBe('conflicto')
    expect(t.api.actualizarIdea).toHaveBeenCalledTimes(1)

    const u = montar()
    await pasar()
    u.api.actualizarIdea.mockRejectedValueOnce(sinRed())
    u.ctl.editar({ descripcion: 'mía' })
    await pasar(1000)
    u.servidor.idea = { ...u.servidor.idea, descripcion: 'ajena' }
    u.desconectar()
    await pasar(100)
    expect(u.api.actualizarIdea).toHaveBeenCalledTimes(1)
    expect(u.servidor.idea.descripcion).toBe('ajena')
    expect(u.almacen.borrador?.local.descripcion).toBe('mía') // queda en el borrador
  })

  it('si el GET falla al volver y no hay cambios, sigue en silencio; con cambios dice «No se guardó»', async () => {
    const t = montar()
    await pasar()
    t.api.getIdea.mockRejectedValueOnce(sinRed())
    t.ctl.refrescarAlVolver()
    await pasar()
    expect(t.ctl.leer().fase).toBe('limpio')

    const u = montar()
    await pasar()
    u.api.getIdea.mockRejectedValueOnce(sinRed())
    u.ctl.refrescarAlVolver()
    u.ctl.editar({ descripcion: 'cambio' })
    await pasar(3000)
    expect(u.ctl.leer().fase).toBe('error')
    expect(u.api.actualizarIdea).not.toHaveBeenCalled()
    await u.ctl.reintentar() // repite el GET primero y después guarda
    expect(u.api.actualizarIdea).toHaveBeenCalledTimes(1)
    expect(u.ctl.leer().fase).toBe('limpio')
  })

  it('(d) un PUT que llegó al servidor pero perdió su respuesta, con texto nuevo encima: sin conflicto, se guarda lo último', async () => {
    const t = montar()
    await pasar()
    t.api.actualizarIdea.mockImplementationOnce(async (_id, r) => {
      t.servidor.idea = { ...t.servidor.idea, descripcion: r.descripcion ?? '' } // se aplicó...
      throw sinRed() // ...pero la respuesta se perdió
    })
    t.ctl.editar({ descripcion: 'primera' })
    await pasar(1000)
    expect(t.ctl.leer().fase).toBe('error')
    t.ctl.editar({ descripcion: 'primera y segunda' })
    await pasar(3000)
    expect(t.ctl.leer().conflicto).toBeNull()
    expect(t.servidor.idea.descripcion).toBe('primera y segunda')
    expect(t.ctl.leer().fase).toBe('limpio')
  })

  it('(e) lo mismo tras recargar: el borrador recuerda lo enviado y no hay conflicto falso', async () => {
    const t = montar()
    await pasar()
    t.api.actualizarIdea.mockImplementationOnce(async (_id, r) => {
      t.servidor.idea = { ...t.servidor.idea, descripcion: r.descripcion ?? '' }
      throw sinRed()
    })
    t.ctl.editar({ descripcion: 'primera' })
    await pasar(1000)
    t.api.getIdea.mockRejectedValue(sinRed()) // sigue sin red: no hay GET, y el borrador debe recordar lo enviado
    t.ctl.editar({ descripcion: 'primera y segunda' })
    await pasar(300) // se escribe el borrador; la página se cierra aquí (sin GET todavía)
    const borrador = t.almacen.borrador
    expect(borrador?.enviado?.descripcion).toBe('primera')
    // «Recarga»: otro controlador con el borrador y lo que ya hay en el servidor.
    olvidarAutoguardados()
    const r = montar({ borrador, servidor: { descripcion: 'primera' } })
    await pasar(100)
    expect(r.ctl.leer().conflicto).toBeNull()
    await pasar(1000)
    expect(r.servidor.idea.descripcion).toBe('primera y segunda')
  })

  it('si el PUT nunca llegó (el servidor sigue igual), se guarda lo escrito sin conflicto', async () => {
    const t = montar()
    await pasar()
    t.api.actualizarIdea.mockRejectedValueOnce(sinRed())
    t.ctl.editar({ descripcion: 'mía' })
    await pasar(1000)
    t.ctl.alReconectar()
    await pasar(100)
    expect(t.ctl.leer().conflicto).toBeNull()
    expect(t.servidor.idea.descripcion).toBe('mía')
  })
})

describe('Autoguardado: hoja quieta más de 30 s (B0)', () => {
  it('otro campo cambió en otro dispositivo: un GET, se conservan los dos cambios', async () => {
    const t = montar()
    await pasar()
    const gets = t.api.getIdea.mock.calls.length
    await pasar(31_000)
    t.servidor.idea = { ...t.servidor.idea, titulo: 'Título desde el celular' }
    t.ctl.editar({ descripcion: 'sigo en el PC' })
    await pasar(3000)
    expect(t.api.getIdea).toHaveBeenCalledTimes(gets + 1)
    expect(t.ctl.leer().conflicto).toBeNull()
    expect(t.cuerpos()).toEqual([expect.objectContaining({ titulo: 'Título desde el celular', descripcion: 'sigo en el PC' })])
  })

  it('el mismo campo cambió en otro dispositivo: conflicto y ningún PUT', async () => {
    const t = montar()
    await pasar()
    await pasar(31_000)
    t.servidor.idea = { ...t.servidor.idea, descripcion: 'desde el celular' }
    t.ctl.editar({ descripcion: 'desde el PC' })
    await pasar(3000)
    expect(t.ctl.leer().fase).toBe('conflicto')
    expect(t.cuerpos()).toHaveLength(0)
  })

  it('escribiendo de corrido no hay un GET por guardado', async () => {
    const t = montar()
    await pasar()
    const gets = t.api.getIdea.mock.calls.length
    await pasar(31_000)
    for (let i = 0; i < 30; i++) {
      t.ctl.editar({ descripcion: `texto ${i}` })
      await pasar(1500)
    }
    expect(t.cuerpos().length).toBeGreaterThan(5)
    expect(t.api.getIdea).toHaveBeenCalledTimes(gets + 1) // solo el de la primera tecla tras la pausa
  })

  it('a los 29 s no pide nada', async () => {
    const t = montar()
    await pasar()
    const gets = t.api.getIdea.mock.calls.length
    await pasar(29_000)
    t.ctl.editar({ descripcion: 'rápido' })
    await pasar(3000)
    expect(t.api.getIdea).toHaveBeenCalledTimes(gets)
    expect(t.cuerpos()).toHaveLength(1)
  })

  it('«online» sin errores también pide un GET antes del próximo PUT', async () => {
    const t = montar()
    await pasar()
    const gets = t.api.getIdea.mock.calls.length
    t.ctl.alReconectar()
    await pasar()
    expect(t.api.getIdea).toHaveBeenCalledTimes(gets + 1)
    t.servidor.idea = { ...t.servidor.idea, titulo: 'Cambió afuera' }
    t.ctl.alReconectar()
    t.ctl.editar({ descripcion: 'mío' })
    await pasar(3000)
    expect(t.cuerpos()).toEqual([expect.objectContaining({ titulo: 'Cambió afuera', descripcion: 'mío' })])
  })
})

// --- Idea nueva (B1) ----------------------------------------------------------------------------------

function montarNueva({ borrador = null }: { borrador?: Borrador | null } = {}) {
  const almacen = { borrador }
  const api = {
    getIdea: vi.fn(async (): Promise<Idea> => idea()),
    actualizarIdea: vi.fn(async (id: number, r: IdeaRequest): Promise<Idea> => idea({ ...r, id, descripcion: r.descripcion ?? '' })),
    crearIdea: vi.fn(async (r: IdeaRequest): Promise<Idea> => idea({ ...r, id: 77 })),
  }
  const deps: Dependencias = {
    api,
    ideaInicial: null,
    leerBorrador: () => almacen.borrador,
    escribirBorrador: vi.fn((b: CamposIdea, l: CamposIdea, enviado: CamposIdea | null = null) => {
      almacen.borrador = { v: 1, base: b, local: l, ...(enviado ? { enviado } : {}), guardadoEn: '2026-12-21T10:00:00Z' }
      return true
    }),
    borrarBorrador: vi.fn(() => {
      almacen.borrador = null
    }),
    alGuardar: vi.fn(),
    alActualizar: vi.fn(),
    alBorrar: vi.fn(),
    alCreada: vi.fn(),
  }
  const ctl = crearAutoguardadoNuevo(1, 'tok', deps)
  const desconectar = ctl.conectar()
  return { ctl, desconectar, api, deps, almacen }
}

describe('Autoguardado: idea nueva', () => {
  it('empieza vacía, sin GET, y una hoja vacía no deja borrador ni crea nada al salir', async () => {
    const t = montarNueva()
    await pasar()
    expect(t.ctl.leer().fase).toBe('nueva')
    expect(t.ctl.id).toBeNull()
    t.desconectar()
    await pasar(3000)
    expect(t.api.getIdea).not.toHaveBeenCalled()
    expect(t.api.crearIdea).not.toHaveBeenCalled()
    expect(t.almacen.borrador).toBeNull()
    expect(nuevaEnMarcha(1, 'tok')).toBe(false)
  })

  it('un solo POST aunque se siga escribiendo durante él; lo que sigue sale por PUT con lo último', async () => {
    const t = montarNueva()
    const post = diferido<Idea>()
    t.api.crearIdea.mockImplementationOnce(() => post.promesa)
    t.ctl.editar({ titulo: 'Hola' })
    await pasar(1000)
    expect(t.api.crearIdea).toHaveBeenCalledTimes(1)
    expect(t.ctl.leer().fase).toBe('guardando')
    t.ctl.editar({ descripcion: 'a' })
    await pasar(1500)
    t.ctl.editar({ descripcion: 'ab' })
    await pasar(1500)
    expect(t.api.crearIdea).toHaveBeenCalledTimes(1) // sigue sin respuesta: nunca un segundo POST
    expect(t.api.actualizarIdea).not.toHaveBeenCalled()
    post.resolver(idea({ id: 77, titulo: 'Hola' }))
    await pasar()
    expect(t.ctl.id).toBe(77)
    expect(t.api.crearIdea).toHaveBeenCalledTimes(1)
    expect(t.api.actualizarIdea).toHaveBeenCalledTimes(1)
    expect(t.api.actualizarIdea).toHaveBeenCalledWith(77, expect.objectContaining({ titulo: 'Hola', descripcion: 'ab' }))
    expect(t.deps.alCreada).toHaveBeenCalledTimes(1)
    expect(t.api.getIdea).not.toHaveBeenCalled()
    expect(controladorVivo(1, 77)).toBe(t.ctl) // las acciones de la lista lo encuentran por su id
    expect(nuevaEnMarcha(1, 'tok')).toBe(false)
  })

  it('con descripción y sin título no sale el POST y avisa; al ponerle título, sale', async () => {
    const t = montarNueva()
    t.ctl.editar({ descripcion: 'Una idea sin nombre' })
    await pasar(5000)
    expect(t.ctl.leer().fase).toBe('sinTitulo')
    expect(t.api.crearIdea).not.toHaveBeenCalled()
    t.ctl.editar({ titulo: 'Con nombre' })
    await pasar(1000)
    expect(t.api.crearIdea).toHaveBeenCalledWith({ titulo: 'Con nombre', descripcion: 'Una idea sin nombre', proyectoId: null, objetivoId: null, conclusion: null })
  })

  it('al irse la pantalla con descripción y sin título, crea con el título derivado', async () => {
    const t = montarNueva()
    t.ctl.editar({ descripcion: '\n  Primera línea con texto\nsegunda' })
    t.desconectar()
    await pasar()
    expect(t.api.crearIdea).toHaveBeenCalledTimes(1)
    expect(t.api.crearIdea).toHaveBeenCalledWith(expect.objectContaining({ titulo: 'Primera línea con texto' }))
  })

  it('a segundo plano no se crea con un título derivado (solo el borrador)', async () => {
    const t = montarNueva()
    t.ctl.editar({ descripcion: 'solo texto' })
    t.ctl.alOcultarse()
    await pasar(100)
    expect(t.api.crearIdea).not.toHaveBeenCalled()
    expect(t.almacen.borrador?.local.descripcion).toBe('solo texto')
  })

  it('un fallo de red deja el texto «en el dispositivo»; «Reintentar» y «online» vuelven a crear sin pedir un GET', async () => {
    const t = montarNueva()
    t.api.crearIdea.mockRejectedValueOnce(new ApiError(0, 'sin red'))
    t.ctl.editar({ titulo: 'Idea' })
    await pasar(1000)
    // S1b: con la copia local escrita no es «No se guardó»: se enviará sola.
    expect(t.ctl.leer().fase).toBe('enDispositivo')
    expect(t.ctl.leer().local?.titulo).toBe('Idea')
    expect(t.almacen.borrador?.local.titulo).toBe('Idea')
    t.api.crearIdea.mockRejectedValueOnce(new ApiError(503, 'caído'))
    void t.ctl.reintentar()
    await pasar()
    expect(t.api.crearIdea).toHaveBeenCalledTimes(2)
    expect(t.ctl.leer().fase).toBe('enDispositivo')
    t.ctl.alReconectar()
    await pasar()
    expect(t.api.crearIdea).toHaveBeenCalledTimes(3)
    expect(t.ctl.id).toBe(77)
    expect(t.api.getIdea).not.toHaveBeenCalled()
  })

  it('un 401 deja «sesión perdida» y el borrador', async () => {
    const t = montarNueva()
    t.api.crearIdea.mockRejectedValueOnce(new ApiError(401, 'no'))
    t.ctl.editar({ titulo: 'Idea' })
    await pasar(1000)
    expect(t.ctl.leer().fase).toBe('sesionPerdida')
    t.ctl.editar({ titulo: 'Idea 2' })
    await pasar(3000)
    expect(t.api.crearIdea).toHaveBeenCalledTimes(1)
    expect(t.almacen.borrador).not.toBeNull()
  })

  it('A1: salir con el POST en vuelo deja el controlador en marcha (su borrador no se ofrece); si falla, se libera', async () => {
    const t = montarNueva()
    const post = diferido<Idea>()
    t.api.crearIdea.mockImplementationOnce(() => post.promesa)
    t.ctl.editar({ titulo: 'Idea', descripcion: 'x' })
    t.desconectar()
    await pasar()
    expect(t.api.crearIdea).toHaveBeenCalledTimes(1)
    expect(nuevaEnMarcha(1, 'tok')).toBe(true)
    post.rechazar(new ApiError(0, 'sin red'))
    await pasar()
    expect(nuevaEnMarcha(1, 'tok')).toBe(false)
    expect(t.almacen.borrador?.local.titulo).toBe('Idea') // el borrador queda y se ofrece al volver
  })

  it('A1: si el POST de una hoja ya cerrada sale bien, el borrador desaparece y la idea queda registrada con su id', async () => {
    const t = montarNueva()
    const post = diferido<Idea>()
    t.api.crearIdea.mockImplementationOnce(() => post.promesa)
    t.ctl.editar({ titulo: 'Idea' })
    t.desconectar()
    await pasar()
    post.resolver(idea({ id: 90, titulo: 'Idea' }))
    await pasar()
    expect(nuevaEnMarcha(1, 'tok')).toBe(false)
    expect(t.deps.alGuardar).toHaveBeenCalledWith(expect.objectContaining({ id: 90 }), true) // sin pantalla: la lista se refresca
    expect(t.almacen.borrador).toBeNull()
  })

  it('«Salir» (vaciar) crea la idea con lo que haya', async () => {
    const t = montarNueva()
    t.ctl.editar({ descripcion: 'borrador de algo' })
    const ok = await t.ctl.vaciar()
    expect(ok).toBe(true)
    expect(t.api.crearIdea).toHaveBeenCalledTimes(1)
  })
})
