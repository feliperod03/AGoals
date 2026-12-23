import { PREFIJO_COPIA } from '@/lib/almacenamiento'

// La copia de los datos del servidor en este dispositivo (S2): SEIS listas completas, una clave por lista
// (`agoals:copia:<usuarioId>:<lista>` = `{ v, en, datos }`, con `en` = `dataUpdatedAt` de la consulta). Es un duplicado:
// lo ilegible se ignora y se borra, y nunca desaloja nada (la cola y los borradores mandan; ver `lib/almacenamiento`).

/**
 * Versión del formato. SUBIRLA si cambia un DTO de las seis listas (Tarea, Evento, Recordatorio, Proyecto, Objetivo,
 * Idea): una copia de otra versión se descarta, así una copia vieja no puede romper el render.
 */
export const VERSION_COPIA = 1

/** Por encima de esto (caracteres del JSON) una lista no se guarda y se borra su copia vieja. */
export const TOPE_CARACTERES_COPIA = 1_000_000

export type NombreLista = 'tareas' | 'eventos' | 'recordatorios' | 'proyectos' | 'objetivos' | 'ideas'

export interface Copia {
  en: number
  datos: unknown[]
}

const esId = (v: unknown) => typeof v === 'number' && Number.isInteger(v)
const esTexto = (v: unknown) => typeof v === 'string'

/** Validación ligera por elemento: el id y su texto principal (lo mínimo para que el render no rompa). */
const VALIDOS: Record<NombreLista, (o: Record<string, unknown>) => boolean> = {
  tareas: (o) => esId(o.id) && esTexto(o.titulo),
  eventos: (o) => esId(o.id) && esTexto(o.titulo) && esTexto(o.fechaHoraInicio) && esTexto(o.fechaHoraFin),
  recordatorios: (o) => esId(o.id) && esTexto(o.fechaHora),
  proyectos: (o) => esId(o.id) && esTexto(o.nombre),
  objetivos: (o) => esId(o.id) && esTexto(o.nombre),
  ideas: (o) => esId(o.id) && esTexto(o.titulo),
}

export const claveCopia = (usuarioId: number, nombre: NombreLista) => `${PREFIJO_COPIA}${usuarioId}:${nombre}`

function almacen(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function esCopia(dato: unknown, nombre: NombreLista): dato is Copia & { v: number } {
  if (typeof dato !== 'object' || dato === null) return false
  const o = dato as Record<string, unknown>
  if (o.v !== VERSION_COPIA || typeof o.en !== 'number' || !Number.isFinite(o.en) || !Array.isArray(o.datos)) return false
  // Un solo elemento inválido descarta la lista entera: una lista a medias engañaría.
  return o.datos.every((e) => typeof e === 'object' && e !== null && VALIDOS[nombre](e as Record<string, unknown>))
}

export function borrarCopia(usuarioId: number, nombre: NombreLista): void {
  try {
    almacen()?.removeItem(claveCopia(usuarioId, nombre))
  } catch {
    // Nada que hacer.
  }
}

/** La copia legible de una lista, o `null`. Lo ilegible, de otra versión o inválido se borra. */
export function leerCopia(usuarioId: number, nombre: NombreLista): Copia | null {
  let texto: string | null | undefined
  try {
    texto = almacen()?.getItem(claveCopia(usuarioId, nombre))
  } catch {
    return null
  }
  if (!texto) return null
  try {
    const dato: unknown = JSON.parse(texto)
    if (esCopia(dato, nombre)) return { en: dato.en, datos: dato.datos }
  } catch {
    // Ilegible: se borra abajo.
  }
  borrarCopia(usuarioId, nombre)
  return null
}

export type ResultadoGuardar = 'guardada' | 'grande' | 'fallo'

/**
 * Guarda una lista. Por encima del tope no se guarda y se borra la vieja. Si `setItem` falla (cuota llena) no se
 * insiste ni se desaloja nada: la copia es lo de menor prioridad.
 */
export function guardarCopia(usuarioId: number, nombre: NombreLista, datos: unknown[], en: number): ResultadoGuardar {
  let texto: string
  try {
    texto = JSON.stringify({ v: VERSION_COPIA, en, datos })
  } catch {
    return 'fallo'
  }
  if (texto.length > TOPE_CARACTERES_COPIA) {
    borrarCopia(usuarioId, nombre)
    return 'grande'
  }
  try {
    const s = almacen()
    if (!s) return 'fallo'
    s.setItem(claveCopia(usuarioId, nombre), texto)
    return 'guardada'
  } catch {
    return 'fallo'
  }
}
