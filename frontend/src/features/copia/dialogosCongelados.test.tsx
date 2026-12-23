import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { crearQueryClient } from '@/app/queryClient'
import { HoyPage } from '@/features/agenda/HoyPage'
import { RecordatorioDialog } from '@/features/agenda/RecordatorioDialog'
import { ItemDialog } from '@/features/jerarquia/ItemDialog'
import { CONFIG_PROYECTO } from '@/features/jerarquia/config'
import { sesionSinConfirmar } from '@/features/sesion/useSesion'
import { USUARIO_PRUEBA } from '@/test/sesion'
import type { Proyecto } from '@/types/proyecto'
import type { Recordatorio } from '@/types/recordatorio'
import type { Tarea } from '@/types/tarea'
import { NOTA_DIALOGO_COPIA } from './estado'

// Diálogos cuyo guardado arma un PUT con un objeto capturado al abrirse (regla B): abiertos sobre una copia, se leen
// pero no guardan hasta cerrarlos, aunque la sesión se confirme mientras tanto.

vi.mock('@/api/tareas', () => ({
  getAgenda: vi.fn(),
  getTarea: vi.fn(),
  getTareas: vi.fn(),
  crearTarea: vi.fn(),
  actualizarTarea: vi.fn(),
  marcarHecha: vi.fn(),
  reabrirTarea: vi.fn(),
  posponerTarea: vi.fn(),
  borrarTarea: vi.fn(),
}))
vi.mock('@/api/eventos', () => ({ getEventos: vi.fn().mockResolvedValue([]), getEvento: vi.fn() }))
vi.mock('@/api/recordatorios', () => ({
  getRecordatorios: vi.fn(),
  getRecordatoriosDeTarea: vi.fn(),
  crearRecordatorio: vi.fn(),
  actualizarRecordatorio: vi.fn(),
  borrarRecordatorio: vi.fn(),
}))
vi.mock('@/api/proyectos', () => ({ getProyectos: vi.fn(), crearProyecto: vi.fn(), actualizarProyecto: vi.fn(), borrarProyecto: vi.fn(), getImpactoBorradoProyecto: vi.fn() }))
import { actualizarProyecto } from '@/api/proyectos'
import { actualizarRecordatorio, getRecordatorios, getRecordatoriosDeTarea } from '@/api/recordatorios'
import { actualizarTarea, getAgenda, getTareas, posponerTarea } from '@/api/tareas'

const TAREA: Tarea = {
  id: 7,
  titulo: 'Informe',
  descripcion: null,
  estado: 'PENDIENTE',
  prioridad: null,
  fecha: '2026-11-10',
  horaInicio: null,
  horaFin: null,
  padreId: null,
  proyectoId: null,
  objetivoId: null,
  vecesPospuesta: 0,
  fechaCreacion: '2026-11-01T10:00:00-03:00',
}
const RECORDATORIO: Recordatorio = { id: 21, tareaId: null, eventoId: null, fechaHora: '2026-11-12T10:00:00-03:00', canal: 'APP', enviado: false, descripcion: 'Pagar la luz' }
const PROYECTO: Proyecto = { id: 3, nombre: 'Casa', descripcion: null, estado: 'PENDIENTE', prioridad: null, padreId: null, objetivoId: null, fechaCreacion: '2026-11-01T10:00:00-03:00' }

beforeEach(() => {
  vi.mocked(getAgenda).mockResolvedValue({ fecha: '2026-11-10', conHora: [], sinHora: [TAREA] })
  vi.mocked(getTareas).mockResolvedValue([TAREA])
  vi.mocked(getRecordatorios).mockResolvedValue([])
  vi.mocked(getRecordatoriosDeTarea).mockResolvedValue([])
})

/** Abre con la sesión sin confirmar (como sin red): todo lo que se ve es copia. */
function enCopia(): QueryClient {
  const qc = crearQueryClient()
  qc.setQueryData(['sesion'], sesionSinConfirmar(USUARIO_PRUEBA))
  return qc
}

function montar(qc: QueryClient, hijo: ReactNode) {
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{hijo}</MemoryRouter>
    </QueryClientProvider>,
  )
}

