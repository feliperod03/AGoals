import { describe, expect, it } from 'vitest'

import type { Evento } from '@/types/evento'
import type { Estado, Prioridad, Tarea } from '@/types/tarea'
import {
  diaDestino,
  esClicEnHueco,
  etiquetaEditarEvento,
  eventoDelClic,
  horaDesdePosicion,
  PX_POR_HORA_SEMANA,
  diaDestinoSemana,
  diasDeLaCuadricula,
  esDeFranja,
  lineasDeTitulo,
  minutoInicialSemana,
  offsetInicialSemana,
  rangoDeLaSemana,
  repartirDia,
  semanaDesdeUrl,
  textoHoraBloque,
  tipoYHoraParaLector,
  tituloDeBloque,
  vistaDesdeUrl,
  type ElementoConHora,
  elementosPorDia,
  estadoDesdeUrl,
  etiquetaDia,
  ordenarElementos,
  recortarParaCelda,
  textoHora,
  textoHoraCelda,
  type ElementoDia,
} from './calendario'

let siguienteId = 1

function tarea(extra: Partial<Tarea> = {}): Tarea {
  return {
    id: siguienteId++,
    titulo: 'Tarea',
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
    ...extra,
  }
}

function evento(inicio: string, fin: string, extra: Partial<Evento> = {}): Evento {
  return { id: siguienteId++, titulo: 'Evento', descripcion: null, fechaHoraInicio: inicio, fechaHoraFin: fin, prioridad: null, serieId: null, ...extra }
}

const DIAS = ['2026-11-09', '2026-11-10', '2026-11-11']

describe('elementosPorDia', () => {
  it('una tarea sin fecha no aparece', () => {
    const mapa = elementosPorDia(DIAS, [], [tarea({ fecha: null })])
    expect([...mapa.values()].flat()).toHaveLength(0)
  })

  it('una tarea fuera de los días pedidos no aparece', () => {
    const mapa = elementosPorDia(DIAS, [], [tarea({ fecha: '2026-12-01' })])
    expect([...mapa.values()].flat()).toHaveLength(0)
  })

  it('las CANCELADAS no aparecen y las HECHAS sí', () => {
    const mapa = elementosPorDia(DIAS, [], [tarea({ estado: 'CANCELADO' }), tarea({ estado: 'HECHO', titulo: 'Hecha' })])
    const del10 = mapa.get('2026-11-10') ?? []
    expect(del10).toHaveLength(1)
    expect(del10[0]).toMatchObject({ tipo: 'tarea', titulo: 'Hecha', estado: 'HECHO' })
  })

  it('todos los días pedidos existen en el mapa, aunque estén vacíos', () => {
    const mapa = elementosPorDia(DIAS, [], [])
    expect([...mapa.keys()]).toEqual(DIAS)
  })

  it('un evento de varios días aparece en cada día que toca, con su tramo', () => {
    const e = evento('2026-11-09T22:00:00-03:00', '2026-11-11T02:00:00-03:00')
    const mapa = elementosPorDia(DIAS, [e], [])
    expect(mapa.get('2026-11-09')?.[0]).toMatchObject({ inicioMin: 1320, finMin: 1440, empiezaAntes: false, terminaDespues: true })
    expect(mapa.get('2026-11-10')?.[0]).toMatchObject({ inicioMin: 0, finMin: 1440, empiezaAntes: true, terminaDespues: true })
    expect(mapa.get('2026-11-11')?.[0]).toMatchObject({ inicioMin: 0, finMin: 120, empiezaAntes: true, terminaDespues: false })
  })

  it('un evento que cruza el fin de mes aparece en los dos meses dentro de la cuadrícula', () => {
    const dias = diasDeLaCuadricula('2026-11')
    const e = evento('2026-11-30T20:00:00-03:00', '2026-12-01T10:00:00-03:00')
    const mapa = elementosPorDia(dias, [e], [])
    expect(mapa.get('2026-11-30')).toHaveLength(1)
    expect(mapa.get('2026-12-01')).toHaveLength(1)
    expect(mapa.get('2026-11-29')).toHaveLength(0)
  })

  it('una tarea con hora de inicio y sin fin es puntual: no dura nada (T1)', () => {
    const mapa = elementosPorDia(DIAS, [], [tarea({ horaInicio: '09:00:00' })])
    expect(mapa.get('2026-11-10')?.[0]).toMatchObject({ inicioMin: 540, finMin: 540, puntual: true })
  })

  it('cada día sale ya ordenado', () => {
    const mapa = elementosPorDia(
      DIAS,
      [evento('2026-11-10T11:00:00-03:00', '2026-11-10T12:00:00-03:00', { titulo: 'Tarde' })],
      [tarea({ titulo: 'Sin hora' }), tarea({ titulo: 'Temprano', horaInicio: '08:00:00' })],
    )
    expect(mapa.get('2026-11-10')?.map((e) => e.titulo)).toEqual(['Temprano', 'Tarde', 'Sin hora'])
  })
})

