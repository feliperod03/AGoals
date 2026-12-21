import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { Tarea } from '@/types/tarea'
import type { Bloque } from './horario'
import { PlanificacionPorHoras } from './PlanificacionPorHoras'

const AHORA = new Date('2026-11-10T12:00:00-03:00')

function renderizar(fecha: string) {
  render(<PlanificacionPorHoras bloques={[]} fecha={fecha} ahora={AHORA} cargando={false} errores={[]} alEditar={() => {}} />)
}

describe('PlanificacionPorHoras: línea de "ahora"', () => {
  it('aparece si el día mostrado es hoy', () => {
    renderizar('2026-11-10')
    expect(screen.getByTestId('linea-ahora')).toBeInTheDocument()
  })

  it('no aparece si el día mostrado no es hoy', () => {
    renderizar('2026-11-11')
    expect(screen.queryByTestId('linea-ahora')).not.toBeInTheDocument()
    renderizar('2026-11-09')
    expect(screen.queryByTestId('linea-ahora')).not.toBeInTheDocument()
  })

  it('se coloca según la hora: a las 12:00 con rango 08-21 está a 4 horas del inicio', () => {
    renderizar('2026-11-10')
    expect(screen.getByTestId('linea-ahora').style.top).toBe('224px')
  })
})

describe('PlanificacionPorHoras: medianoche', () => {
  it('un bloque que termina a las 24:00 se escribe 22:00–00:00 y el eje no rotula las 24:00', () => {
    const bloque = { clave: 'e1', tipo: 'evento' as const, titulo: 'Guardia', inicioMin: 1320, finMin: 1440, prioridad: null }
    render(<PlanificacionPorHoras bloques={[bloque]} fecha="2026-11-10" ahora={AHORA} cargando={false} errores={[]} alEditar={() => {}} />)
    expect(screen.getByText('EVENTO · 22:00–00:00')).toBeInTheDocument()
    expect(screen.queryByText('24:00')).not.toBeInTheDocument()
    expect(screen.queryByText(/24:00/)).not.toBeInTheDocument()
    expect(screen.getByText('23:00')).toBeInTheDocument()
  })
})

describe('PlanificacionPorHoras: tareas puntuales', () => {
  const tareaBase: Tarea = {
    id: 1, titulo: 'Escribirle a X', descripcion: null, estado: 'PENDIENTE', prioridad: 'ALTA', fecha: '2026-11-10',
    horaInicio: '17:00:00', horaFin: null, padreId: null, proyectoId: null, objetivoId: null,
    vecesPospuesta: 0, fechaCreacion: '2026-11-01T10:00:00-03:00',
  }
  const puntual = (id: number, minuto: number, parcial: Partial<Tarea> = {}): Bloque => {
    const t = { ...tareaBase, id, ...parcial }
    return { clave: `tarea-${id}`, tipo: 'tarea', titulo: t.titulo, inicioMin: minuto, finMin: minuto, puntual: true, estado: t.estado, prioridad: t.prioridad, tarea: t }
  }
  const bloqueLargo: Bloque = { clave: 'evento-9', tipo: 'evento', titulo: 'Reunión larga', inicioMin: 16 * 60 + 30, finMin: 18 * 60, prioridad: null }

  function pintar(bloques: Bloque[], alEditar = vi.fn(), fecha = '2026-11-11') {
    render(<PlanificacionPorHoras bloques={bloques} fecha={fecha} ahora={AHORA} cargando={false} errores={[]} alEditar={alEditar} />)
    return alEditar
  }

  it('es un botón con «a las 17:00», sin rango, que abre la edición de su tarea', async () => {
    const alEditar = pintar([puntual(1, 17 * 60)])
    const marca = screen.getByRole('button', { name: 'Tarea, a las 17:00, Pendiente, prioridad alta, Escribirle a X' })
    expect(marca.getAttribute('aria-label')).not.toContain('–')
    await userEvent.click(marca)
    expect(alEditar).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }))
  })

  it('se coloca en su minuto y lleva la zona táctil de 44 px', () => {
    pintar([puntual(1, 17 * 60)])
    const marca = screen.getByTestId('marca-puntual')
    expect(marca.style.top).toBe(`${(17 * 60 - 8 * 60) * (56 / 60)}px`)
    expect(marca).toHaveClass('pointer-coarse:min-h-11')
    expect(screen.getByTestId('linea-puntual').style.top).toBe(marca.style.top)
  })

  it('con un bloque que la cruza, cada uno va en su media columna', () => {
    pintar([bloqueLargo, puntual(1, 17 * 60)])
    const marca = screen.getByTestId('marca-puntual')
    expect(marca.style.left).toBe('50%')
    expect(marca.style.width).toBe('calc(50% - 4px)')
    const bloque = screen.getByTitle('EVENTO · 16:30–18:00 — Reunión larga')
    expect(bloque.style.left).toBe('0%')
  })

  it('dos puntuales a la misma hora no se pisan', () => {
    pintar([puntual(1, 10 * 60), puntual(2, 10 * 60, { titulo: 'Otra' })])
    const [a, b] = screen.getAllByTestId('marca-puntual')
    expect(a?.style.left).not.toBe(b?.style.left)
  })

  it('amplía el rango visible: una puntual a las 21:00 agrega la hora 21 y 22', () => {
    pintar([puntual(1, 21 * 60)])
    expect(screen.getByText('22:00')).toBeInTheDocument()
  })

  it('la línea de «ahora» sigue siendo otra cosa: otro elemento, con su propio nombre', () => {
    pintar([puntual(1, 12 * 60)], vi.fn(), '2026-11-10')
    expect(screen.getByTestId('linea-ahora')).toHaveAccessibleName('Ahora, 12:00')
    expect(screen.getByTestId('linea-puntual')).not.toBe(screen.getByTestId('linea-ahora'))
    expect(screen.getByTestId('linea-puntual')).toHaveClass('border-dashed')
  })

  it('una puntual HECHA se ve tachada y con su estado en el nombre', () => {
    pintar([puntual(1, 17 * 60, { estado: 'HECHO' })])
    expect(screen.getByRole('button', { name: /Hecha/ })).toBeInTheDocument()
    expect(screen.getByText('Escribirle a X')).toHaveClass('line-through')
  })
})
