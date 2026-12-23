import { describe, expect, it } from 'vitest'

import type { Evento } from '@/types/evento'
import type { Tarea } from '@/types/tarea'
import {
  MARGEN_PUNTUAL_MIN,
  armarBloques,
  calcularRango,
  distribuirSolapes,
  esPuntual,
  etiquetaPuntual,
  finDeTarea,
  plegarHorasPasadas,
  posicionBloque,
  type Bloque,
} from './horario'

function bloque(clave: string, inicioMin: number, finMin: number): Bloque {
  return { clave, tipo: 'tarea', titulo: clave, inicioMin, finMin, prioridad: null }
}

/** Una tarea puntual: inicio y fin iguales, con `puntual`. */
function puntual(clave: string, inicioMin: number): Bloque {
  return { ...bloque(clave, inicioMin, inicioMin), puntual: true }
}

const h = (horas: number, minutos = 0) => horas * 60 + minutos

describe('calcularRango', () => {
  it('usa 08-21 sin bloques o con bloques dentro', () => {
    expect(calcularRango([])).toEqual({ inicioHora: 8, finHora: 21 })
    expect(calcularRango([{ inicioMin: h(9), finMin: h(10) }])).toEqual({ inicioHora: 8, finHora: 21 })
  })

  it('se amplía hacia arriba y hacia abajo a horas enteras', () => {
    expect(calcularRango([{ inicioMin: h(6, 30), finMin: h(7) }])).toEqual({ inicioHora: 6, finHora: 21 })
    expect(calcularRango([{ inicioMin: h(20), finMin: h(22, 15) }])).toEqual({ inicioHora: 8, finHora: 23 })
  })

  it('llega a 24 con un bloque que termina a medianoche', () => {
    expect(calcularRango([{ inicioMin: h(22), finMin: 1440 }])).toEqual({ inicioHora: 8, finHora: 24 })
  })
})

describe('posicionBloque', () => {
  const rango = { inicioHora: 8, finHora: 21 }

  it('56 px por hora desde el inicio del rango', () => {
    expect(posicionBloque(h(8), h(9), rango)).toEqual({ top: 0, height: 56 })
    expect(posicionBloque(h(9, 30), h(11), rango)).toEqual({ top: 84, height: 84 })
  })

  it('respeta un rango ampliado', () => {
    expect(posicionBloque(h(6), h(7), { inicioHora: 6, finHora: 21 }).top).toBe(0)
  })

  it('un bloque muy corto mide al menos lo de media hora', () => {
    expect(posicionBloque(h(9), h(9, 10), rango).height).toBe(28)
  })
})

describe('distribuirSolapes', () => {
  const columnas = (bloques: Bloque[]) =>
    Object.fromEntries(distribuirSolapes(bloques).map((b) => [b.clave, [b.columna, b.totalColumnas]]))

  it('sin solapes: una sola columna', () => {
    expect(columnas([bloque('a', h(9), h(10)), bloque('b', h(11), h(12))])).toEqual({ a: [0, 1], b: [0, 1] })
  })

  it('los bordes exactos no se consideran choque', () => {
    expect(columnas([bloque('a', h(9), h(10)), bloque('b', h(10), h(11))])).toEqual({ a: [0, 1], b: [0, 1] })
  })

  it('dos solapados van lado a lado', () => {
    expect(columnas([bloque('a', h(9), h(11)), bloque('b', h(10), h(12))])).toEqual({ a: [0, 2], b: [1, 2] })
  })

  it('tres a la vez usan tres columnas', () => {
    const c = columnas([bloque('a', h(9), h(12)), bloque('b', h(10), h(12)), bloque('c', h(11), h(12))])
    expect(c).toEqual({ a: [0, 3], b: [1, 3], c: [2, 3] })
  })

  it('encadenados (A–B, B–C sin A–C) comparten grupo pero reutilizan la columna libre', () => {
    const c = columnas([bloque('a', h(9), h(10)), bloque('b', h(9, 30), h(11)), bloque('c', h(10, 30), h(12))])
    expect(c).toEqual({ a: [0, 2], b: [1, 2], c: [0, 2] })
  })

  it('un grupo no afecta a otro posterior', () => {
    const c = columnas([bloque('a', h(9), h(11)), bloque('b', h(10), h(12)), bloque('c', h(14), h(15))])
    expect(c.c).toEqual([0, 1])
  })

  it('un bloque corto cuenta como mínimo media hora, que es lo que se dibuja', () => {
    expect(columnas([bloque('a', h(9), h(9, 10)), bloque('b', h(9, 20), h(10))])).toEqual({ a: [0, 2], b: [1, 2] })
  })

  it('no depende del orden de entrada ni modifica la lista original', () => {
    const entrada = [bloque('b', h(10), h(12)), bloque('a', h(9), h(11))]
    expect(columnas(entrada)).toEqual({ a: [0, 2], b: [1, 2] })
    expect(entrada.map((b) => b.clave)).toEqual(['b', 'a'])
  })

  it('conserva los campos propios de cada elemento (es genérica)', () => {
    const propios = [
      { inicioMin: h(9), finMin: h(11), nombre: 'uno', extra: { id: 1 } },
      { inicioMin: h(10), finMin: h(12), nombre: 'dos', extra: { id: 2 } },
    ]
    const colocados = distribuirSolapes(propios)
    expect(colocados.map((c) => [c.nombre, c.extra.id, c.columna, c.totalColumnas])).toEqual([
      ['uno', 1, 0, 2],
      ['dos', 2, 1, 2],
    ])
  })
})

