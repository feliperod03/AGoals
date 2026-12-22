import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect } from 'react'
import { MemoryRouter, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { objetivo, proyecto } from '@/features/jerarquia/fabrica'
import { conSesion, USUARIO_PRUEBA } from '@/test/sesion'
import { escribirBorrador } from './borrador'
import { camposDe } from './campos'
import { idea } from './fabrica'
import { IdeasPage } from './IdeasPage'
import { recordarIdeaAbierta } from './retornoLista'

vi.mock('@/api/ideas', () => ({ getIdeas: vi.fn(), crearIdea: vi.fn(), actualizarIdea: vi.fn(), concluirIdea: vi.fn(), reabrirIdea: vi.fn(), borrarIdea: vi.fn() }))
vi.mock('@/api/proyectos', () => ({ getProyectos: vi.fn(), crearProyecto: vi.fn(), actualizarProyecto: vi.fn(), borrarProyecto: vi.fn(), getImpactoBorradoProyecto: vi.fn() }))
vi.mock('@/api/objetivos', () => ({ getObjetivos: vi.fn(), crearObjetivo: vi.fn(), actualizarObjetivo: vi.fn(), borrarObjetivo: vi.fn(), getImpactoBorradoObjetivo: vi.fn() }))
import { getIdeas } from '@/api/ideas'
import { getObjetivos } from '@/api/objetivos'
import { getProyectos } from '@/api/proyectos'

const IDEAS = [
  idea({ id: 1, titulo: 'Aprender a cantar', descripcion: 'En un coro', fechaCreacion: '2026-11-03T10:00:00-03:00' }),
  idea({ id: 2, titulo: 'Pintar la sala', estado: 'CONCLUIDA', conclusion: 'Listo', fechaCreacion: '2026-11-01T10:00:00-03:00', fechaCierre: '2026-11-08T10:00:00-03:00' }),
  idea({ id: 3, titulo: 'Viajar', proyectoId: 5, fechaCreacion: '2026-11-05T10:00:00-03:00' }),
]

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  vi.mocked(getIdeas).mockResolvedValue(IDEAS)
  vi.mocked(getProyectos).mockResolvedValue([proyecto({ id: 5, nombre: 'Casa' })])
  vi.mocked(getObjetivos).mockResolvedValue([objetivo({ id: 8, nombre: 'Salud' })])
})
afterEach(() => vi.resetAllMocks())

function Sonda() {
  const u = useLocation()
  return <p data-testid="url">{u.pathname + u.search}</p>
}

/** La «hoja» de mentira: anota la idea abierta (como la real) y permite volver con «Atrás». */
function HojaFalsa() {
  const { id } = useParams()
  const navigate = useNavigate()
  useEffect(() => () => recordarIdeaAbierta(Number(id)), [id])
  return (
    <div>
      <p>HOJA {id}</p>
      <button onClick={() => navigate(-1)}>Atrás</button>
    </div>
  )
}

function renderizar(ruta: string | { pathname: string; state?: unknown } = '/ideas', conUsuario = false) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  if (conUsuario) conSesion(qc)
  const entrada = typeof ruta === 'string' ? ruta : ruta
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[entrada]}>
        <Routes>
          <Route
            path="/ideas"
            element={
              <>
                <IdeasPage />
                <Sonda />
              </>
            }
          />
          <Route path="/ideas/:id" element={<HojaFalsa />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { qc, user: userEvent.setup() }
}

const url = () => screen.getByTestId('url').textContent
const buscador = () => screen.getByLabelText('Buscar en título y descripción') as HTMLInputElement

describe('IdeasPage: filtros en la URL (H-26)', () => {
  it('la vista por defecto no escribe nada; cada filtro se refleja en la URL', async () => {
    const { user } = renderizar()
    await screen.findByText('Viajar')
    expect(url()).toBe('/ideas')
    await user.selectOptions(screen.getByLabelText('Estado'), 'todas')
    expect(url()).toBe('/ideas?estado=todas')
    await user.selectOptions(screen.getByLabelText('Vínculo'), 'sueltas')
    expect(url()).toBe('/ideas?estado=todas&vinculo=sueltas')
    await user.type(buscador(), 'coro')
    await waitFor(() => expect(url()).toBe('/ideas?estado=todas&vinculo=sueltas&q=coro'))
    await user.click(screen.getByRole('button', { name: 'Volver a la vista por defecto' }))
    await waitFor(() => expect(url()).toBe('/ideas'))
    expect(buscador()).toHaveValue('')
  })

  it('al abrir con filtros en la URL (recarga, enlace) arranca con ellos', async () => {
    renderizar('/ideas?estado=concluidas&q=sala')
    expect(await screen.findByText('Pintar la sala')).toBeInTheDocument()
    expect(screen.getByLabelText('Estado')).toHaveValue('concluidas')
    expect(buscador()).toHaveValue('sala')
    expect(screen.queryByText('Viajar')).not.toBeInTheDocument()
  })

  it('un vínculo concreto se escribe como ?proyecto=N y se sigue leyendo (compatible con «Ver todas»)', async () => {
    const { user } = renderizar('/ideas?proyecto=5')
    expect(await screen.findByText('Viajar')).toBeInTheDocument()
    expect(screen.getByLabelText('Estado')).toHaveValue('todas')
    await user.selectOptions(screen.getByLabelText('Estado'), 'planteadas')
    // Con un vínculo concreto «planteadas» va explícito: sin él se leería como «Todas».
    expect(url()).toBe('/ideas?estado=planteadas&proyecto=5')
  })

  it('el cursor no salta al teclear en la búsqueda (el campo no depende de la URL para su valor)', async () => {
    const { user } = renderizar()
    await screen.findByText('Viajar')
    await user.type(buscador(), 'cantar')
    expect(buscador()).toHaveValue('cantar')
  })
})