function elemento(extra: { tipo: 'tarea'; titulo?: string; inicioMin?: number | null; prioridad?: Prioridad | null; id?: number; estado?: Estado }): ElementoDia
function elemento(extra: { tipo: 'evento'; titulo?: string; inicioMin?: number }): ElementoDia
function elemento(extra: {
  tipo: 'tarea' | 'evento'
  titulo?: string
  inicioMin?: number | null
  prioridad?: Prioridad | null
  id?: number
  estado?: Estado
}): ElementoDia {
  const titulo = extra.titulo ?? 'X'
  if (extra.tipo === 'evento') {
    const inicioMin = extra.inicioMin ?? 600
    return {
      clave: `e-${titulo}`,
      tipo: 'evento',
      titulo,
      inicioMin,
      finMin: inicioMin + 60,
      empiezaAntes: false,
      terminaDespues: false,
      prioridad: null,
      evento: evento('2026-11-10T10:00:00-03:00', '2026-11-10T11:00:00-03:00'),
    }
  }
  const inicioMin = extra.inicioMin === undefined ? null : extra.inicioMin
  return {
    clave: `t-${titulo}`,
    tipo: 'tarea',
    titulo,
    inicioMin,
    finMin: inicioMin === null ? null : Math.min(inicioMin + 30, 1440),
    puntual: false,
    estado: extra.estado ?? 'PENDIENTE',
    prioridad: extra.prioridad ?? null,
    tarea: tarea({ id: extra.id ?? 1, titulo, prioridad: extra.prioridad ?? null }),
  }
}

describe('ordenarElementos', () => {
  const ordenar = (lista: ElementoDia[]) => [...lista].sort(ordenarElementos).map((e) => e.titulo)

  it('lo que tiene hora va antes que lo que no', () => {
    expect(ordenar([elemento({ tipo: 'tarea', titulo: 'sin' }), elemento({ tipo: 'tarea', titulo: 'con', inicioMin: 900 })])).toEqual(['con', 'sin'])
  })

  it('eventos y tareas con hora se mezclan por minuto de inicio', () => {
    expect(
      ordenar([
        elemento({ tipo: 'tarea', titulo: 'a las 10', inicioMin: 600 }),
        elemento({ tipo: 'evento', titulo: 'a las 9', inicioMin: 540 }),
        elemento({ tipo: 'tarea', titulo: 'a las 8', inicioMin: 480 }),
      ]),
    ).toEqual(['a las 8', 'a las 9', 'a las 10'])
  })

  it('a la misma hora, el evento va antes que la tarea y luego por título', () => {
    expect(
      ordenar([
        elemento({ tipo: 'tarea', titulo: 'tarea', inicioMin: 600 }),
        elemento({ tipo: 'evento', titulo: 'B evento', inicioMin: 600 }),
        elemento({ tipo: 'evento', titulo: 'A evento', inicioMin: 600 }),
      ]),
    ).toEqual(['A evento', 'B evento', 'tarea'])
  })

  it('las tareas sin hora van por prioridad y luego por id', () => {
    expect(
      ordenar([
        elemento({ tipo: 'tarea', titulo: 'sin prioridad', prioridad: null, id: 1 }),
        elemento({ tipo: 'tarea', titulo: 'baja', prioridad: 'BAJA', id: 2 }),
        elemento({ tipo: 'tarea', titulo: 'alta 9', prioridad: 'ALTA', id: 9 }),
        elemento({ tipo: 'tarea', titulo: 'alta 3', prioridad: 'ALTA', id: 3 }),
        elemento({ tipo: 'tarea', titulo: 'media', prioridad: 'MEDIA', id: 4 }),
      ]),
    ).toEqual(['alta 3', 'alta 9', 'media', 'baja', 'sin prioridad'])
  })

  it('la continuación de un evento de ayer (empieza en 0) va primero', () => {
    expect(
      ordenar([
        elemento({ tipo: 'tarea', titulo: 'tarea', inicioMin: 60 }),
        elemento({ tipo: 'evento', titulo: 'continuación', inicioMin: 0 }),
      ]),
    ).toEqual(['continuación', 'tarea'])
  })
})

describe('recortarParaCelda', () => {
  const lista = (n: number) => Array.from({ length: n }, (_, i) => elemento({ tipo: 'tarea', titulo: `t${i}`, id: i }))

  it('vacío', () => {
    expect(recortarParaCelda([])).toEqual({ visibles: [], ocultos: 0 })
  })

  it('3 elementos caben todos', () => {
    const r = recortarParaCelda(lista(3))
    expect(r.visibles).toHaveLength(3)
    expect(r.ocultos).toBe(0)
  })

  it('4 elementos: 2 visibles y 2 ocultos', () => {
    const r = recortarParaCelda(lista(4))
    expect(r.visibles.map((e) => e.titulo)).toEqual(['t0', 't1'])
    expect(r.ocultos).toBe(2)
  })

  it('con otro máximo', () => {
    expect(recortarParaCelda(lista(5), 2)).toMatchObject({ ocultos: 4 })
    expect(recortarParaCelda(lista(5), 2).visibles).toHaveLength(1)
    expect(recortarParaCelda(lista(5), 5).ocultos).toBe(0)
  })
})