describe('finDeTarea', () => {
  it('usa la hora de fin si es posterior al inicio', () => {
    expect(finDeTarea('09:00:00', '10:15:00')).toBe(h(10, 15))
  })

  it('sin hora de fin: el propio inicio (puntual, no dura nada)', () => {
    expect(finDeTarea('09:00:00', null)).toBe(h(9))
  })

  it('una hora de fin no posterior al inicio también queda en el inicio', () => {
    expect(finDeTarea('09:00:00', '09:00:00')).toBe(h(9))
  })

  it('23:50 sin fin queda en 23:50', () => {
    expect(finDeTarea('23:50:00', null)).toBe(h(23, 50))
  })
})

describe('esPuntual', () => {
  it('hay inicio y no hay fin', () => {
    expect(esPuntual('17:00:00', null)).toBe(true)
  })

  it('un fin no posterior al inicio también cuenta', () => {
    expect(esPuntual('17:00:00', '17:00:00')).toBe(true)
  })

  it('con fin posterior no es puntual', () => {
    expect(esPuntual('17:00:00', '17:30:00')).toBe(false)
  })

  it('sin inicio no es puntual', () => {
    expect(esPuntual(null, null)).toBe(false)
  })
})

describe('tareas puntuales: rango', () => {
  it('una puntual a las 21:00 amplía el rango hasta las 22 (su banda llega a 21:15)', () => {
    expect(calcularRango([{ inicioMin: h(21), finMin: h(21), puntual: true }])).toEqual({ inicioHora: 8, finHora: 22 })
  })

  it('a las 07:00 amplía el inicio a las 6 (su banda empieza a 06:45)', () => {
    expect(calcularRango([{ inicioMin: h(7), finMin: h(7), puntual: true }])).toEqual({ inicioHora: 6, finHora: 21 })
  })

  it('a las 00:05 no baja de 0 y a las 23:50 no pasa de 24', () => {
    expect(calcularRango([{ inicioMin: 5, finMin: 5, puntual: true }]).inicioHora).toBe(0)
    expect(calcularRango([{ inicioMin: h(23, 50), finMin: h(23, 50), puntual: true }]).finHora).toBe(24)
  })

  it('a las 17:00 dentro del tramo por defecto no cambia el rango', () => {
    expect(calcularRango([{ inicioMin: h(17), finMin: h(17), puntual: true }])).toEqual({ inicioHora: 8, finHora: 21 })
  })
})

describe('tareas puntuales: solapes', () => {
  it(`ocupa su banda de ±${MARGEN_PUNTUAL_MIN} min: una puntual que cruza un bloque va en otra columna`, () => {
    const colocados = distribuirSolapes([bloque('bloque', h(16, 30), h(18)), puntual('p', h(17))])
    expect(colocados.map((c) => [c.clave, c.columna, c.totalColumnas])).toEqual([
      ['bloque', 0, 2],
      ['p', 1, 2],
    ])
  })

  it('dos puntuales a la misma hora no se pisan', () => {
    const colocados = distribuirSolapes([puntual('a', h(10)), puntual('b', h(10))])
    expect(colocados.map((c) => [c.clave, c.columna, c.totalColumnas])).toEqual([
      ['a', 0, 2],
      ['b', 1, 2],
    ])
  })

  it('dos puntuales a 30 min o más no comparten grupo', () => {
    const colocados = distribuirSolapes([puntual('a', h(10)), puntual('b', h(10, 30))])
    expect(colocados.map((c) => [c.columna, c.totalColumnas])).toEqual([
      [0, 1],
      [0, 1],
    ])
  })

  it('una puntual a 14 min de otra sí comparte grupo; a 30 min de un bloque que termina antes, no', () => {
    expect(distribuirSolapes([puntual('a', h(10)), puntual('b', h(10, 14))]).map((c) => c.totalColumnas)).toEqual([2, 2])
    expect(distribuirSolapes([bloque('b', h(9), h(10)), puntual('p', h(10, 15))]).map((c) => c.totalColumnas)).toEqual([1, 1])
  })

  it('el bloque sin puntuales se reparte como siempre (mínimo visual de 30 min)', () => {
    expect(distribuirSolapes([bloque('a', h(9), h(9, 10)), bloque('b', h(9, 20), h(10))]).map((c) => c.totalColumnas)).toEqual([2, 2])
  })
})

