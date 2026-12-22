import { useMemo, useSyncExternalStore } from 'react'

import { nuevaEnMarcha } from './autoguardado'
import { suscribirBorradores, versionBorradores } from './avisoBorradores'
import { borradoresNuevos, type Borrador } from './borrador'
import { tituloDerivado } from './fusion'

// Ideas nuevas: el token identifica a UNA hoja nueva (su borrador vive en `nueva-<token>`).

export function nuevoToken(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}

export interface OfertaBorrador {
  token: string
  borrador: Borrador
  /** El título escrito o, si falta, el que se derivaría de la descripción. */
  resumen: string
}

export const resumenDeBorrador = (b: Borrador): string => (b.local.titulo.trim() !== '' ? b.local.titulo.trim() : tituloDerivado(b.local.descripcion))

/**
 * El borrador de una idea nueva que quedó sin guardar y se puede ofrecer: el más reciente que NO tenga un controlador
 * vivo. Con un POST en vuelo (o por enviar) su controlador sigue en el registro y no se ofrece (A1: saldría un segundo
 * POST); si el POST falla, el controlador se libera y el borrador pasa a ofrecerse.
 */
export function borradorNuevoOfrecible(usuarioId: number): OfertaBorrador | null {
  for (const { token, borrador } of borradoresNuevos(usuarioId)) {
    if (!nuevaEnMarcha(usuarioId, token)) return { token, borrador, resumen: resumenDeBorrador(borrador) }
  }
  return null
}

/** Lo mismo, pero se actualiza solo cuando cambian los borradores o los controladores de ideas nuevas. */
export function useBorradorNuevoOfrecible(usuarioId: number | undefined): OfertaBorrador | null {
  const version = useSyncExternalStore(suscribirBorradores, versionBorradores)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` es lo que invalida la lectura del almacenamiento
  return useMemo(() => (usuarioId === undefined ? null : borradorNuevoOfrecible(usuarioId)), [usuarioId, version])
}
