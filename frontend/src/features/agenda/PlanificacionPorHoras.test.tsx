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

  // V1: plegada, la planilla de hoy empieza una hora antes de la actual.
  it('se coloca según la hora: a las 12:00, plegada, el rango empieza a las 11 y está a 1 hora del inicio', () => {
    renderizar('2026-11-10')
    expect(screen.getByTestId('linea-ahora').style.top).toBe('56px')
  })

  it('desplegada, con rango 08-21, está a 4 horas del inicio', async () => {
    renderizar('2026-11-10')
    await userEvent.click(screen.getByRole('button', { name: 'Ver horas anteriores' }))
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

describe('PlanificacionPorHoras: horas anteriores plegadas (V1)', () => {
  const HOY = '2026-11-10'
  const a = (hora: string) => new Date(`2026-11-10T${hora}:00-03:00`)
  const evento = (titulo: string, desde: number, hasta: number): Bloque => ({
    clave: 'evento-' + titulo, tipo: 'evento', titulo, inicioMin: desde * 60, finMin: hasta * 60, prioridad: null,
  })
  const tareaConHora = (titulo: string, desde: number, hasta: number): Bloque => {
    const t: Tarea = {
      id: 5, titulo, descripcion: null, estado: 'PENDIENTE', prioridad: null, fecha: HOY,
      horaInicio: `${desde}:00:00`, horaFin: `${hasta}:00:00`, padreId: null, proyectoId: null, objetivoId: null,
      vecesPospuesta: 0, fechaCreacion: '2026-11-01T10:00:00-03:00',
    }
    return { clave: 'tarea-5', tipo: 'tarea', titulo, inicioMin: desde * 60, finMin: hasta * 60, estado: 'PENDIENTE', prioridad: null, tarea: t }
  }
  const vista = (bloques: Bloque[], { fecha = HOY, ahora = a('12:00'), cargando = false, errores = [] as string[] } = {}) => (
    <>
      <h1 data-foco-respaldo tabIndex={-1}>Hoy</h1>
      <PlanificacionPorHoras bloques={bloques} fecha={fecha} ahora={ahora} cargando={cargando} errores={errores} alEditar={() => {}} />
    </>
  )
  const boton = () => screen.getByRole('button', { name: /horas anteriores/ })

  it('plegada, el botón dice cuánto queda escondido, controla la planilla y no está expandido', () => {
    render(vista([evento('Temprano', 9, 10), evento('Tarde', 15, 16)]))
    expect(boton()).toHaveAccessibleName('Ver horas anteriores (1)')
    expect(boton()).toHaveAttribute('aria-expanded', 'false')
    const planilla = document.getElementById(boton().getAttribute('aria-controls')!)!
    expect(planilla).toContainElement(screen.getByText('Tarde'))
    expect(screen.queryByText('Temprano')).not.toBeInTheDocument()
    expect(screen.queryByText('10:00')).not.toBeInTheDocument()
    expect(screen.getByText('11:00')).toBeInTheDocument()
    expect(boton()).toHaveClass('pointer-coarse:min-h-11')
  })

  it('sin nada escondido no lleva «(0)»; cargando o con error, tampoco número', () => {
    const { rerender } = render(vista([]))
    expect(boton()).toHaveAccessibleName('Ver horas anteriores')
    rerender(vista([evento('Temprano', 9, 10)], { cargando: true }))
    expect(boton()).toHaveAccessibleName('Ver horas anteriores')
    rerender(vista([evento('Temprano', 9, 10)], { errores: ['No se pudieron cargar tus eventos.'] }))
    expect(boton()).toHaveAccessibleName('Ver horas anteriores')
    rerender(vista([evento('Temprano', 9, 10)]))
    expect(boton()).toHaveAccessibleName('Ver horas anteriores (1)')
  })

  it('al desplegar se ve todo el día sin recortes, el foco queda en el botón y se puede volver a ocultar', async () => {
    const user = userEvent.setup()
    render(vista([evento('Temprano', 9, 10), evento('Largo', 10, 14)]))
    await user.click(boton())
    expect(boton()).toHaveAccessibleName('Ocultar horas anteriores')
    expect(boton()).toHaveAttribute('aria-expanded', 'true')
    expect(boton()).toHaveFocus()
    expect(screen.getByText('Temprano')).toBeInTheDocument()
    expect(screen.getByText('08:00')).toBeInTheDocument()
    const largo = screen.getByTitle('EVENTO · 10:00–14:00 — Largo')
    expect(largo).not.toHaveClass('rounded-t-none')
    expect(largo.style.top).toBe('112px')
    await user.click(boton())
    expect(boton()).toHaveAccessibleName('Ver horas anteriores (1)')
    expect(boton()).toHaveFocus()
  })

  it('lo que empezó antes del corte se ve recortado, con borde superior recto y sus horas reales, y no cuenta', () => {
    render(vista([evento('Largo', 10, 14)]))
    const largo = screen.getByTitle('EVENTO · 10:00–14:00 — Largo')
    expect(screen.getByText('EVENTO · 10:00–14:00')).toBeInTheDocument()
    expect(largo).toHaveClass('rounded-t-none')
    expect(largo.style.top).toBe('0px')
    expect(largo.style.height).toBe(`${3 * 56 - 2}px`)
    expect(boton()).toHaveAccessibleName('Ver horas anteriores')
  })

  it('una puntual a la hora exacta del corte se ve entera, en el borde de arriba', () => {
    const t = tareaConHora('Llamada', 11, 11)
    render(vista([{ ...t, finMin: t.inicioMin, puntual: true }]))
    expect(screen.getByTestId('marca-puntual').style.top).toBe('0px')
    expect(boton()).toHaveAccessibleName('Ver horas anteriores')
  })

  it('otro día no hay botón y se dibuja entero', () => {
    render(vista([evento('Temprano', 9, 10)], { fecha: '2026-11-11' }))
    expect(screen.queryByRole('button', { name: /horas anteriores/ })).not.toBeInTheDocument()
    expect(screen.getByText('Temprano')).toBeInTheDocument()
  })

  it('al pasar la hora, plegada, el corte avanza solo', () => {
    const bloques = [evento('Once', 11, 12)]
    const { rerender } = render(vista(bloques, { ahora: a('12:59') }))
    expect(screen.getByText('Once')).toBeInTheDocument()
    rerender(vista(bloques, { ahora: a('13:00') }))
    expect(screen.queryByText('Once')).not.toBeInTheDocument()
    expect(boton()).toHaveAccessibleName('Ver horas anteriores (1)')
    expect(screen.queryByText('11:00')).not.toBeInTheDocument()
  })

  it('desplegada sigue desplegada al pasar la hora, y vuelve a plegada al cambiar el día', async () => {
    const user = userEvent.setup()
    const bloques = [evento('Temprano', 9, 10)]
    const { rerender } = render(vista(bloques, { ahora: a('12:00') }))
    await user.click(boton())
    rerender(vista(bloques, { ahora: a('13:00') }))
    expect(boton()).toHaveAccessibleName('Ocultar horas anteriores')
    expect(screen.getByText('Temprano')).toBeInTheDocument()
    rerender(vista(bloques, { fecha: '2026-11-11', ahora: new Date('2026-11-11T12:00:00-03:00') }))
    expect(boton()).toHaveAccessibleName('Ver horas anteriores (1)')
    expect(boton()).toHaveAttribute('aria-expanded', 'false')
  })

  it('si al pasar la hora se pliega el bloque enfocado, el foco va al botón (no a <body>)', () => {
    const bloques = [tareaConHora('Informe', 11, 12)]
    const { rerender } = render(vista(bloques, { ahora: a('12:30') }))
    screen.getByRole('button', { name: /Informe/ }).focus()
    rerender(vista(bloques, { ahora: a('13:00') }))
    expect(screen.queryByRole('button', { name: /Informe/ })).not.toBeInTheDocument()
    expect(boton()).toHaveFocus()
  })

  it('si al cambiar el día desaparece el botón enfocado, el foco va al encabezado de respaldo', () => {
    const { rerender } = render(vista([], { ahora: a('23:59') }))
    boton().focus()
    rerender(vista([], { fecha: '2026-11-11', ahora: new Date('2026-11-11T00:00:00-03:00') }))
    expect(screen.queryByRole('button', { name: /horas anteriores/ })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Hoy' })).toHaveFocus()
  })

  it('si el foco salió a otro sitio, el paso de la hora no lo mueve', () => {
    const bloques = [tareaConHora('Informe', 11, 12)]
    const { rerender } = render(vista(bloques, { ahora: a('12:30') }))
    screen.getByRole('button', { name: /Informe/ }).focus()
    screen.getByRole('heading', { name: 'Hoy' }).focus()
    rerender(vista(bloques, { ahora: a('13:00') }))
    expect(screen.getByRole('heading', { name: 'Hoy' })).toHaveFocus()
  })
})
