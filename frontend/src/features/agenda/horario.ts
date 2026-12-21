import { formatearHoraDelDia, minutosDeHora, recortarEventoAlDia } from '@/lib/fechas'
import type { Evento } from '@/types/evento'
import type { Estado, Prioridad, Tarea } from '@/types/tarea'
import { TEXTO_ESTADO, TEXTO_PRIORIDAD } from './textosTarea'

// Lógica pura de la planificación por horas: qué rango se dibuja y dónde va cada bloque.

export const HORA_INICIO_DEFECTO = 8
export const HORA_FIN_DEFECTO = 21
export const PX_POR_HORA = 56
/**
 * Una tarea puntual (hora de inicio sin hora de fin) no dura nada, pero se dibuja como una marca de ~28 px de alto.
 * Para repartir columnas y calcular el rango se le da una banda centrada en su minuto: `inicio ± MARGEN_PUNTUAL_MIN`.
 */
export const MARGEN_PUNTUAL_MIN = 15
/** Un bloque nunca se dibuja ni se considera más corto que esto (así los cortos siguen siendo legibles). */
export const DURACION_MINIMA_VISUAL_MIN = 30

export interface Rango {
  inicioHora: number
  finHora: number
}

export interface Bloque {
  clave: string
  tipo: 'tarea' | 'evento'
  titulo: string
  inicioMin: number
  finMin: number
  estado?: Estado
  prioridad: Prioridad | null
  /** La tarea original (solo en bloques de tipo tarea), para poder editarla desde la planificación. */
  tarea?: Tarea
  /** Tarea puntual: hora de inicio sin hora de fin. Se dibuja como marca, no como bloque. */
  puntual?: boolean
}

/** Lo que `distribuirSolapes` le agrega a cada bloque: su columna dentro del grupo de solapes y cuántas hay. */
export interface Colocacion {
  columna: number
  totalColumnas: number
}

export type BloqueColocado = Bloque & Colocacion

/** Lo mínimo que necesitan el rango y el reparto de solapes: los minutos y si es una marca puntual. */
interface ConMinutos {
  inicioMin: number
  finMin: number
  puntual?: boolean
}

/** Tramo (en minutos, dentro del día) que ocupa un elemento al dibujarse: la banda de una puntual, o el bloque con su mínimo visual. */
function tramoVisual(b: ConMinutos): { desde: number; hasta: number } {
  if (b.puntual) return { desde: Math.max(b.inicioMin - MARGEN_PUNTUAL_MIN, 0), hasta: Math.min(b.inicioMin + MARGEN_PUNTUAL_MIN, 1440) }
  return { desde: b.inicioMin, hasta: Math.max(b.finMin, b.inicioMin + DURACION_MINIMA_VISUAL_MIN) }
}

/** 08-21 por defecto; se amplía a horas enteras si algo cae fuera de ese tramo (una puntual cuenta con su banda). */
export function calcularRango(bloques: ConMinutos[]): Rango {
  let inicioHora = HORA_INICIO_DEFECTO
  let finHora = HORA_FIN_DEFECTO
  for (const b of bloques) {
    const inicioMin = b.puntual ? tramoVisual(b).desde : b.inicioMin
    const finMin = b.puntual ? tramoVisual(b).hasta : b.finMin
    inicioHora = Math.min(inicioHora, Math.floor(inicioMin / 60))
    finHora = Math.max(finHora, Math.ceil(finMin / 60))
  }
  return { inicioHora, finHora }
}

/** Posición y altura en píxeles de un bloque dentro de la línea de tiempo. */
export function posicionBloque(
  inicioMin: number,
  finMin: number,
  rango: Rango,
  pxPorHora: number = PX_POR_HORA,
): { top: number; height: number } {
  const porMinuto = pxPorHora / 60
  return {
    top: (inicioMin - rango.inicioHora * 60) * porMinuto,
    height: Math.max(finMin - inicioMin, DURACION_MINIMA_VISUAL_MIN) * porMinuto,
  }
}