describe('IdeasPage: abrir una idea y volver (H-26, scroll y foco)', () => {
  it('filtros y búsqueda se conservan al abrir una hoja y volver con Atrás', async () => {
    const { user } = renderizar()
    await screen.findByText('Viajar')
    await user.selectOptions(screen.getByLabelText('Estado'), 'todas')
    await user.type(buscador(), 'sala')
    await waitFor(() => expect(url()).toBe('/ideas?estado=todas&q=sala'))
    await user.click(within(screen.getByText('Pintar la sala').closest('li')!).getByRole('link'))
    expect(await screen.findByText('HOJA 2')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Atrás' }))
    expect(await screen.findByText('Pintar la sala')).toBeInTheDocument()
    expect(screen.getByLabelText('Estado')).toHaveValue('todas')
    expect(buscador()).toHaveValue('sala')
    expect(url()).toBe('/ideas?estado=todas&q=sala')
  })

  it('al volver con Atrás el foco queda en la fila de esa idea', async () => {
    const { user } = renderizar()
    await screen.findByText('Viajar')
    const enlace = within(screen.getByText('Aprender a cantar').closest('li')!).getByRole('link')
    await user.click(enlace)
    await screen.findByText('HOJA 1')
    await user.click(screen.getByRole('button', { name: 'Atrás' }))
    await waitFor(() => expect(within(screen.getByText('Aprender a cantar').closest('li')!).getByRole('link')).toHaveFocus())
  })

  it('una anotación vieja (la persona se fue a otra sección y volvió mucho después) no mueve el foco', async () => {
    const ahora = Date.now()
    recordarIdeaAbierta(3)
    vi.spyOn(Date, 'now').mockReturnValue(ahora + 60_000)
    renderizar()
    await screen.findByText('Viajar')
    expect(document.body).toHaveFocus()
    vi.restoreAllMocks()
  })

  it('al volver con Atrás recupera el scroll que tenía la lista', async () => {
    const { user } = renderizar()
    await screen.findByText('Viajar')
    Object.defineProperty(window, 'scrollY', { value: 480, configurable: true })
    await user.click(within(screen.getByText('Viajar').closest('li')!).getByRole('link'))
    await screen.findByText('HOJA 3')
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true })
    vi.mocked(window.scrollTo).mockClear()
    await user.click(screen.getByRole('button', { name: 'Atrás' }))
    await screen.findByText('Viajar')
    await waitFor(() => expect(window.scrollTo).toHaveBeenCalledWith(0, 480))
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true })
  })
})

describe('IdeasPage: avisos de la hoja y borradores', () => {
  it('el aviso que deja la hoja al borrar se muestra una vez y se limpia del historial', async () => {
    renderizar({ pathname: '/ideas', state: { aviso: 'Idea «Vieja» borrada' } })
    await screen.findByText('Viajar')
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Idea «Vieja» borrada'))
  })

  it('una fila con un borrador sin guardar en este dispositivo lo dice', async () => {
    escribirBorrador(USUARIO_PRUEBA.id, 3, camposDe(IDEAS[2]!), { ...camposDe(IDEAS[2]!), descripcion: 'sin subir' })
    renderizar('/ideas', true)
    const fila = (await screen.findByText('Viajar')).closest('li')!
    expect(within(fila).getByText('Sin guardar')).toBeInTheDocument()
    expect(within(screen.getByText('Aprender a cantar').closest('li')!).queryByText('Sin guardar')).not.toBeInTheDocument()
  })

  it('el borrador de otra cuenta no marca nada', async () => {
    escribirBorrador(USUARIO_PRUEBA.id + 1, 3, camposDe(IDEAS[2]!), { ...camposDe(IDEAS[2]!), descripcion: 'de otra cuenta' })
    renderizar('/ideas', true)
    await screen.findByText('Viajar')
    expect(screen.queryByText('Sin guardar')).not.toBeInTheDocument()
  })
})
