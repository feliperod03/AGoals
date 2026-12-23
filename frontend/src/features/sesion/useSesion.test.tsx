import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { logout, yo } from '@/api/auth'
import { ApiError } from '@/api/client'
import { USUARIO_PRUEBA } from '@/test/sesion'
import type { Usuario } from '@/types/usuario'
import { guardarUltimoUsuario, leerUltimoUsuario } from './ultimoUsuario'
import { useSalir } from './useSalir'
import { sesionSinConfirmar, useSesion, type UsuarioSesion } from './useSesion'

vi.mock('@/api/auth', () => ({ yo: vi.fn(), logout: vi.fn() }))

const OTRO: Usuario = { id: 2, nombreUsuario: 'ana', email: 'ana@agoals.local' }
const SIN_RED = new ApiError(0, 'No se pudo conectar con el servidor: no hay conexión.')

function envoltorio(queryClient = new QueryClient()) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>
  )
}

function diferido<T>() {
  let resolver: (v: T) => void = () => undefined
  const promesa = new Promise<T>((r) => (resolver = r))
  return { promesa, resolver }
}

beforeEach(() => {
  vi.mocked(yo).mockReset()
})

describe('useSesion', () => {
  it('mientras consulta /yo está pendiente', () => {
    vi.mocked(yo).mockReturnValue(new Promise(() => {}))
    const { result } = renderHook(() => useSesion(), { wrapper: envoltorio() })
    expect(result.current.isPending).toBe(true)
    expect(result.current.data).toBeUndefined()
  })

  it('con sesión devuelve el usuario', async () => {
    vi.mocked(yo).mockResolvedValue(USUARIO_PRUEBA)
    const { result } = renderHook(() => useSesion(), { wrapper: envoltorio() })
    await waitFor(() => expect(result.current.data).toEqual(USUARIO_PRUEBA))
  })

  it('un 401 es «sin sesión» (null), no un error', async () => {
    vi.mocked(yo).mockRejectedValue(new ApiError(401, 'Inicia sesión para continuar'))
    const { result } = renderHook(() => useSesion(), { wrapper: envoltorio() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toBeNull()
    expect(result.current.isError).toBe(false)
  })

  it('un 500 sí es error (aunque haya último usuario)', async () => {
    guardarUltimoUsuario(USUARIO_PRUEBA)
    vi.mocked(yo).mockRejectedValue(new ApiError(500, 'Error del servidor (500).'))
    const { result } = renderHook(() => useSesion(), { wrapper: envoltorio() })
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.data).toBeUndefined()
  })

  it('sin conexión y sin último usuario es error (la pantalla «Sin conexión» de siempre)', async () => {
    vi.mocked(yo).mockRejectedValue(SIN_RED)
    const { result } = renderHook(() => useSesion(), { wrapper: envoltorio() })
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.data).toBeUndefined()
  })

  it('sin conexión y con último usuario devuelve ese usuario sin confirmar', async () => {
    guardarUltimoUsuario(USUARIO_PRUEBA)
    vi.mocked(yo).mockRejectedValue(SIN_RED)
    const { result } = renderHook(() => useSesion(), { wrapper: envoltorio() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual({ ...USUARIO_PRUEBA, sinConfirmar: true })
  })

  it('pide /yo con tiempo máximo de 45 s y guarda el último usuario cuando responde bien', async () => {
    vi.mocked(yo).mockResolvedValue(USUARIO_PRUEBA)
    const { result } = renderHook(() => useSesion(), { wrapper: envoltorio() })
    await waitFor(() => expect(result.current.data).toEqual(USUARIO_PRUEBA))
    expect(yo).toHaveBeenCalledWith({ tiempoMaximoMs: 45_000 })
    expect(leerUltimoUsuario()).toEqual(USUARIO_PRUEBA)
  })

  it('un 401 no borra el último usuario', async () => {
    guardarUltimoUsuario(USUARIO_PRUEBA)
    vi.mocked(yo).mockRejectedValue(new ApiError(401, 'Inicia sesión para continuar'))
    const { result } = renderHook(() => useSesion(), { wrapper: envoltorio() })
    await waitFor(() => expect(result.current.data).toBeNull())
    expect(leerUltimoUsuario()).toEqual(USUARIO_PRUEBA)
  })
})

describe('useSesion: al volver la conexión con la sesión sin confirmar', () => {
  function preparar() {
    const queryClient = new QueryClient()
    queryClient.setQueryData<UsuarioSesion>(['sesion'], sesionSinConfirmar(USUARIO_PRUEBA))
    queryClient.setQueryData(['agenda', '2026-12-22'], { fecha: '2026-12-22' })
    const invalidar = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useSesion(), { wrapper: envoltorio(queryClient) })
    return { queryClient, invalidar, result }
  }

  it('mismo usuario: queda confirmada y se vuelven a pedir las demás consultas', async () => {
    const { queryClient, invalidar, result } = preparar()
    vi.mocked(yo).mockResolvedValue(USUARIO_PRUEBA)
    await act(() => result.current.refetch())
    expect(queryClient.getQueryData(['sesion'])).toEqual(USUARIO_PRUEBA)
    expect(invalidar).toHaveBeenCalledWith({ predicate: expect.any(Function) })
    expect(queryClient.getQueryData(['agenda', '2026-12-22'])).toEqual({ fecha: '2026-12-22' })
  })

  it('otro usuario: se borran los datos de la cuenta anterior y se sigue con él', async () => {
    const { queryClient, result } = preparar()
    vi.mocked(yo).mockResolvedValue(OTRO)
    await act(() => result.current.refetch())
    expect(queryClient.getQueryData(['sesion'])).toEqual(OTRO)
    expect(queryClient.getQueryData(['agenda', '2026-12-22'])).toBeUndefined()
    expect(leerUltimoUsuario()).toEqual(OTRO)
  })

  it('401: sesión en null (el guard lleva a /login?volver=)', async () => {
    const { queryClient, result } = preparar()
    vi.mocked(yo).mockRejectedValue(new ApiError(401, 'Inicia sesión para continuar'))
    await act(() => result.current.refetch())
    expect(queryClient.getQueryData(['sesion'])).toBeNull()
  })

  it('sigue sin red: sigue sin confirmar', async () => {
    guardarUltimoUsuario(USUARIO_PRUEBA)
    const { queryClient, result } = preparar()
    vi.mocked(yo).mockRejectedValue(SIN_RED)
    await act(() => result.current.refetch())
    expect(queryClient.getQueryData(['sesion'])).toEqual({ ...USUARIO_PRUEBA, sinConfirmar: true })
  })
})

describe('useSalir', () => {
  it('cancela el /yo en vuelo: una respuesta tardía no vuelve a entrar ni guarda el último usuario', async () => {
    guardarUltimoUsuario(USUARIO_PRUEBA)
    vi.mocked(logout).mockResolvedValue(undefined)
    const queryClient = new QueryClient()
    queryClient.setQueryData<UsuarioSesion>(['sesion'], sesionSinConfirmar(USUARIO_PRUEBA))
    const respuesta = diferido<Usuario>()
    vi.mocked(yo).mockReturnValue(respuesta.promesa)
    const { result } = renderHook(() => ({ sesion: useSesion(), salir: useSalir() }), { wrapper: envoltorio(queryClient) })
    void result.current.sesion.refetch()
    await waitFor(() => expect(yo).toHaveBeenCalled())

    await act(() => result.current.salir.mutateAsync())
    expect(queryClient.getQueryData(['sesion'])).toBeNull()
    expect(leerUltimoUsuario()).toBeNull()

    await act(async () => respuesta.resolver(USUARIO_PRUEBA))
    expect(queryClient.getQueryData(['sesion'])).toBeNull()
    expect(leerUltimoUsuario()).toBeNull()
  })

  it('con el logout fallido por falta de red también olvida el último usuario', async () => {
    guardarUltimoUsuario(USUARIO_PRUEBA)
    vi.mocked(logout).mockRejectedValue(SIN_RED)
    const queryClient = new QueryClient()
    queryClient.setQueryData(['sesion'], USUARIO_PRUEBA)
    const { result } = renderHook(() => useSalir(), { wrapper: envoltorio(queryClient) })
    await act(() => result.current.mutateAsync().catch(() => undefined))
    expect(queryClient.getQueryData(['sesion'])).toBeNull()
    expect(leerUltimoUsuario()).toBeNull()
  })
})
