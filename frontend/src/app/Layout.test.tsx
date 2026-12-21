import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { logout } from '@/api/auth'
import { conSesion, USUARIO_PRUEBA } from '@/test/sesion'
import { Layout } from './Layout'

vi.mock('@/api/auth', () => ({ login: vi.fn(), logout: vi.fn().mockResolvedValue(undefined), yo: vi.fn(), pedirCsrf: vi.fn() }))
vi.mock('@/api/recordatorios', () => ({ getRecordatoriosVencidos: vi.fn().mockResolvedValue([]), marcarRecordatorioEnviado: vi.fn() }))

const SECCIONES = ['Hoy', 'Cofre', 'Calendario', 'Proyectos', 'Objetivos', 'Ideas']

function renderizar(ruta = '/') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  conSesion(queryClient, USUARIO_PRUEBA)
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[ruta]}>
        <Layout />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Layout: barra inferior (M1b)', () => {
  it('la navegación lleva data-nav-movil: el CSS la oculta en móvil mientras se escribe (teclado virtual)', () => {
    renderizar()
    expect(screen.getByRole('navigation', { name: 'Secciones' })).toHaveAttribute('data-nav-movil')
  })
})

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }))
})
afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
  document.documentElement.classList.remove('dark')
})

// El responsive es solo CSS (jsdom no evalúa media queries): hay UN nav, que debajo de md es la barra inferior y desde
// md la columna lateral. Estos tests comprueban su contenido y sus clases; las dos disposiciones se miran con Playwright.
describe('Layout: navegación', () => {
  it('hay un solo nav «Secciones» con las seis secciones como enlaces con nombre accesible', () => {
    renderizar()
    expect(screen.getAllByRole('navigation', { name: 'Secciones' })).toHaveLength(1)
    const nav = screen.getByRole('navigation', { name: 'Secciones' })
    const enlaces = within(nav).getAllByRole('link')
    expect(enlaces.map((e) => e.getAttribute('href'))).toEqual(['/', '/cofre', '/calendario', '/proyectos', '/objetivos', '/ideas'])
    for (const nombre of SECCIONES) expect(within(nav).getByRole('link', { name: nombre })).toBeInTheDocument()
  })

  it('en la ruta actual lleva aria-current="page" solo la sección activa', () => {
    renderizar('/cofre')
    const nav = screen.getByRole('navigation', { name: 'Secciones' })
    expect(within(nav).getByRole('link', { name: 'Cofre' })).toHaveAttribute('aria-current', 'page')
    for (const nombre of SECCIONES.filter((n) => n !== 'Cofre')) {
      expect(within(nav).getByRole('link', { name: nombre })).not.toHaveAttribute('aria-current')
    }
  })

  it('«Hoy» solo está activa en la raíz (no en /cofre)', () => {
    renderizar('/')
    const nav = screen.getByRole('navigation', { name: 'Secciones' })
    expect(within(nav).getByRole('link', { name: 'Hoy' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'Cofre' })).not.toHaveAttribute('aria-current')
  })

  it('el nav es la barra inferior debajo de md y la columna lateral desde md; los enlaces tienen el mínimo táctil', () => {
    renderizar()
    const nav = screen.getByRole('navigation', { name: 'Secciones' })
    expect(nav).toHaveClass('max-md:fixed', 'max-md:bottom-0', 'max-md:z-40', 'max-md:grid-cols-6', 'md:flex-col')
    for (const enlace of within(nav).getAllByRole('link')) expect(enlace).toHaveClass('pointer-coarse:min-h-11')
  })

  it('el contenido reserva el alto de la barra inferior', () => {
    renderizar()
    expect(screen.getByRole('main')).toHaveClass('max-md:pb-[calc(var(--alto-nav-movil)+env(safe-area-inset-bottom)+1.5rem)]')
  })
})

describe('Layout: Tema y Salir', () => {
  it('«Tema» cicla Sistema → Claro → Oscuro, y solo hay un botón (sirve a las dos disposiciones)', async () => {
    renderizar()
    const user = userEvent.setup()
    expect(screen.getAllByRole('button', { name: /^Tema:/ })).toHaveLength(1)
    expect(screen.getByRole('button', { name: /^Tema:/ })).toHaveClass('pointer-coarse:min-h-11')
    await user.click(screen.getByRole('button', { name: /^Tema:/ }))
    expect(screen.getByRole('button', { name: 'Tema: Claro. Cambiar a Oscuro' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Tema:/ }))
    expect(document.documentElement).toHaveClass('dark')
  })

  it('«Salir» llama a logout; el nombre queda oculto debajo de md pero conserva el correo en el title', async () => {
    renderizar()
    expect(screen.getAllByRole('button', { name: 'Salir' })).toHaveLength(1)
    const nombre = screen.getByTitle(USUARIO_PRUEBA.email)
    expect(nombre).toHaveClass('max-md:hidden')
    await userEvent.click(screen.getByRole('button', { name: 'Salir' }))
    expect(logout).toHaveBeenCalled()
  })
})
