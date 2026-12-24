import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/client'
import { crearQueryClient } from '@/app/queryClient'
import { TareaDialog } from '@/features/agenda/TareaDialog'
import { tarea } from '@/features/cofre/fabrica'
import { objetivo, proyecto } from '@/features/jerarquia/fabrica'
import { leerPendientes } from '@/features/pendientes/almacen'
import { AVISO_EN_DISPOSITIVO } from '@/features/pendientes/textos'
import { conSesion, USUARIO_PRUEBA } from '@/test/sesion'
import { ProyectoPage } from './ProyectoPage'

// I2a: «Nueva tarea» desde el detalle de un proyecto, con ese proyecto ya elegido.

vi.mock('@/api/proyectos', () => ({ getProyectos: vi.fn(), crearProyecto: vi.fn(), actualizarProyecto: vi.fn(), borrarProyecto: vi.fn(), getImpactoBorradoProyecto: vi.fn(), asignarTarea: vi.fn(), quitarTarea: vi.fn() }))
vi.mock('@/api/objetivos', () => ({ getObjetivos: vi.fn(), crearObjetivo: vi.fn(), actualizarObjetivo: vi.fn(), borrarObjetivo: vi.fn(), getImpactoBorradoObjetivo: vi.fn(), asignarTarea: vi.fn(), quitarTarea: vi.fn() }))
vi.mock('@/api/tareas', () => ({ getTareas: vi.fn(), crearTarea: vi.fn(), actualizarTarea: vi.fn() }))
vi.mock('@/api/ideas', () => ({ getIdeas: vi.fn(async () => []) }))
import { getObjetivos } from '@/api/objetivos'
import { getProyectos } from '@/api/proyectos'
import { crearTarea, getTareas } from '@/api/tareas'

const CUERPO = { titulo: 'Pintar', descripcion: null, prioridad: null, fecha: null, horaInicio: null, horaFin: null }
const COLGADO = () => new Promise<never>(() => undefined)

function renderizar(ruta = '/proyectos/1') {
  const queryClient = crearQueryClient()
  conSesion(queryClient)
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[ruta]}>
        <Routes>
          <Route path="/proyectos/:id" element={<ProyectoPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return userEvent.setup()
}

type Usuario = ReturnType<typeof userEvent.setup>

const boton = () => screen.findByRole('button', { name: 'Nueva tarea' })
const cerrado = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

async function abrir(user: Usuario) {
  await user.click(await boton())
  const dialogo = within(await screen.findByRole('dialog', { name: 'Nueva tarea' }))
  await waitFor(() => expect(dialogo.getByLabelText('Proyecto')).toBeEnabled())
  await waitFor(() => expect(dialogo.getByLabelText('Objetivo')).toBeEnabled())
  await user.type(dialogo.getByLabelText('Título'), 'Pintar')
  return dialogo
}

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  vi.mocked(getProyectos).mockResolvedValue([
    proyecto({ id: 1, nombre: 'Casa', estado: 'EN_PROGRESO' }),
    proyecto({ id: 4, nombre: 'Otro' }),
    proyecto({ id: 5, nombre: 'Terminado', estado: 'HECHO' }),
  ])
  vi.mocked(getObjetivos).mockResolvedValue([objetivo({ id: 3, nombre: 'Vivir solo' })])
  vi.mocked(getTareas).mockResolvedValue([])
  vi.mocked(crearTarea).mockResolvedValue(tarea({ id: 99, titulo: 'Pintar', proyectoId: 1 }))
})