describe('textoHora', () => {
  const evt = (extra: Partial<Extract<ElementoDia, { tipo: 'evento' }>>): ElementoDia => ({
    ...(elemento({ tipo: 'evento' }) as Extract<ElementoDia, { tipo: 'evento' }>),
    ...extra,
  })

  it('tarea sin hora: null', () => {
    expect(textoHora(elemento({ tipo: 'tarea' }))).toBeNull()
  })

  it('tarea con hora: inicio–fin (30 minutos por defecto)', () => {
    expect(textoHora(elemento({ tipo: 'tarea', inicioMin: 570 }))).toBe('09:30–10:00')
  })

  it('una tarea que termina a las 24:00 se escribe 00:00', () => {
    expect(textoHora(elemento({ tipo: 'tarea', inicioMin: 1425 }))).toBe('23:45–00:00')
  })

  it('evento normal', () => {
    expect(textoHora(evt({ inicioMin: 540, finMin: 630 }))).toBe('09:00–10:30')
  })

  it('primer día de uno que sigue al día siguiente: desde 22:00 (no 22:00–00:00)', () => {
    const texto = textoHora(evt({ inicioMin: 1320, finMin: 1440, terminaDespues: true }))
    expect(texto).toBe('desde 22:00')
    expect(texto).not.toContain('24:00')
  })

  it('un evento que termina justo a medianoche conserva 22:00–00:00, nunca 24:00', () => {
    const texto = textoHora(evt({ inicioMin: 1320, finMin: 1440, terminaDespues: false }))
    expect(texto).toBe('22:00–00:00')
    expect(texto).not.toContain('24:00')
  })

  it('día intermedio: Todo el día', () => {
    expect(textoHora(evt({ inicioMin: 0, finMin: 1440, empiezaAntes: true, terminaDespues: true }))).toBe('Todo el día')
  })

  it('último día: hasta 02:00', () => {
    expect(textoHora(evt({ inicioMin: 0, finMin: 120, empiezaAntes: true }))).toBe('hasta 02:00')
  })
})

describe('etiquetaDia', () => {
  it('día vacío', () => {
    expect(etiquetaDia('2026-11-12', [], '2026-11-10')).toBe('jueves 12 de noviembre, sin elementos')
  })

  it('marca hoy y cuenta en singular y plural', () => {
    const lista = [
      elemento({ tipo: 'evento', titulo: 'a' }),
      elemento({ tipo: 'evento', titulo: 'b' }),
      elemento({ tipo: 'tarea', titulo: 'c' }),
    ]
    expect(etiquetaDia('2026-11-10', lista, '2026-11-10')).toBe('martes 10 de noviembre, hoy, 2 eventos, 1 tarea')
  })

  it('3 tareas en plural, sin eventos', () => {
    const lista = [1, 2, 3].map((id) => elemento({ tipo: 'tarea', titulo: `t${id}`, id }))
    expect(etiquetaDia('2026-11-11', lista, '2026-11-10')).toBe('miércoles 11 de noviembre, 3 tareas')
  })

  it('no cuenta las tareas CANCELADAS y sí las HECHAS', () => {
    const lista = [
      elemento({ tipo: 'tarea', titulo: 'hecha', estado: 'HECHO' }),
      elemento({ tipo: 'tarea', titulo: 'cancelada', estado: 'CANCELADO' }),
    ]
    expect(etiquetaDia('2026-11-10', lista, '2026-11-01')).toBe('martes 10 de noviembre, 1 tarea')
  })
})

describe('estadoDesdeUrl', () => {
  const HOY = '2026-11-10'

  it('sin parámetros: el mes de hoy y hoy', () => {
    expect(estadoDesdeUrl(null, null, HOY)).toEqual({ mes: '2026-11', dia: HOY })
  })

  it('otro mes sin día: el día 1', () => {
    expect(estadoDesdeUrl('2027-02', null, HOY)).toEqual({ mes: '2027-02', dia: '2027-02-01' })
  })

  it('mes inválido: cae al mes de hoy', () => {
    expect(estadoDesdeUrl('2026-13', null, HOY)).toEqual({ mes: '2026-11', dia: HOY })
    expect(estadoDesdeUrl('abc', null, HOY)).toEqual({ mes: '2026-11', dia: HOY })
  })

  it('día inválido o inexistente: la selección por defecto', () => {
    expect(estadoDesdeUrl('2026-11', '2026-02-30', HOY).dia).toBe(HOY)
    expect(estadoDesdeUrl('2026-11', 'xx', HOY).dia).toBe(HOY)
  })

  it('día fuera de la cuadrícula visible: la selección por defecto', () => {
    expect(estadoDesdeUrl('2026-11', '2027-03-15', HOY).dia).toBe(HOY)
    expect(estadoDesdeUrl('2027-02', '2026-11-10', HOY).dia).toBe('2027-02-01')
  })

  it('día de un mes vecino que sí está en la cuadrícula: se respeta', () => {
    expect(estadoDesdeUrl('2026-11', '2026-10-28', HOY).dia).toBe('2026-10-28')
    expect(estadoDesdeUrl('2026-11', '2026-12-03', HOY).dia).toBe('2026-12-03')
  })

  it('día del propio mes: se respeta', () => {
    expect(estadoDesdeUrl('2026-11', '2026-11-20', HOY)).toEqual({ mes: '2026-11', dia: '2026-11-20' })
  })
})

