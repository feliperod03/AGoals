import type { CamposIdea } from './campos'
import { avisarBorradores } from './avisoBorradores'

// Borrador local de una idea (localStorage): la red de seguridad de la hoja. Clave por usuario e idea. Todo con
// try/catch: localStorage puede no existir, estar lleno o bloqueado, y la hoja sigue guardando igual.

const VERSION = 1
const PREFIJO = 'agoals:idea-borrador:'

export interface Borrador {
  v: typeof VERSION
  /** Lo que tenía el servidor cuando se empezó a escribir (para la fusión). */
  base: CamposIdea
  /** Lo escrito. */
  local: CamposIdea
  /**
   * Lo último que se mandó al servidor sin recibir respuesta (un corte de red o un 5xx pudo ocurrir DESPUÉS de que el
   * servidor lo aplicara). Al volver a abrir, si el servidor coincide con esto, no es un cambio ajeno.
   */
  enviado?: CamposIdea
  guardadoEn: string
}

/** El id de una idea, o `nueva-<token>` para el borrador de una idea que aún no se creó. */
export type ClaveBorrador = number | string

const clave = (usuarioId: number, ideaId: ClaveBorrador) => `${PREFIJO}${usuarioId}:${ideaId}`
const PREFIJO_NUEVA = 'nueva-'
export const claveDeNueva = (token: string) => `${PREFIJO_NUEVA}${token}`

function almacen(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

const esVinculo = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v))

function esCampos(c: unknown): c is CamposIdea {
  if (typeof c !== 'object' || c === null) return false
  const o = c as Record<string, unknown>
  return typeof o.titulo === 'string' && typeof o.descripcion === 'string' && typeof o.conclusion === 'string' && esVinculo(o.proyectoId) && esVinculo(o.objetivoId)
}

export function leerBorrador(usuarioId: number, ideaId: ClaveBorrador): Borrador | null {
  try {
    const texto = almacen()?.getItem(clave(usuarioId, ideaId))
    if (!texto) return null
    const dato: unknown = JSON.parse(texto)
    if (typeof dato !== 'object' || dato === null) return null
    const o = dato as Record<string, unknown>
    if (o.v !== VERSION || !esCampos(o.base) || !esCampos(o.local) || typeof o.guardadoEn !== 'string') return null
    return { v: VERSION, base: o.base, local: o.local, ...(esCampos(o.enviado) ? { enviado: o.enviado } : {}), guardadoEn: o.guardadoEn }
  } catch {
    return null
  }
}

/** `false` si no se pudo escribir (cuota llena, modo privado...): la hoja avisa que no hay copia en este dispositivo. */
export function escribirBorrador(usuarioId: number, ideaId: ClaveBorrador, base: CamposIdea, local: CamposIdea, enviado: CamposIdea | null = null, ahora = new Date()): boolean {
  try {
    const a = almacen()
    if (!a) return false
    const b: Borrador = { v: VERSION, base, local, ...(enviado ? { enviado } : {}), guardadoEn: ahora.toISOString() }
    a.setItem(clave(usuarioId, ideaId), JSON.stringify(b))
    if (typeof ideaId === 'string') avisarBorradores()
    return true
  } catch {
    return false
  }
}

export function borrarBorrador(usuarioId: number, ideaId: ClaveBorrador): void {
  try {
    const a = almacen()
    const habia = typeof ideaId === 'string' && a?.getItem(clave(usuarioId, ideaId)) != null
    a?.removeItem(clave(usuarioId, ideaId))
    if (habia) avisarBorradores()
  } catch {
    // Nada que hacer: sin acceso al almacenamiento no hay borrador que borrar.
  }
}

/** Ids de las ideas de este usuario con borrador (la lista marca esas filas como «Sin guardar»). */
export function idsConBorrador(usuarioId: number): Set<number> {
  const ids = new Set<number>()
  try {
    const a = almacen()
    if (!a) return ids
    const prefijo = `${PREFIJO}${usuarioId}:`
    for (let i = 0; i < a.length; i++) {
      const k = a.key(i)
      if (!k?.startsWith(prefijo)) continue
      const id = Number(k.slice(prefijo.length))
      if (Number.isInteger(id) && leerBorrador(usuarioId, id)) ids.add(id)
    }
  } catch {
    // Sin acceso: ninguna fila se marca.
  }
  return ids
}

export interface BorradorDeNueva {
  token: string
  borrador: Borrador
}

/** Borradores de ideas nuevas que no llegaron a guardarse, el más reciente primero. */
export function borradoresNuevos(usuarioId: number): BorradorDeNueva[] {
  const r: BorradorDeNueva[] = []
  try {
    const a = almacen()
    if (!a) return r
    const prefijo = `${PREFIJO}${usuarioId}:${PREFIJO_NUEVA}`
    for (let i = 0; i < a.length; i++) {
      const k = a.key(i)
      if (!k?.startsWith(prefijo)) continue
      const token = k.slice(prefijo.length)
      const borrador = leerBorrador(usuarioId, claveDeNueva(token))
      if (borrador) r.push({ token, borrador })
    }
  } catch {
    // Sin acceso: no se ofrece nada.
  }
  return r.sort((x, y) => y.borrador.guardadoEn.localeCompare(x.borrador.guardadoEn))
}
