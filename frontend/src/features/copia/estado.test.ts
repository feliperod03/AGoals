import { QueryObserver, type QueryClient } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/client'
import { crearQueryClient } from '@/app/queryClient'
import { suscribirConexion } from '@/features/sesion/conexion'
import { sesionSinConfirmar } from '@/features/sesion/useSesion'
import { USUARIO_PRUEBA } from '@/test/sesion'
import { datosMasViejos, enCopia, errorVisible, marcarFrescura, MENSAJE_COPIA, MENSAJE_NO_ESTA, momentoDeFrescura } from './estado'

const observadores: (() => void)[] = []
afterEach(() => {
  while (observadores.length) observadores.pop()?.()
})

/** Deja una consulta ACTIVA (con un observador) sin pedir nada al servidor. */
function aLaVista(qc: QueryClient, clave: unknown[], datos: unknown, en: number) {
  qc.setQueryData(clave, datos, { updatedAt: en })
  const obs = new QueryObserver(qc, { queryKey: clave, queryFn: () => new Promise(() => undefined), staleTime: Infinity })
  observadores.push(obs.subscribe(() => undefined))
}

function confirmada(qc: QueryClient, momento: number) {
  qc.setQueryData(['sesion'], USUARIO_PRUEBA)
  marcarFrescura(qc, momento)
}

describe('enCopia', () => {
  it('sin sesión es false; con la sesión sin confirmar, true', () => {
    const qc = crearQueryClient()
    expect(enCopia(qc)).toBe(false)
    qc.setQueryData(['sesion'], sesionSinConfirmar(USUARIO_PRUEBA))
    expect(enCopia(qc)).toBe(true)
  })

  it('confirmada: sin conexión true; al volver, false si lo que se ve es posterior al momento', () => {
    const qc = crearQueryClient()
    confirmada(qc, 1000)
    aLaVista(qc, ['tareas', 'todas'], [], 2000)
    expect(enCopia(qc)).toBe(false)
    observadores.push(suscribirConexion(() => undefined)) // la conexión escucha `online`/`offline` desde la primera suscripción
    window.dispatchEvent(new Event('offline'))
    expect(enCopia(qc)).toBe(true)
    window.dispatchEvent(new Event('online'))
    expect(enCopia(qc)).toBe(false)
  })

  it('una consulta a la vista con datos anteriores al momento (la copia hidratada) la deja en copia hasta refrescarse', () => {
    const qc = crearQueryClient()
    confirmada(qc, 5000)
    aLaVista(qc, ['ideas'], [], 1000)
    expect(enCopia(qc)).toBe(true)
    qc.setQueryData(['ideas'], [], { updatedAt: 6000 })
    expect(enCopia(qc)).toBe(false)
    // Vuelve la conexión: el momento sube y lo de antes vuelve a ser copia.
    marcarFrescura(qc, 7000)
    expect(enCopia(qc)).toBe(true)
  })

  it('marcarFrescura: solo sube, salvo con `aunqueMenor` (vuelta de la conexión con el reloj atrasado)', () => {
    const qc = crearQueryClient()
    marcarFrescura(qc, 5000)
    marcarFrescura(qc, 3000)
    expect(momentoDeFrescura(qc)).toBe(5000)
    marcarFrescura(qc, 3000, { aunqueMenor: true })
    expect(momentoDeFrescura(qc)).toBe(3000)
  })

  it('una consulta vieja SIN pantalla no cuenta', () => {
    const qc = crearQueryClient()
    confirmada(qc, 5000)
    qc.setQueryData(['proyectos'], [], { updatedAt: 1000 })
    expect(enCopia(qc)).toBe(false)
  })

  it('un 4xx después del momento cuenta como fresca (el servidor respondió); un 0 o un 5xx no', () => {
    const qc = crearQueryClient()
    confirmada(qc, 5000)
    aLaVista(qc, ['tareas', 77], { id: 77, titulo: 'x' }, 1000)
    const query = qc.getQueryCache().find({ queryKey: ['tareas', 77] })!
    query.setState({ status: 'error', error: new ApiError(404, 'No existe'), errorUpdatedAt: 6000 })
    expect(enCopia(qc)).toBe(false)
    query.setState({ status: 'error', error: new ApiError(404, 'No existe'), errorUpdatedAt: 4000 })
    expect(enCopia(qc)).toBe(true)
    query.setState({ status: 'error', error: new ApiError(503, 'Caído'), errorUpdatedAt: 6000 })
    expect(enCopia(qc)).toBe(true)
    query.setState({ status: 'error', error: new ApiError(0, 'Sin red'), errorUpdatedAt: 6000 })
    expect(enCopia(qc)).toBe(true)
  })

  it('datosMasViejos: el dataUpdatedAt más viejo de lo que se ve (sin la sesión)', () => {
    const qc = crearQueryClient()
    confirmada(qc, 0)
    aLaVista(qc, ['tareas', 'todas'], [], 3000)
    aLaVista(qc, ['ideas'], [], 2000)
    qc.setQueryData(['proyectos'], [], { updatedAt: 1000 }) // sin pantalla
    expect(datosMasViejos(qc)).toBe(2000)
  })
})

describe('el guard de mutaciones (MutationCache)', () => {
  it('en copia ninguna mutación sale: error con el mensaje, por onError y onSettled; login y salir exentos', async () => {
    const qc = crearQueryClient()
    qc.setQueryData(['sesion'], sesionSinConfirmar(USUARIO_PRUEBA))
    const mutationFn = vi.fn().mockResolvedValue('ok')
    const onError = vi.fn()
    const onSettled = vi.fn()
    const mutacion = qc.getMutationCache().build(qc, { mutationFn, onError, onSettled })
    await expect(mutacion.execute(undefined)).rejects.toEqual(new ApiError(0, MENSAJE_COPIA))
    expect(mutationFn).not.toHaveBeenCalled()
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onSettled).toHaveBeenCalledTimes(1)

    const libre = qc.getMutationCache().build(qc, { mutationFn, meta: { libreEnCopia: true } })
    await expect(libre.execute(undefined)).resolves.toBe('ok')
    expect(mutationFn).toHaveBeenCalledTimes(1)
  })

  it('fuera de copia la mutación sale', async () => {
    const qc = crearQueryClient()
    confirmada(qc, 0)
    const mutationFn = vi.fn().mockResolvedValue('ok')
    await expect(qc.getMutationCache().build(qc, { mutationFn }).execute(undefined)).resolves.toBe('ok')
  })
})

describe('errorVisible', () => {
  const sinRed = new ApiError(0, 'Sin red')
  it('con datos y status 0: nada (lo dice la franja)', () => {
    expect(errorVisible({ data: [], error: sinRed })).toBeNull()
  })
  it('sin datos y status 0: que no está en este dispositivo', () => {
    expect(errorVisible({ data: undefined, error: sinRed })?.message).toBe(MENSAJE_NO_ESTA)
  })
  it('un 5xx se ve aunque haya datos; sin error, nada', () => {
    const caido = new ApiError(503, 'Caído')
    expect(errorVisible({ data: [], error: caido })).toBe(caido)
    expect(errorVisible({ data: [], error: null })).toBeNull()
  })
})