describe('diaDestino', () => {
  it('flechas: un día y una semana', () => {
    expect(diaDestino('2026-11-10', 'ArrowLeft')).toBe('2026-11-09')
    expect(diaDestino('2026-11-10', 'ArrowRight')).toBe('2026-11-11')
    expect(diaDestino('2026-11-10', 'ArrowUp')).toBe('2026-11-03')
    expect(diaDestino('2026-11-10', 'ArrowDown')).toBe('2026-11-17')
  })

  it('Inicio y Fin: lunes y domingo de esa semana', () => {
    expect(diaDestino('2026-11-10', 'Home')).toBe('2026-11-09')
    expect(diaDestino('2026-11-10', 'End')).toBe('2026-11-15')
    expect(diaDestino('2026-11-15', 'Home')).toBe('2026-11-09')
  })

  it('RePág y AvPág: mes anterior y siguiente, acotado', () => {
    expect(diaDestino('2026-11-10', 'PageUp')).toBe('2026-10-10')
    expect(diaDestino('2026-11-10', 'PageDown')).toBe('2026-12-10')
    expect(diaDestino('2026-01-31', 'PageDown')).toBe('2026-02-28')
  })

  it('cruza mes y año', () => {
    expect(diaDestino('2026-11-30', 'ArrowDown')).toBe('2026-12-07')
    expect(diaDestino('2026-12-31', 'ArrowRight')).toBe('2027-01-01')
    expect(diaDestino('2027-01-01', 'ArrowLeft')).toBe('2026-12-31')
    expect(diaDestino('2026-12-15', 'PageDown')).toBe('2027-01-15')
  })

  it('una tecla ajena no mueve', () => {
    expect(diaDestino('2026-11-10', 'a')).toBeNull()
    expect(diaDestino('2026-11-10', 'Enter')).toBeNull()
  })
})

describe('textoHoraCelda', () => {
  const evt = (extra: Partial<Extract<ElementoDia, { tipo: 'evento' }>>): ElementoDia => ({
    ...(elemento({ tipo: 'evento' }) as Extract<ElementoDia, { tipo: 'evento' }>),
    ...extra,
  })

  it('solo la hora de inicio, o nada si la tarea no tiene hora', () => {
    expect(textoHoraCelda(elemento({ tipo: 'tarea' }))).toBeNull()
    expect(textoHoraCelda(elemento({ tipo: 'tarea', inicioMin: 570 }))).toBe('09:30')
    expect(textoHoraCelda(evt({ inicioMin: 1320, finMin: 1440, terminaDespues: true }))).toBe('22:00')
  })

  it('días intermedio y último de un evento largo: sin hora (va en el title y en el panel)', () => {
    expect(textoHoraCelda(evt({ inicioMin: 0, finMin: 1440, empiezaAntes: true, terminaDespues: true }))).toBeNull()
    expect(textoHoraCelda(evt({ inicioMin: 0, finMin: 120, empiezaAntes: true }))).toBeNull()
  })
})

// --- Vista semanal (9b) ---

const SEMANA = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']

describe('textoHora: tramo de un día entero', () => {
  it('un evento de 00:00 a 00:00 del día siguiente dice «Todo el día», no «00:00–00:00»', () => {
    const e = evento('2026-12-08T00:00:00-03:00', '2026-12-09T00:00:00-03:00')
    const [elemento] = elementosPorDia(SEMANA, [e], []).get('2026-12-08') ?? []
    expect(textoHora(elemento as ElementoDia)).toBe('Todo el día')
  })
})

describe('vistaDesdeUrl / semanaDesdeUrl', () => {
  it('solo «semana» elige la semana; lo demás es el mes', () => {
    expect(vistaDesdeUrl('semana')).toBe('semana')
    expect(vistaDesdeUrl('mes')).toBe('mes')
    expect(vistaDesdeUrl(null)).toBe('mes')
    expect(vistaDesdeUrl('Semana')).toBe('mes')
    expect(vistaDesdeUrl('xyz')).toBe('mes')
  })

  it('un día válido da su semana de lunes a domingo', () => {
    expect(semanaDesdeUrl('2026-12-10', '2026-11-10')).toEqual({ dia: '2026-12-10', dias: SEMANA })
  })

  it('un día inválido o ausente cae a hoy', () => {
    for (const valor of [null, '', '2026-02-30', 'abc', '2026-12-1']) {
      const { dia, dias } = semanaDesdeUrl(valor, '2026-11-10')
      expect(dia).toBe('2026-11-10')
      expect(dias[0]).toBe('2026-11-09')
    }
  })
})

