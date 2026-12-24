import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { PorEnviarDialog } from './PorEnviarDialog'
import type { Pendiente } from './tipos'

// S3a: «Por enviar» con los cuatro tipos. Proyectos y objetivos usan `nombre` y se dicen en masculino.

const CREADO = '2026-12-23T09:30:00-03:00'
const base = { v: 1 as const, creadoEn: CREADO, intento: null, rechazo: null }

const TAREA: Pendiente = {
  ...base,
  id: 't',
  tipo: 'tarea',
  cuerpo: { titulo: 'Pagar la luz', descripcion: null, prioridad: null, fecha: null, horaInicio: null, horaFin: null },
}
const IDEA: Pendiente = { ...base, id: 'i', tipo: 'idea', cuerpo: { titulo: 'Huerta', descripcion: 'tomates', proyectoId: null, objetivoId: null, conclusion: null } }
const PROYECTO: Pendiente = {
  ...base,
  id: 'p',
  tipo: 'proyecto',
  cuerpo: { nombre: 'Pintar', descripcion: 'Toda la casa\ncon dos manos', estado: 'EN_PROGRESO', prioridad: 'ALTA', padreId: 4, objetivoId: 6 },
}
const OBJETIVO: Pendiente = {
  ...base,
  id: 'o',
  tipo: 'objetivo',
  cuerpo: { nombre: 'Salud', descripcion: null, estado: 'PENDIENTE', prioridad: null, padreId: 2 },
}

function montar(elementos: Pendiente[]) {
  const props = { alCerrar: vi.fn(), alEnviarAhora: vi.fn(), alDescartar: vi.fn(), alReintentar: vi.fn(), alSeguirEscribiendo: vi.fn() }
  render(<PorEnviarDialog abierto elementos={elementos} enviando={null} {...props} />)
  return props
}

const fila = (nombre: string) => screen.getByText(nombre, { selector: 'p' }).closest('li')!

describe('PorEnviarDialog: los cuatro tipos', () => {
  it('cada fila con su etiqueta, su nombre o título y «Anotada/Anotado»', () => {
    montar([TAREA, IDEA, PROYECTO, OBJETIVO])
    expect(within(fila('Pagar la luz')).getByText('Tarea')).toBeInTheDocument()
    expect(within(fila('Pagar la luz')).getByText(/^Anotada el /)).toBeInTheDocument()
    expect(within(fila('Huerta')).getByText('Idea')).toBeInTheDocument()
    expect(within(fila('Huerta')).getByText(/^Anotada el /)).toBeInTheDocument()
    expect(within(fila('Pintar')).getByText('Proyecto')).toBeInTheDocument()
    expect(within(fila('Pintar')).getByText(/^Anotado el /)).toBeInTheDocument()
    expect(within(fila('Salud')).getByText('Objetivo')).toBeInTheDocument()
    expect(within(fila('Salud')).getByText(/^Anotado el /)).toBeInTheDocument()
  })

  it('proyecto: subproyecto, ligado a un objetivo, estado, prioridad y la descripción completa', () => {
    montar([PROYECTO])
    const f = fila('Pintar')
    expect(within(f).getByText('Subproyecto')).toBeInTheDocument()
    expect(within(f).getByText('Ligado a un objetivo')).toBeInTheDocument()
    expect(within(f).getByText('Estado: En progreso')).toBeInTheDocument()
    expect(within(f).getByText('Prioridad alta')).toBeInTheDocument()
    expect(within(f).getByText(/Toda la casa\s+con dos manos/)).toBeInTheDocument()
  })

  it('objetivo: subobjetivo; sin estado si es PENDIENTE, sin prioridad ni objetivo', () => {
    montar([OBJETIVO])
    const f = fila('Salud')
    expect(within(f).getByText('Subobjetivo')).toBeInTheDocument()
    expect(within(f).queryByText(/^Estado:/)).not.toBeInTheDocument()
    expect(within(f).queryByText(/^Prioridad/)).not.toBeInTheDocument()
    expect(within(f).queryByText('Ligado a un objetivo')).not.toBeInTheDocument()
  })

  it('un proyecto sin padre ni objetivo no dice «Subproyecto» ni «Ligado a un objetivo»', () => {
    montar([{ ...PROYECTO, cuerpo: { ...PROYECTO.cuerpo, padreId: null, objetivoId: null } } as Pendiente])
    expect(screen.queryByText('Subproyecto')).not.toBeInTheDocument()
    expect(screen.queryByText('Ligado a un objetivo')).not.toBeInTheDocument()
  })

  it('tarea ligada (S3b): «Ligada a un proyecto» y «Ligada a un objetivo», cada una solo si lo está', () => {
    montar([
      { ...TAREA, cuerpo: { ...TAREA.cuerpo, proyectoId: 8, objetivoId: 6 } } as Pendiente,
      { ...TAREA, id: 't2', cuerpo: { ...TAREA.cuerpo, titulo: 'Solo objetivo', proyectoId: null, objetivoId: 6 } } as Pendiente,
      { ...TAREA, id: 't3', cuerpo: { ...TAREA.cuerpo, titulo: 'Suelta' } } as Pendiente,
    ])
    expect(within(fila('Pagar la luz')).getByText('Ligada a un proyecto')).toBeInTheDocument()
    expect(within(fila('Pagar la luz')).getByText('Ligada a un objetivo')).toBeInTheDocument()
    expect(within(fila('Solo objetivo')).queryByText('Ligada a un proyecto')).not.toBeInTheDocument()
    expect(within(fila('Solo objetivo')).getByText('Ligada a un objetivo')).toBeInTheDocument()
    expect(within(fila('Suelta')).queryByText(/^Ligada/)).not.toBeInTheDocument()
  })

  it('«Seguir escribiendo» solo para la idea', () => {
    montar([TAREA, IDEA, PROYECTO, OBJETIVO])
    expect(within(fila('Huerta')).getByRole('button', { name: 'Seguir escribiendo' })).toBeInTheDocument()
    for (const nombre of ['Pagar la luz', 'Pintar', 'Salud']) expect(within(fila(nombre)).queryByRole('button', { name: 'Seguir escribiendo' })).not.toBeInTheDocument()
  })

  it.each([
    ['proyecto', PROYECTO, 'Pintar', 'El proyecto padre no existe: 4'],
    ['objetivo', OBJETIVO, 'Salud', 'El objetivo padre no existe: 2'],
  ])('%s rechazado con un 400: el texto queda a la vista, con Reintentar y Descartar', async (_tipo, elemento, nombre, mensaje) => {
    const user = userEvent.setup()
    const props = montar([{ ...elemento, rechazo: { status: 400, mensaje } } as Pendiente])
    const f = fila(nombre)
    expect(within(f).getByText(`No se pudo enviar: ${mensaje}`)).toBeInTheDocument()
    await user.click(within(f).getByRole('button', { name: 'Reintentar' }))
    expect(props.alReintentar).toHaveBeenCalledWith(elemento.id)
    await user.click(within(f).getByRole('button', { name: 'Descartar' }))
    expect(within(f).getByText(`¿Descartar «${nombre}»? Se borra de este dispositivo y no se enviará.`)).toBeInTheDocument()
    await user.click(within(f).getByRole('button', { name: 'Sí, descartar' }))
    expect(props.alDescartar).toHaveBeenCalledWith(elemento.id)
  })
})
