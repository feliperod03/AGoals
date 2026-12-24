import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Tarjeta } from '@/components/Tarjeta'
import { olvidarAutoguardados } from '@/features/ideas/autoguardado'
import { idea } from '@/features/ideas/fabrica'
import { HojaIdeaPage } from '@/features/ideas/HojaIdeaPage'
import { conSesion } from '@/test/sesion'
import { Layout } from './Layout'

// A1: la píldora de la barra inferior y la entrada de cada página, con el `Layout` de verdad.

vi.mock('@/api/auth', () => ({ login: vi.fn(), logout: vi.fn(), yo: vi.fn(), pedirCsrf: vi.fn() }))
vi.mock('@/api/recordatorios', () => ({ getRecordatoriosVencidos: vi.fn().mockResolvedValue([]), marcarRecordatorioEnviado: vi.fn() }))
vi.mock('@/api/proyectos', () => ({ getProyectos: vi.fn().mockResolvedValue([]), crearProyecto: vi.fn(), actualizarProyecto: vi.fn(), borrarProyecto: vi.fn(), getImpactoBorradoProyecto: vi.fn() }))
vi.mock('@/api/objetivos', () => ({ getObjetivos: vi.fn().mockResolvedValue([]), crearObjetivo: vi.fn(), actualizarObjetivo: vi.fn(), borrarObjetivo: vi.fn(), getImpactoBorradoObjetivo: vi.fn() }))
vi.mock('@/api/ideas', () => ({ getIdeas: vi.fn(), getIdea: vi.fn(), crearIdea: vi.fn(), actualizarIdea: vi.fn(), concluirIdea: vi.fn(), reabrirIdea: vi.fn(), borrarIdea: vi.fn() }))
import { actualizarIdea, crearIdea, getIdea, getIdeas } from '@/api/ideas'

const proto = Element.prototype as { animate?: unknown }
const animate = vi.fn<(this: Element, cuadros: PropertyIndexedKeyframes) => { cancel: () => void }>(() => ({ cancel: () => undefined }))
const Url = () => <span data-testid="url">{useLocation().pathname}</span>

function montar(ruta: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  conSesion(qc)
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[ruta]}>
        <Routes>
          <Route element={<Layout />}>
            <Route path="ideas/:id" element={<HojaIdeaPage />} />
            <Route path="*" element={<Tarjeta titulo="Página">contenido</Tarjeta>} />
          </Route>
        </Routes>
        <Url />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return userEvent.setup()
}

const nav = () => screen.getByRole('navigation', { name: 'Secciones' })
const pildora = () => nav().querySelector('[data-pildora]')
const animados = () => animate.mock.contexts as Element[]

beforeEach(() => {
  localStorage.clear()
  olvidarAutoguardados()
  animate.mockClear()
  // `useTema` lo necesita y jsdom no lo trae (como en Layout.test.tsx).
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }))
  proto.animate = animate
  const nueva = idea({ id: 77, titulo: 'Hola', descripcion: '' })
  vi.mocked(getIdeas).mockResolvedValue([])
  vi.mocked(getIdea).mockResolvedValue(nueva)
  vi.mocked(crearIdea).mockResolvedValue(nueva)
  vi.mocked(actualizarIdea).mockResolvedValue(nueva)
})
afterEach(() => {
  delete proto.animate
  vi.unstubAllGlobals()
})

describe('píldora de la barra inferior', () => {
  it('marca la sección activa, también en un detalle, y cambia con ella', async () => {
    const user = montar('/proyectos/5')
    expect(pildora()).toHaveAttribute('data-pildora', '/proyectos')
    await user.click(within(nav()).getByRole('link', { name: 'Hoy' }))
    expect(pildora()).toHaveAttribute('data-pildora', '/')
  })

  it('sin sección activa no existe', () => {
    montar('/no-existe')
    expect(pildora()).toBeNull()
  })
})

describe('entrada de la página', () => {
  it('no se anima al cargar; al cambiar de sección se mueve la tarjeta y el envoltorio nunca lleva transform', async () => {
    const user = montar('/')
    expect(animate).not.toHaveBeenCalled()
    await user.click(within(nav()).getByRole('link', { name: 'Cofre' }))
    const tarjeta = screen.getByRole('heading', { name: 'Página' }).closest('section')
    expect(animados()).toHaveLength(2)
    expect(animados()).toContain(tarjeta)
    animate.mock.calls.forEach(([cuadros], i) => {
      if (animados()[i] !== tarjeta) expect(cuadros).not.toHaveProperty('transform')
    })
  })

  it('al calendario se entra sin mover tarjetas (la semana mide posiciones)', async () => {
    const user = montar('/')
    await user.click(within(nav()).getByRole('link', { name: 'Calendario' }))
    expect(animate).toHaveBeenCalledTimes(1)
    expect(animate.mock.calls[0]?.[0]).not.toHaveProperty('transform')
  })

  it('/ideas/nueva → /ideas/<id>: mismo nodo, mismo foco y ninguna animación', async () => {
    const user = montar('/ideas/nueva')
    const titulo = await screen.findByLabelText('Título')
    await user.type(titulo, 'Hola')
    await waitFor(() => expect(screen.getByTestId('url')).toHaveTextContent('/ideas/77'), { timeout: 5000 })
    expect(screen.getByLabelText('Título')).toBe(titulo)
    expect(titulo).toHaveFocus()
    expect(animate).not.toHaveBeenCalled()
  })
})