describe('diaDestinoSemana', () => {
  it('flechas ±1 día, Inicio y Fin = lunes y domingo, RePág y AvPág ±1 semana', () => {
    expect(diaDestinoSemana('2026-12-10', 'ArrowLeft')).toBe('2026-12-09')
    expect(diaDestinoSemana('2026-12-10', 'ArrowRight')).toBe('2026-12-11')
    expect(diaDestinoSemana('2026-12-10', 'Home')).toBe('2026-12-07')
    expect(diaDestinoSemana('2026-12-10', 'End')).toBe('2026-12-13')
    expect(diaDestinoSemana('2026-12-10', 'PageUp')).toBe('2026-12-03')
    expect(diaDestinoSemana('2026-12-10', 'PageDown')).toBe('2026-12-17')
  })

  it('las flechas salen de la semana por el lunes y el domingo; ↑ ↓ y otras teclas no mueven', () => {
    expect(diaDestinoSemana('2026-12-07', 'ArrowLeft')).toBe('2026-12-06')
    expect(diaDestinoSemana('2026-12-13', 'ArrowRight')).toBe('2026-12-14')
    expect(diaDestinoSemana('2026-12-31', 'ArrowRight')).toBe('2027-01-01')
    expect(diaDestinoSemana('2026-12-10', 'ArrowUp')).toBeNull()
    expect(diaDestinoSemana('2026-12-10', 'ArrowDown')).toBeNull()
    expect(diaDestinoSemana('2026-12-10', 'a')).toBeNull()
  })
})

describe('repartirDia / esDeFranja', () => {
  const del = (mapa: Map<string, ElementoDia[]>, dia: string) => repartirDia(mapa.get(dia) ?? [])

  it('una tarea sin hora va a la franja y una con hora a la línea de tiempo', () => {
    const mapa = elementosPorDia(SEMANA, [], [
      tarea({ fecha: '2026-12-08', titulo: 'Sin hora' }),
      tarea({ fecha: '2026-12-08', titulo: 'Con hora', horaInicio: '14:00:00', horaFin: '15:00:00' }),
    ])
    const { sinHora, conHora } = del(mapa, '2026-12-08')
    expect(sinHora.map((e) => e.titulo)).toEqual(['Sin hora'])
    expect(conHora.map((e) => e.titulo)).toEqual(['Con hora'])
  })

  it('un evento de menos de 24 h que cruza la medianoche va a la línea de tiempo en los dos días', () => {
    const guardia = evento('2026-12-09T22:00:00-03:00', '2026-12-10T06:00:00-03:00')
    const mapa = elementosPorDia(SEMANA, [guardia], [])
    expect(del(mapa, '2026-12-09').conHora[0]).toMatchObject({ inicioMin: 1320, finMin: 1440, terminaDespues: true })
    expect(del(mapa, '2026-12-10').conHora[0]).toMatchObject({ inicioMin: 0, finMin: 360, empiezaAntes: true })
    expect(del(mapa, '2026-12-09').sinHora).toHaveLength(0)
  })

  it('un evento de 23 h 59 min sigue en la línea de tiempo; uno de exactamente 24 h va a la franja', () => {
    const casi = evento('2026-12-08T09:00:00-03:00', '2026-12-09T08:59:00-03:00')
    const justo = evento('2026-12-11T09:00:00-03:00', '2026-12-12T09:00:00-03:00')
    const mapa = elementosPorDia(SEMANA, [casi, justo], [])
    expect(del(mapa, '2026-12-08').conHora).toHaveLength(1)
    expect(del(mapa, '2026-12-11').sinHora).toHaveLength(1)
    expect(del(mapa, '2026-12-12').sinHora).toHaveLength(1)
    expect(del(mapa, '2026-12-12').conHora).toHaveLength(0)
  })

  it('un evento de tres días va a la franja en los tres', () => {
    const congreso = evento('2026-12-08T09:00:00-03:00', '2026-12-10T18:00:00-03:00')
    const mapa = elementosPorDia(SEMANA, [congreso], [])
    for (const dia of ['2026-12-08', '2026-12-09', '2026-12-10']) {
      expect(del(mapa, dia).sinHora).toHaveLength(1)
      expect(del(mapa, dia).conHora).toHaveLength(0)
    }
    const [primero] = mapa.get('2026-12-08') ?? []
    expect(esDeFranja(primero as ElementoDia)).toBe(true)
  })

  it('las HECHAS se quedan y las CANCELADAS no llegan', () => {
    const mapa = elementosPorDia(SEMANA, [], [
      tarea({ fecha: '2026-12-08', estado: 'HECHO' }),
      tarea({ fecha: '2026-12-08', estado: 'CANCELADO' }),
    ])
    expect(del(mapa, '2026-12-08').sinHora.map((e) => e.tipo === 'tarea' && e.estado)).toEqual(['HECHO'])
  })

  it('conserva el orden del día en cada parte', () => {
    const mapa = elementosPorDia(SEMANA, [evento('2026-12-08T09:00:00-03:00', '2026-12-08T10:00:00-03:00', { titulo: 'B' })], [
      tarea({ fecha: '2026-12-08', titulo: 'A', horaInicio: '08:00:00' }),
      tarea({ fecha: '2026-12-08', titulo: 'C', horaInicio: '11:00:00' }),
    ])
    expect(del(mapa, '2026-12-08').conHora.map((e) => e.titulo)).toEqual(['A', 'B', 'C'])
  })
})