/**
 * Coloca los bloques solapados lado a lado. Los que se tocan (aunque sea en cadena: A con B y
 * B con C) forman un grupo que reparte el ancho en las mismas columnas; cada bloque ocupa la
 * primera columna libre. Los bordes exactos no cuentan como choque. Para decidir el choque
 * un bloque dura al menos `DURACION_MINIMA_VISUAL_MIN` y una tarea puntual ocupa su banda (`tramoVisual`), porque
 * así se dibujan. Genérica: conserva los demás campos de cada bloque (el calendario semanal coloca sus propios
 * elementos, con el evento o la tarea dentro).
 */
export function distribuirSolapes<T extends ConMinutos>(bloques: T[]): (T & Colocacion)[] {
  const ordenados = [...bloques].sort((a, b) => {
    const ta = tramoVisual(a)
    const tb = tramoVisual(b)
    return ta.desde - tb.desde || tb.hasta - ta.hasta
  })

  const resultado: (T & Colocacion)[] = []
  let grupo: (T & Colocacion)[] = []
  let finColumnas: number[] = []
  let finGrupo = -Infinity

  const cerrarGrupo = () => {
    for (const b of grupo) b.totalColumnas = finColumnas.length
    resultado.push(...grupo)
    grupo = []
    finColumnas = []
  }

  for (const bloque of ordenados) {
    const { desde, hasta } = tramoVisual(bloque)
    if (desde >= finGrupo) cerrarGrupo()
    let columna = finColumnas.findIndex((f) => f <= desde)
    if (columna === -1) columna = finColumnas.length
    finColumnas[columna] = hasta
    finGrupo = Math.max(finGrupo, hasta)
    grupo.push({ ...bloque, columna, totalColumnas: 1 })
  }
  cerrarGrupo()
  return resultado
}

/** Una tarea es puntual si tiene hora de inicio y no tiene hora de fin posterior (un fin no posterior no debería llegar: el backend lo rechaza). */
export function esPuntual(horaInicio: string | null, horaFin: string | null): boolean {
  if (!horaInicio) return false
  return !horaFin || minutosDeHora(horaFin) <= minutosDeHora(horaInicio)
}

/** Fin de una tarea con hora: el suyo si es posterior al inicio; si no, el propio inicio (puntual: no dura nada). */
export function finDeTarea(horaInicio: string, horaFin: string | null): number {
  const inicio = minutosDeHora(horaInicio)
  const fin = horaFin ? minutosDeHora(horaFin) : inicio
  return Math.min(fin > inicio ? fin : inicio, 1440)
}

/**
 * Nombre accesible de la marca de una tarea puntual: «Tarea, a las 17:00, Pendiente, prioridad alta, Escribirle a X».
 * Sin prioridad se omite esa parte. Nunca lleva un rango («de… a…»).
 */
export function etiquetaPuntual(tarea: Pick<Tarea, 'titulo' | 'estado' | 'prioridad'>, inicioMin: number): string {
  const prioridad = tarea.prioridad ? `, prioridad ${TEXTO_PRIORIDAD[tarea.prioridad]}` : ''
  return `Tarea, a las ${formatearHoraDelDia(inicioMin)}, ${TEXTO_ESTADO[tarea.estado]}${prioridad}, ${tarea.titulo}`
}

/** Tareas con hora y eventos del día `fecha` como bloques en minutos (eventos recortados al día). */
export function armarBloques(tareasConHora: Tarea[], eventos: Evento[], fecha: string): Bloque[] {
  const bloques: Bloque[] = []
  for (const t of tareasConHora) {
    if (!t.horaInicio) continue
    bloques.push({
      clave: `tarea-${t.id}`,
      tipo: 'tarea',
      titulo: t.titulo,
      inicioMin: minutosDeHora(t.horaInicio),
      finMin: finDeTarea(t.horaInicio, t.horaFin),
      puntual: esPuntual(t.horaInicio, t.horaFin),
      estado: t.estado,
      prioridad: t.prioridad,
      tarea: t,
    })
  }
  for (const e of eventos) {
    const recorte = recortarEventoAlDia(e, fecha)
    if (!recorte) continue
    bloques.push({ clave: `evento-${e.id}`, tipo: 'evento', titulo: e.titulo, ...recorte, prioridad: e.prioridad })
  }
  return bloques
}