describe('etiquetaPuntual', () => {
  it('«Tarea, a las 17:00, estado, prioridad, título», sin rango', () => {
    const etiqueta = etiquetaPuntual({ titulo: 'Escribirle a X', estado: 'PENDIENTE', prioridad: 'ALTA' }, h(17))
    expect(etiqueta).toBe('Tarea, a las 17:00, Pendiente, prioridad alta, Escribirle a X')
    expect(etiqueta).not.toMatch(/–|de .* a /)
  })

  it('sin prioridad se omite esa parte', () => {
    expect(etiquetaPuntual({ titulo: 'Llamar', estado: 'HECHO', prioridad: null }, h(9, 5))).toBe('Tarea, a las 09:05, Hecha, Llamar')
  })
})

describe('armarBloques', () => {
  const tarea = (parcial: Partial<Tarea>): Tarea => ({
    id: 1, titulo: 'T', descripcion: null, estado: 'PENDIENTE', prioridad: null, fecha: '2026-11-10',
    horaInicio: '09:00:00', horaFin: null, padreId: null, proyectoId: null, objetivoId: null,
    vecesPospuesta: 0, fechaCreacion: '2026-11-01T10:00:00-03:00', ...parcial,
  })
  const evento = (parcial: Partial<Evento>): Evento => ({
    id: 5, titulo: 'E', descripcion: null, fechaHoraInicio: '2026-11-10T15:00:00-03:00',
    fechaHoraFin: '2026-11-10T16:00:00-03:00', prioridad: null, serieId: null, ...parcial,
  })

  it('convierte tareas y eventos en bloques y recorta los eventos al día', () => {
    const bloques = armarBloques(
      [tarea({ id: 1, horaFin: '10:00:00' }), tarea({ id: 2, horaInicio: null })],
      [evento({ id: 5 }), evento({ id: 6, fechaHoraInicio: '2026-11-10T22:00:00-03:00', fechaHoraFin: '2026-11-11T03:00:00-03:00' })],
      '2026-11-10',
    )
    expect(bloques.map((b) => [b.clave, b.inicioMin, b.finMin])).toEqual([
      ['tarea-1', 540, 600],
      ['evento-5', 900, 960],
      ['evento-6', 1320, 1440],
    ])
  })

  it('una tarea con inicio y sin fin es puntual: fin = inicio; con fin o un evento no', () => {
    const bloques = armarBloques([tarea({ id: 1 }), tarea({ id: 2, horaFin: '10:00:00' })], [evento({ id: 5 })], '2026-11-10')
    expect(bloques.map((b) => [b.clave, b.puntual === true, b.finMin - b.inicioMin])).toEqual([
      ['tarea-1', true, 0],
      ['tarea-2', false, 60],
      ['evento-5', false, 60],
    ])
  })

  it('descarta eventos que no tocan el día', () => {
    const fuera = evento({ fechaHoraInicio: '2026-11-11T09:00:00-03:00', fechaHoraFin: '2026-11-11T10:00:00-03:00' })
    expect(armarBloques([], [fuera], '2026-11-10')).toEqual([])
  })
})