describe('rangoDeLaSemana', () => {
  const conHora = (mapa: Map<string, ElementoDia[]>) => SEMANA.map((d) => repartirDia(mapa.get(d) ?? []).conHora)

  it('sin nada con hora: 08–21', () => {
    expect(rangoDeLaSemana(conHora(elementosPorDia(SEMANA, [], [tarea({ fecha: '2026-12-08' })])))).toEqual({ inicioHora: 8, finHora: 21 })
  })

  it('una tarea a las 07:30 lo abre a las 07; una guardia nocturna lo lleva a 00–24', () => {
    expect(rangoDeLaSemana(conHora(elementosPorDia(SEMANA, [], [tarea({ fecha: '2026-12-08', horaInicio: '07:30:00' })])))).toEqual({
      inicioHora: 7,
      finHora: 21,
    })
    const guardia = evento('2026-12-09T22:00:00-03:00', '2026-12-10T06:00:00-03:00')
    expect(rangoDeLaSemana(conHora(elementosPorDia(SEMANA, [guardia], [])))).toEqual({ inicioHora: 0, finHora: 24 })
  })

  it('un evento largo (franja) no estira el rango', () => {
    const congreso = evento('2026-12-08T09:00:00-03:00', '2026-12-10T18:00:00-03:00')
    expect(rangoDeLaSemana(conHora(elementosPorDia(SEMANA, [congreso], [])))).toEqual({ inicioHora: 8, finHora: 21 })
  })
})

describe('minutoInicialSemana y offsetInicialSemana (H-30)', () => {
  const conHora = (eventos: Evento[], tareas: Tarea[]) => {
    const mapa = elementosPorDia(SEMANA, eventos, tareas)
    return SEMANA.map((d) => repartirDia(mapa.get(d) ?? []).conHora)
  }
  const ahora = new Date('2026-12-08T15:10:00-03:00')

  it('si la semana contiene hoy: la hora actual, aunque haya eventos antes', () => {
    const mañana = evento('2026-12-08T09:00:00-03:00', '2026-12-08T10:00:00-03:00')
    expect(minutoInicialSemana(SEMANA, '2026-12-08', ahora, conHora([mañana], []))).toBe(15 * 60 + 10)
  })

  it('si no contiene hoy: el primer elemento con hora de la semana', () => {
    const tarde = evento('2026-12-10T15:00:00-03:00', '2026-12-10T16:00:00-03:00')
    const mañana = tarea({ fecha: '2026-12-09', horaInicio: '10:30:00', horaFin: '11:00:00' })
    expect(minutoInicialSemana(SEMANA, '2026-11-01', ahora, conHora([tarde], [mañana]))).toBe(10 * 60 + 30)
  })

  it('no cuenta el tramo que continúa desde el día anterior (arranca a las 00:00)', () => {
    const guardia = evento('2026-12-10T22:00:00-03:00', '2026-12-11T02:00:00-03:00')
    const tarde = evento('2026-12-09T15:00:00-03:00', '2026-12-09T16:00:00-03:00')
    expect(minutoInicialSemana(SEMANA, '2026-11-01', ahora, conHora([guardia, tarde], []))).toBe(15 * 60)
    // Solo la guardia: el viernes es continuación (se ignora) y queda el jueves a las 22:00.
    expect(minutoInicialSemana(SEMANA, '2026-11-01', ahora, conHora([guardia], []))).toBe(22 * 60)
  })

  it('sin nada con hora (tareas sin hora, evento largo): las 08:00', () => {
    const congreso = evento('2026-12-08T09:00:00-03:00', '2026-12-10T18:00:00-03:00')
    expect(minutoInicialSemana(SEMANA, '2026-11-01', ahora, conHora([congreso], [tarea({ fecha: '2026-12-08' })]))).toBe(8 * 60)
    expect(minutoInicialSemana(SEMANA, '2026-11-01', ahora, conHora([], []))).toBe(8 * 60)
  })

  it('el desplazamiento deja una hora de contexto, sin pasar del inicio ni del fin del rango', () => {
    const rango = { inicioHora: 8, finHora: 21 }
    expect(offsetInicialSemana(15 * 60, rango)).toBe(6 * PX_POR_HORA_SEMANA) // 14:00 → 6 h bajo las 08:00
    expect(offsetInicialSemana(8 * 60 + 20, rango)).toBe(0) // no sube de las 08:00
    expect(offsetInicialSemana(23 * 60, rango)).toBe(13 * PX_POR_HORA_SEMANA) // no pasa de las 21:00
    expect(offsetInicialSemana(22 * 60, { inicioHora: 0, finHora: 24 })).toBe(21 * PX_POR_HORA_SEMANA)
  })
})