/** La sesión se confirma con el diálogo abierto (vuelve la conexión). */
function confirmar(qc: QueryClient) {
  act(() => qc.setQueryData(['sesion'], USUARIO_PRUEBA))
}

describe('diálogos congelados en copia', () => {
  it('RecordatorioDialog «existente»: nota arriba, campos y Guardar deshabilitados, 0 PUT aunque se confirme la sesión', async () => {
    const user = userEvent.setup()
    const qc = enCopia()
    montar(qc, <RecordatorioDialog destino={{ tipo: 'existente', recordatorio: RECORDATORIO }} alCerrar={vi.fn()} alMensaje={vi.fn()} />)
    const d = await screen.findByRole('dialog', { name: 'Editar recordatorio' })
    const nota = within(d).getByRole('note')
    expect(nota).toHaveTextContent(NOTA_DIALOGO_COPIA)
    // Arriba del formulario: antes que el primer campo.
    expect(nota.compareDocumentPosition(within(d).getByLabelText('Fecha y hora')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    confirmar(qc)
    expect(within(d).getByRole('button', { name: 'Guardar cambios' })).toBeDisabled()
    expect(within(d).getByRole('button', { name: /Borrar/ })).toBeDisabled()
    await user.click(within(d).getByRole('button', { name: 'Guardar cambios' }))
    expect(actualizarRecordatorio).not.toHaveBeenCalled()
  })

  it('PosponerDialog: «Mañana», «Elegir fecha» y «Dejar sin fecha» (un PUT completo) quedan deshabilitados', async () => {
    const user = userEvent.setup()
    const qc = enCopia()
    qc.setQueryData(['agenda', '2026-11-10'], { fecha: '2026-11-10', conHora: [], sinHora: [TAREA] })
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-10T09:00:00-03:00'))
    try {
      montar(qc, <HoyPage />)
      await user.click(await screen.findByRole('button', { name: 'Acciones de «Informe»' }))
      await user.click(await screen.findByRole('menuitem', { name: 'Posponer' }))
      const selector = await screen.findByRole('dialog', { name: 'Posponer tarea' })
      expect(within(selector).getByRole('note')).toHaveTextContent(NOTA_DIALOGO_COPIA)
      confirmar(qc)
      await waitFor(() => expect(getRecordatoriosDeTarea).toHaveBeenCalled())
      for (const nombre of [/Dejar sin fecha/, /Mañana/]) expect(within(selector).getByRole('button', { name: nombre })).toBeDisabled()
      await user.click(within(selector).getByRole('button', { name: 'Dejar sin fecha' }))
      expect(actualizarTarea).not.toHaveBeenCalled()
      expect(posponerTarea).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('ItemDialog al editar: nota y Guardar deshabilitado; al CREAR no hay nota', async () => {
    const user = userEvent.setup()
    const qc = enCopia()
    montar(qc, <ItemDialog config={CONFIG_PROYECTO} abierto={{ item: PROYECTO }} alCerrar={vi.fn()} alGuardar={vi.fn()} todos={[PROYECTO]} listaConError={false} />)
    const d = await screen.findByRole('dialog')
    expect(within(d).getByRole('note')).toHaveTextContent(NOTA_DIALOGO_COPIA)
    confirmar(qc)
    await user.type(within(d).getByLabelText('Nombre'), ' nueva{Enter}')
    expect(within(d).getByRole('button', { name: 'Guardar' })).toBeDisabled()
    expect(actualizarProyecto).not.toHaveBeenCalled()
  })

  it('abierto con datos frescos (fuera de copia), nada se congela', async () => {
    const qc = crearQueryClient()
    qc.setQueryData(['sesion'], USUARIO_PRUEBA)
    montar(qc, <RecordatorioDialog destino={{ tipo: 'existente', recordatorio: RECORDATORIO }} alCerrar={vi.fn()} alMensaje={vi.fn()} />)
    const d = await screen.findByRole('dialog', { name: 'Editar recordatorio' })
    expect(within(d).queryByRole('note')).not.toBeInTheDocument()
    expect(within(d).getByRole('button', { name: 'Guardar cambios' })).toBeEnabled()
  })
})
