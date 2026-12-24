import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/client'
import { crearQueryClient } from '@/app/queryClient'
import { tarea } from '@/features/cofre/fabrica'
import { objetivo, proyecto } from '@/features/jerarquia/fabrica'
import { leerPendientes } from '@/features/pendientes/almacen'
import { conSesion, USUARIO_PRUEBA } from '@/test/sesion'
import { ObjetivoPage } from './ObjetivoPage'

// I2a: «Nueva tarea» desde el detalle de un objetivo (los casos comunes están en `ProyectoPage.nuevaTarea.test.tsx`).

vi.mock('@/api/proyectos', () => ({ getProyectos: vi.fn(), crearProyecto: vi.fn(), actualizarProyecto: vi.fn(), borrarProyecto: vi.fn(), getImpactoBorradoProyecto: vi.fn(), asignarTarea: vi.fn(), quitarTarea: vi.fn() }))
vi.mock('@/api/objetivos', () => ({ getObjetivos: vi.fn(), crearObjetivo: vi.fn(), actualizarObjetivo: vi.fn(), borrarObjetivo: vi.fn(), getImpactoBorradoObjetivo: vi.fn(), asignarTarea: vi.fn(), quitarTarea: vi.fn() }))
vi.mock('@/api/tareas', () => ({ getTareas: vi.fn(), crearTarea: vi.fn(), actualizarTarea: vi.fn() }))
vi.mock('@/api/ideas', () => ({ getIdeas: vi.fn(async () => []) }))
import { getObjetivos } from '@/api/objetivos'
import { getProyectos } from '@/api/proyectos'
import { crearTarea, getTareas } from '@/api/tareas'

const CUERPO = { titulo: 'Correr', descripcion: null, prioridad: null, fecha: null, horaInicio: null, horaFin: null }

function renderizar(ruta = '/objetivos/3') {
  const queryClient = crearQueryClient()
  conSesion(queryClient)
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[ruta]}>
        <Routes>
          <Route path="/objetivos/:id" element={<ObjetivoPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return userEvent.setup()
}

async function abrir(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Nueva tarea' }))
  const dialogo = within(await screen.findByRole('dialog', { name: 'Nueva tarea' }))
  await waitFor(() => expect(dialogo.getByLabelText('Objetivo')).toBeEnabled())
  await user.type(dialogo.getByLabelText('Título'), 'Correr')
  return dialogo
}
const cerrado = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  vi.mocked(getProyectos).mockResolvedValue([proyecto({ id: 3, nombre: 'Mismo número' })])
  vi.mocked(getObjetivos).mockResolvedValue([objetivo({ id: 3, nombre: 'Salud' }), objetivo({ id: 5, nombre: 'Dejado', estado: 'CANCELADO' })])
  vi.mocked(getTareas).mockResolvedValue([])
  vi.mocked(crearTarea).mockResolvedValue(tarea({ id: 99, titulo: 'Correr', objetivoId: 3 }))
})

describe('ObjetivoPage: «Nueva tarea» (I2a)', () => {
  it('preselecciona el objetivo (no el proyecto con el mismo número) y el POST lo lleva', async () => {
    const user = renderizar()
    const dialogo = await abrir(user)
    expect(dialogo.getByLabelText('Objetivo')).toHaveValue('3')
    expect(dialogo.getByLabelText('Proyecto')).toHaveValue('')
    await user.click(dialogo.getByRole('button', { name: 'Guardar' }))
    await cerrado()
    expect(vi.mocked(crearTarea).mock.calls.map((c) => c[0])).toStrictEqual([{ ...CUERPO, objetivoId: 3 }])
    await waitFor(() => expect(screen.getByRole('button', { name: 'Nueva tarea' })).toHaveFocus())
  })

  it('si se quita en el diálogo, el POST no lleva vínculo', async () => {
    const user = renderizar()
    const dialogo = await abrir(user)
    await user.selectOptions(dialogo.getByLabelText('Objetivo'), '')
    await user.click(dialogo.getByRole('button', { name: 'Guardar' }))
    await cerrado()
    expect(vi.mocked(crearTarea).mock.calls[0]![0]).toStrictEqual(CUERPO)
  })

  it('sin red: queda en la cola con el objetivo', async () => {
    vi.mocked(crearTarea).mockRejectedValue(new ApiError(0, 'Sin red'))
    const user = renderizar()
    const dialogo = await abrir(user)
    await user.click(dialogo.getByRole('button', { name: 'Guardar' }))
    await cerrado()
    expect(leerPendientes(USUARIO_PRUEBA.id)).toEqual([expect.objectContaining({ tipo: 'tarea', cuerpo: { ...CUERPO, objetivoId: 3 } })])
  })

  it('no aparece con el objetivo cerrado', async () => {
    renderizar('/objetivos/5')
    expect(await screen.findByText('Este objetivo no tiene tareas ligadas directamente.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Nueva tarea' })).not.toBeInTheDocument()
  })
})