describe('textos de los bloques de la semana', () => {
  const unDia = (eventos: Evento[], tareas: Tarea[], dia: string) => elementosPorDia(SEMANA, eventos, tareas).get(dia) ?? []

  it('para lectores: tipo y hora completa, o «sin hora»', () => {
    const [ev] = unDia([evento('2026-12-08T09:00:00-03:00', '2026-12-08T10:00:00-03:00')], [], '2026-12-08')
    const [ta] = unDia([], [tarea({ fecha: '2026-12-08' })], '2026-12-08')
    expect(tipoYHoraParaLector(ev as ElementoDia)).toBe('Evento, 09:00–10:00')
    expect(tipoYHoraParaLector(ta as ElementoDia)).toBe('Tarea, sin hora')
  })

  it('title: tipo en mayúsculas, hora y título', () => {
    const [ev] = unDia([evento('2026-12-09T22:00:00-03:00', '2026-12-10T06:00:00-03:00', { titulo: 'Guardia' })], [], '2026-12-10')
    const [ta] = unDia([], [tarea({ fecha: '2026-12-08', titulo: 'Pagar' })], '2026-12-08')
    expect(tituloDeBloque(ev as ElementoDia)).toBe('EVENTO · hasta 06:00 — Guardia')
    expect(tituloDeBloque(ta as ElementoDia)).toBe('TAREA — Pagar')
  })

  it('hora corta: inicio, «desde» el primer día y «hasta» el siguiente', () => {
    const guardia = evento('2026-12-09T22:00:00-03:00', '2026-12-10T06:00:00-03:00')
    const mapa = elementosPorDia(SEMANA, [guardia], [tarea({ fecha: '2026-12-08', horaInicio: '09:30:00' })])
    const primero = (dia: string) => repartirDia(mapa.get(dia) ?? []).conHora[0] as ElementoConHora
    expect(textoHoraBloque(primero('2026-12-08'))).toBe('09:30')
    expect(textoHoraBloque(primero('2026-12-09'))).toBe('desde 22:00')
    expect(textoHoraBloque(primero('2026-12-10'))).toBe('hasta 06:00')
  })

  it('lineasDeTitulo: al menos una; resta la línea de la hora', () => {
    expect(lineasDeTitulo(24, false)).toBe(1)
    expect(lineasDeTitulo(24, true)).toBe(1)
    expect(lineasDeTitulo(48, true)).toBe(1)
    expect(lineasDeTitulo(48, false)).toBe(2)
    expect(lineasDeTitulo(96, true)).toBe(4)
  })
})

describe('etiquetaEditarEvento (9c)', () => {
  const tramo = (inicio: string, fin: string, dia: string) => {
    const e = elementosPorDia([dia], [evento(inicio, fin, { titulo: 'Reunión' })], []).get(dia)?.[0]
    if (!e || e.tipo !== 'evento') throw new Error('sin tramo')
    return e
  }

  it.each([
    ['2026-11-10T09:00:00-03:00', '2026-11-10T10:00:00-03:00', '2026-11-10', 'Editar evento: Reunión, 09:00–10:00'],
    ['2026-11-10T00:00:00-03:00', '2026-11-11T00:00:00-03:00', '2026-11-10', 'Editar evento: Reunión, Todo el día'],
    ['2026-11-10T22:00:00-03:00', '2026-11-11T06:00:00-03:00', '2026-11-10', 'Editar evento: Reunión, desde 22:00'],
    ['2026-11-10T22:00:00-03:00', '2026-11-11T06:00:00-03:00', '2026-11-11', 'Editar evento: Reunión, hasta 06:00'],
  ])('%s → %s en el día %s', (inicio, fin, dia, texto) => {
    expect(etiquetaEditarEvento(tramo(inicio, fin, dia))).toBe(texto)
  })
})

describe('eventoDelClic y esClicEnHueco (9c)', () => {
  function armar() {
    const raiz = document.createElement('button')
    raiz.innerHTML = `
      <span data-testid="numero">15</span>
      <span data-evento-id="42"><svg data-testid="flecha"></svg><span data-testid="titulo">Reunión</span></span>
      <span data-bloque data-testid="tarea">Pagar</span>
      <span data-testid="mas">+2 más</span>`
    document.body.append(raiz)
    const q = (id: string) => raiz.querySelector(`[data-testid="${id}"]`) as Element
    return { raiz, q }
  }

  it('el chip de un evento (o un hijo suyo) da su id', () => {
    const { raiz, q } = armar()
    expect(eventoDelClic(raiz.querySelector('[data-evento-id]'), raiz)).toBe(42)
    expect(eventoDelClic(q('titulo'), raiz)).toBe(42)
    expect(eventoDelClic(q('flecha'), raiz)).toBe(42)
    raiz.remove()
  })

  it('el número, una tarea, «+N más», el botón mismo o nada: null', () => {
    const { raiz, q } = armar()
    expect(eventoDelClic(q('numero'), raiz)).toBeNull()
    expect(eventoDelClic(q('tarea'), raiz)).toBeNull()
    expect(eventoDelClic(q('mas'), raiz)).toBeNull()
    expect(eventoDelClic(raiz, raiz)).toBeNull()
    expect(eventoDelClic(null, raiz)).toBeNull()
    raiz.remove()
  })

  it('un chip fuera de la raíz no cuenta', () => {
    const { raiz } = armar()
    const otro = document.createElement('span')
    otro.setAttribute('data-evento-id', '7')
    document.body.append(otro)
    expect(eventoDelClic(otro, raiz)).toBeNull()
    raiz.remove()
    otro.remove()
  })

  it('esClicEnHueco: el fondo sí; botones, bloques y eventos no', () => {
    const fondo = document.createElement('div')
    fondo.innerHTML = `<div data-bloque><span data-testid="t">Tarea</span></div><button>Editar</button><span data-evento-id="3"><i data-testid="e"></i></span>`
    document.body.append(fondo)
    expect(esClicEnHueco(fondo)).toBe(true)
    expect(esClicEnHueco(fondo.querySelector('[data-testid="t"]'))).toBe(false)
    expect(esClicEnHueco(fondo.querySelector('button'))).toBe(false)
    expect(esClicEnHueco(fondo.querySelector('[data-testid="e"]'))).toBe(false)
    expect(esClicEnHueco(null)).toBe(false)
    fondo.remove()
  })
})