describe('plegarHorasPasadas (V1)', () => {
  const h = (hora: number, minuto = 0) => hora * 60 + minuto
  const tramo = (desde: number, hasta: number) => ({ inicioMin: desde, finMin: hasta })
  const puntual = (minuto: number) => ({ inicioMin: minuto, finMin: minuto, puntual: true })
  /** Lo que se ve: el rango plegado si pliega, si no el desplegado. */
  const seVe = (r: ReturnType<typeof plegarHorasPasadas>) => r.plegado?.rango ?? r.rangoDesplegado

  it.each([
    ['12:30', h(12, 30), [], { inicioHora: 11, finHora: 21 }, true, 0],
    ['17:40', h(17, 40), [tramo(h(9), h(10))], { inicioHora: 16, finHora: 21 }, true, 1],
    ['09:20', h(9, 20), [], { inicioHora: 8, finHora: 21 }, false, 0],
    ['02:00', h(2), [], { inicioHora: 8, finHora: 21 }, false, 0],
    ['00:20', h(0, 20), [tramo(h(0), h(1, 30))], { inicioHora: 0, finHora: 21 }, false, 0],
    ['05:00', h(5), [tramo(h(1), h(2))], { inicioHora: 4, finHora: 21 }, true, 1],
    ['20:10', h(20, 10), [], { inicioHora: 19, finHora: 22 }, true, 0],
    ['22:30', h(22, 30), [], { inicioHora: 21, finHora: 24 }, true, 0],
    ['23:40', h(23, 40), [], { inicioHora: 22, finHora: 24 }, true, 0],
  ])('a las %s se ve el rango esperado, con o sin botón, y cuenta lo escondido', (_, ahora, bloques, rango, pliega, escondidos) => {
    const r = plegarHorasPasadas(bloques, ahora)
    expect(seVe(r)).toEqual(rango)
    expect(r.plegado !== null).toBe(pliega)
    expect(r.plegado?.escondidos ?? 0).toBe(escondidos)
  })

  it('desplegado empieza donde calcularRango y termina igual que plegado', () => {
    const r = plegarHorasPasadas([tramo(h(9), h(10))], h(22, 30))
    expect(r.rangoDesplegado).toEqual({ inicioHora: 8, finHora: 24 })
    expect(r.plegado?.rango).toEqual({ inicioHora: 21, finHora: 24 })
  })

  it('un bloque que termina exactamente en el corte queda escondido', () => {
    const r = plegarHorasPasadas([tramo(h(15), h(16))], h(17, 40))
    expect(r.plegado?.escondidos).toBe(1)
    expect(r.plegado?.visibles).toEqual([])
  })

  it('una puntual en el corte se ve; un minuto antes queda escondida', () => {
    const enElCorte = puntual(h(16))
    const antes = puntual(h(15, 59))
    const r = plegarHorasPasadas([enElCorte, antes], h(17, 40))
    expect(r.plegado?.visibles).toEqual([enElCorte])
    expect(r.plegado?.escondidos).toBe(1)
  })

  it('un bloque corto que termina antes del corte queda escondido aunque su mínimo visual lo pase', () => {
    const r = plegarHorasPasadas([tramo(h(15, 45), h(15, 55))], h(17, 40))
    expect(r.plegado?.escondidos).toBe(1)
  })

  it('lo que empezó antes y termina después se ve recortado desde el corte, con su inicio real, y no cuenta', () => {
    const evento = { ...tramo(h(14), h(18)), clave: 'e' }
    const r = plegarHorasPasadas([evento], h(17, 40))
    expect(r.plegado?.escondidos).toBe(0)
    expect(r.plegado?.visibles).toEqual([{ clave: 'e', inicioMin: h(16), finMin: h(18), inicioRealMin: h(14) }])
  })

  it('las tareas hechas y canceladas también cuentan (también se dibujan)', () => {
    const bloques = [{ ...tramo(h(9), h(10)), estado: 'HECHO' as const }, { ...tramo(h(10), h(11)), estado: 'CANCELADO' as const }]
    expect(plegarHorasPasadas(bloques, h(17, 40)).plegado?.escondidos).toBe(2)
  })

  it('lo escondido no angosta a lo que se ve: los solapes se reparten con lo visible recortado', () => {
    // Con todo, A (14–18) y B (15–15:50) van en media columna; plegado a las 16, B queda escondido y A va entera.
    const a = { ...tramo(h(14), h(18)), clave: 'a' }
    const b = { ...tramo(h(15), h(15, 50)), clave: 'b' }
    expect(distribuirSolapes([a, b]).find((x) => x.clave === 'a')?.totalColumnas).toBe(2)
    const visibles = plegarHorasPasadas([a, b], h(17, 40)).plegado!.visibles
    expect(distribuirSolapes(visibles)).toEqual([expect.objectContaining({ clave: 'a', totalColumnas: 1, inicioMin: h(16) })])
  })
})
