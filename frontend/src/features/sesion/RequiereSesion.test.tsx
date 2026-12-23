import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { yo } from '@/api/auth'
import { ApiError } from '@/api/client'
import { conSesion, USUARIO_PRUEBA } from '@/test/sesion'
import { marcarSalidaVoluntaria, olvidarSalidaVoluntaria } from './limpiar'
import { RequiereSesion } from './RequiereSesion'
import { UMBRAL_SERVIDOR_DORMIDO_MS } from './PantallaCargando'
import { guardarUltimoUsuario } from './ultimoUsuario'

vi.mock('@/api/auth', () => ({ yo: vi.fn() }))

function Url() {
  const { pathname, search } = useLocation()
  return <p data-testid="url">{pathname + search}</p>
}

function renderizar(ruta: string, preparar?: (qc: QueryClient) => void) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  preparar?.(queryClient)
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[ruta]}>
        <Url />
        <Routes>
          <Route path="login" element={<h1>Pantalla de login</h1>} />
          <Route element={<RequiereSesion />}>
            <Route path="cofre" element={<h1>Página del cofre</h1>} />
            <Route index element={<h1>Página de hoy</h1>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return queryClient
}

beforeEach(() => {
  vi.mocked(yo).mockReset()
  olvidarSalidaVoluntaria()
})