describe('horaDesdePosicion (9c)', () => {
  const rango = { inicioHora: 8, finHora: 21 }

  it.each([
    [0, 8 * 60],
    [23.9, 8 * 60],
    [24, 8 * 60 + 30],
    [47.9, 8 * 60 + 30],
    [48, 9 * 60],
    [96, 10 * 60],
  ])('y = %f px → %i min (redondea hacia abajo a 30 min)', (y, minutos) => {
    expect(horaDesdePosicion(y, rango, PX_POR_HORA_SEMANA)).toBe(minutos)
  })

  it('la última franja del rango es la última hora menos 30 min, también por debajo del borde', () => {
    const alto = (rango.finHora - rango.inicioHora) * PX_POR_HORA_SEMANA
    expect(horaDesdePosicion(alto - 1, rango, PX_POR_HORA_SEMANA)).toBe(20 * 60 + 30)
    expect(horaDesdePosicion(alto, rango, PX_POR_HORA_SEMANA)).toBe(20 * 60 + 30)
    expect(horaDesdePosicion(alto + 100, rango, PX_POR_HORA_SEMANA)).toBe(20 * 60 + 30)
  })

  it('por encima del borde superior: la primera hora', () => {
    expect(horaDesdePosicion(-5, rango, PX_POR_HORA_SEMANA)).toBe(8 * 60)
  })

  it('rango extendido a 00–24: de 00:00 a 23:30, nunca 24:00', () => {
    const completo = { inicioHora: 0, finHora: 24 }
    expect(horaDesdePosicion(0, completo, PX_POR_HORA_SEMANA)).toBe(0)
    expect(horaDesdePosicion(1151, completo, PX_POR_HORA_SEMANA)).toBe(23 * 60 + 30)
    expect(horaDesdePosicion(1152, completo, PX_POR_HORA_SEMANA)).toBe(23 * 60 + 30)
  })
})

describe('tareas puntuales (T1)', () => {
  const unDia = (tareas: Tarea[], dia: string) => elementosPorDia(SEMANA, [], tareas).get(dia) ?? []

  it('elementosPorDia: inicio sin fin es puntual y su fin es su inicio', () => {
    const [p] = unDia([tarea({ fecha: '2026-12-08', horaInicio: '17:00:00' })], '2026-12-08')
    expect(p).toMatchObject({ tipo: 'tarea', puntual: true, inicioMin: 1020, finMin: 1020 })
  })

  it('con fin posterior no es puntual; sin hora tampoco', () => {
    const [conFin, sinHora] = unDia(
      [tarea({ fecha: '2026-12-08', horaInicio: '17:00:00', horaFin: '18:00:00' }), tarea({ fecha: '2026-12-08', titulo: 'Z' })],
      '2026-12-08',
    )
    expect(conFin).toMatchObject({ puntual: false, finMin: 1080 })
    expect(sinHora).toMatchObject({ puntual: false, inicioMin: null })
  })

  it('textoHora es «17:00» (no un rango) y el lector dice «a las 17:00»', () => {
    const p = unDia([tarea({ fecha: '2026-12-08', horaInicio: '17:00:00' })], '2026-12-08')[0] as ElementoDia
    expect(textoHora(p)).toBe('17:00')
    expect(tipoYHoraParaLector(p)).toBe('Tarea, a las 17:00')
    expect(tituloDeBloque(p)).toMatch(/^TAREA · 17:00 — /)
  })

  it('va a la línea de tiempo, no a la franja «Sin hora»', () => {
    const { conHora, sinHora } = repartirDia(unDia([tarea({ fecha: '2026-12-08', horaInicio: '17:00:00' })], '2026-12-08'))
    expect(conHora).toHaveLength(1)
    expect(sinHora).toHaveLength(0)
  })

  it('amplía el rango de la semana con su banda: a las 21:00, hasta las 22', () => {
    const { conHora } = repartirDia(unDia([tarea({ fecha: '2026-12-08', horaInicio: '21:00:00' })], '2026-12-08'))
    expect(rangoDeLaSemana([conHora])).toEqual({ inicioHora: 8, finHora: 22 })
  })
})