describe('ProyectoPage: «Nueva tarea» (I2a)', () => {
  it.each([
    ['cargando', COLGADO],
    ['fallida', async () => Promise.reject(new ApiError(500, 'Fallo de tareas'))],
  ])('con la lista de tareas %s, el botón está y abre el diálogo', async (_caso, respuesta) => {
    vi.mocked(getTareas).mockImplementation(respuesta)
    const user = renderizar()
    const dialogo = await abrir(user)
    expect(dialogo.getByLabelText('Proyecto')).toHaveValue('1')
    expect(screen.queryByText('Vincular una existente')).not.toBeInTheDocument()
  })

  it('no aparece con el proyecto cerrado', async () => {
    renderizar('/proyectos/5')
    expect(await screen.findByText('Este proyecto no tiene tareas ligadas.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Nueva tarea' })).not.toBeInTheDocument()
  })

  it('preselecciona el proyecto y el POST lo lleva; queda en el detalle con el aviso y el foco en el botón', async () => {
    const user = renderizar()
    const dialogo = await abrir(user)
    expect(dialogo.getByLabelText('Proyecto')).toHaveValue('1')
    expect(dialogo.getByLabelText('Objetivo')).toHaveValue('')
    const antes = vi.mocked(getTareas).mock.calls.length
    await user.click(dialogo.getByRole('button', { name: 'Guardar' }))
    await cerrado()
    expect(vi.mocked(crearTarea).mock.calls.map((c) => c[0])).toStrictEqual([{ ...CUERPO, proyectoId: 1 }])
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/cofre/i))
    expect(screen.getByRole('heading', { name: 'Casa', level: 1 })).toBeInTheDocument()
    await waitFor(async () => expect(await boton()).toHaveFocus())
    await waitFor(() => expect(vi.mocked(getTareas).mock.calls.length).toBeGreaterThan(antes))
    // Volver a abrir quita el aviso: flota sobre el diálogo y taparía «Guardar».
    await user.click(await boton())
    await screen.findByRole('dialog')
    // Se desvanece ya (la espera de `waitFor` es 1 s, mucho menos de lo que dura un aviso).
    await waitFor(() => expect(document.querySelector('[role=status]')).toBeEmptyDOMElement())
  })

  it('manda lo elegido en el diálogo: otro proyecto y además un objetivo', async () => {
    const user = renderizar()
    const dialogo = await abrir(user)
    await user.selectOptions(dialogo.getByLabelText('Proyecto'), '4')
    await user.selectOptions(dialogo.getByLabelText('Objetivo'), '3')
    await user.click(dialogo.getByRole('button', { name: 'Guardar' }))
    await cerrado()
    expect(vi.mocked(crearTarea).mock.calls[0]![0]).toStrictEqual({ ...CUERPO, proyectoId: 4, objetivoId: 3 })
  })

  it('se puede quitar; al cancelar y reabrir vuelve la preselección', async () => {
    const user = renderizar()
    let dialogo = await abrir(user)
    await user.selectOptions(dialogo.getByLabelText('Proyecto'), '')
    await user.click(dialogo.getByRole('button', { name: 'Cancelar' }))
    await cerrado()
    dialogo = await abrir(user)
    expect(dialogo.getByLabelText('Proyecto')).toHaveValue('1')
    await user.selectOptions(dialogo.getByLabelText('Proyecto'), '')
    await user.click(dialogo.getByRole('button', { name: 'Guardar' }))
    await cerrado()
    expect(vi.mocked(crearTarea).mock.calls.map((c) => c[0])).toStrictEqual([CUERPO])
  })

  it('sin red: queda en la cola con el proyecto y se avisa', async () => {
    vi.mocked(crearTarea).mockRejectedValue(new ApiError(0, 'Sin red'))
    const user = renderizar()
    const dialogo = await abrir(user)
    await user.click(dialogo.getByRole('button', { name: 'Guardar' }))
    await cerrado()
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(AVISO_EN_DISPOSITIVO))
    expect(leerPendientes(USUARIO_PRUEBA.id)).toEqual([expect.objectContaining({ tipo: 'tarea', cuerpo: { ...CUERPO, proyectoId: 1 } })])
  })

  it('tipos: editar exige `acciones`', () => {
    const nada = () => undefined
    // @ts-expect-error: sin `acciones` solo se puede crear (lo comprueba `tsc`, en `npm run build`)
    const editar = <TareaDialog abierto={{ tarea: tarea() }} alCerrar={nada} alGuardar={nada} />
    const crear = <TareaDialog abierto={{ vinculo: { proyectoId: 1 } }} alCerrar={nada} alGuardar={nada} />
    expect([editar, crear]).toHaveLength(2)
  })
})