describe('RequiereSesion', () => {
  it('mientras /yo no responde muestra «Cargando…» y no monta la página', () => {
    vi.mocked(yo).mockReturnValue(new Promise(() => {}))
    renderizar('/cofre')
    expect(screen.getByRole('status')).toHaveTextContent('Cargando…')
    expect(screen.queryByText('Página del cofre')).not.toBeInTheDocument()
    expect(screen.getByTestId('url')).toHaveTextContent('/cofre')
  })

  it('con sesión (tras consultar /yo) muestra la página', async () => {
    vi.mocked(yo).mockResolvedValue(USUARIO_PRUEBA)
    renderizar('/cofre')
    expect(await screen.findByRole('heading', { name: 'Página del cofre' })).toBeInTheDocument()
    expect(yo).toHaveBeenCalledTimes(1)
  })

  it('con la sesión ya cargada no vuelve a consultar /yo', async () => {
    renderizar('/cofre', (qc) => conSesion(qc))
    expect(await screen.findByRole('heading', { name: 'Página del cofre' })).toBeInTheDocument()
    expect(yo).not.toHaveBeenCalled()
  })

  it('sin sesión (401) lleva a /login?volver= con la ruta completa y no monta la página', async () => {
    vi.mocked(yo).mockRejectedValue(new ApiError(401, 'Inicia sesión para continuar'))
    renderizar('/cofre?f=1')
    expect(await screen.findByRole('heading', { name: 'Pantalla de login' })).toBeInTheDocument()
    expect(screen.getByTestId('url')).toHaveTextContent('/login?volver=%2Fcofre%3Ff%3D1')
    expect(screen.queryByText('Página del cofre')).not.toBeInTheDocument()
  })

  it('desde la raíz va a /login sin volver', async () => {
    renderizar('/', (qc) => conSesion(qc, null))
    expect(await screen.findByRole('heading', { name: 'Pantalla de login' })).toBeInTheDocument()
    expect(screen.getByTestId('url').textContent).toBe('/login')
  })

  it('tras una salida voluntaria («Salir») va a /login sin volver', async () => {
    marcarSalidaVoluntaria()
    renderizar('/cofre?f=1', (qc) => conSesion(qc, null))
    expect(await screen.findByRole('heading', { name: 'Pantalla de login' })).toBeInTheDocument()
    expect(screen.getByTestId('url').textContent).toBe('/login')
  })

  it('si /yo falla por el servidor no manda a /login: ofrece reintentar', async () => {
    const user = userEvent.setup()
    vi.mocked(yo).mockRejectedValueOnce(new ApiError(500, 'Error del servidor (500). Inténtalo de nuevo más tarde.'))
    renderizar('/cofre')
    expect(await screen.findByRole('heading', { name: 'No se pudo comprobar la sesión' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Error del servidor (500)')
    expect(screen.getByTestId('url')).toHaveTextContent('/cofre')

    vi.mocked(yo).mockResolvedValue(USUARIO_PRUEBA)
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('heading', { name: 'Página del cofre' })).toBeInTheDocument()
  })

  it('si /yo falla por falta de conexión lo dice claro y ofrece reintentar', async () => {
    const user = userEvent.setup()
    vi.mocked(yo).mockRejectedValueOnce(new ApiError(0, 'No se pudo conectar con el servidor: no hay conexión. Revisa tu internet e inténtalo de nuevo.'))
    renderizar('/cofre')
    expect(await screen.findByRole('heading', { name: 'Sin conexión' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('no hay conexión')

    vi.mocked(yo).mockResolvedValue(USUARIO_PRUEBA)
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('heading', { name: 'Página del cofre' })).toBeInTheDocument()
  })

  it('al quedar la sesión en null estando dentro, redirige a /login con volver', async () => {
    const qc = renderizar('/cofre', (c) => conSesion(c))
    expect(await screen.findByRole('heading', { name: 'Página del cofre' })).toBeInTheDocument()
    conSesion(qc, null)
    expect(await screen.findByRole('heading', { name: 'Pantalla de login' })).toBeInTheDocument()
    expect(screen.getByTestId('url')).toHaveTextContent('/login?volver=%2Fcofre')
  })
})

describe('RequiereSesion: arranque sin red', () => {
  it('sin conexión y con último usuario entra igual (sesión sin confirmar)', async () => {
    guardarUltimoUsuario(USUARIO_PRUEBA)
    vi.mocked(yo).mockRejectedValue(new ApiError(0, 'No se pudo conectar con el servidor: no hay conexión.'))
    const qc = renderizar('/cofre')
    expect(await screen.findByRole('heading', { name: 'Página del cofre' })).toBeInTheDocument()
    expect(qc.getQueryData(['sesion'])).toEqual({ ...USUARIO_PRUEBA, sinConfirmar: true })
  })

  describe('«Anotar mientras tanto»', () => {
    beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }))
    afterEach(() => vi.useRealTimers())

    it('a los 4 s con /yo colgado y último usuario, entra con la sesión sin confirmar; al responder /yo, manda', async () => {
      guardarUltimoUsuario(USUARIO_PRUEBA)
      let responder: (u: typeof USUARIO_PRUEBA) => void = () => undefined
      vi.mocked(yo).mockReturnValue(new Promise((r) => (responder = r)))
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      const qc = renderizar('/cofre')
      expect(screen.queryByRole('button', { name: 'Anotar mientras tanto' })).not.toBeInTheDocument()
      await act(async () => void vi.advanceTimersByTime(UMBRAL_SERVIDOR_DORMIDO_MS))
      await user.click(await screen.findByRole('button', { name: 'Anotar mientras tanto' }))
      expect(await screen.findByRole('heading', { name: 'Página del cofre' })).toBeInTheDocument()
      expect(qc.getQueryData(['sesion'])).toEqual({ ...USUARIO_PRUEBA, sinConfirmar: true })

      await act(async () => responder(USUARIO_PRUEBA))
      await waitFor(() => expect(qc.getQueryData(['sesion'])).toEqual(USUARIO_PRUEBA))
    })

    it('si el /yo en vuelo responde 401, manda: va a /login', async () => {
      guardarUltimoUsuario(USUARIO_PRUEBA)
      let rechazar: (e: unknown) => void = () => undefined
      vi.mocked(yo).mockReturnValue(new Promise((_, r) => (rechazar = r)))
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      renderizar('/cofre')
      await act(async () => void vi.advanceTimersByTime(UMBRAL_SERVIDOR_DORMIDO_MS))
      await user.click(await screen.findByRole('button', { name: 'Anotar mientras tanto' }))
      expect(await screen.findByRole('heading', { name: 'Página del cofre' })).toBeInTheDocument()
      await act(async () => rechazar(new ApiError(401, 'Inicia sesión para continuar')))
      expect(await screen.findByRole('heading', { name: 'Pantalla de login' })).toBeInTheDocument()
    })

    it('S2: con una copia de sus datos en el dispositivo, el botón dice «Ver la última copia»', async () => {
      guardarUltimoUsuario(USUARIO_PRUEBA)
      localStorage.setItem('agoals:copia:1:tareas', JSON.stringify({ v: 1, en: 1, datos: [] }))
      vi.mocked(yo).mockReturnValue(new Promise(() => {}))
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      const qc = renderizar('/cofre')
      await act(async () => void vi.advanceTimersByTime(UMBRAL_SERVIDOR_DORMIDO_MS))
      expect(screen.queryByRole('button', { name: 'Anotar mientras tanto' })).not.toBeInTheDocument()
      await user.click(await screen.findByRole('button', { name: 'Ver la última copia' }))
      expect(await screen.findByRole('heading', { name: 'Página del cofre' })).toBeInTheDocument()
      expect(qc.getQueryData(['sesion'])).toEqual({ ...USUARIO_PRUEBA, sinConfirmar: true })
    })

    it('la copia de OTRO usuario no cuenta: sigue «Anotar mientras tanto»', async () => {
      guardarUltimoUsuario(USUARIO_PRUEBA)
      localStorage.setItem('agoals:copia:2:tareas', JSON.stringify({ v: 1, en: 1, datos: [] }))
      vi.mocked(yo).mockReturnValue(new Promise(() => {}))
      renderizar('/cofre')
      await act(async () => void vi.advanceTimersByTime(UMBRAL_SERVIDOR_DORMIDO_MS))
      expect(await screen.findByRole('button', { name: 'Anotar mientras tanto' })).toBeInTheDocument()
    })

    it('sin último usuario no se ofrece', async () => {
      vi.mocked(yo).mockReturnValue(new Promise(() => {}))
      renderizar('/cofre')
      await act(async () => void vi.advanceTimersByTime(UMBRAL_SERVIDOR_DORMIDO_MS))
      expect(screen.getByRole('status')).toHaveTextContent('Despertando el servidor…')
      expect(screen.queryByRole('button', { name: 'Anotar mientras tanto' })).not.toBeInTheDocument()
    })
  })
})
