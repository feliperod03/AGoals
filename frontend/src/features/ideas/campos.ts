import type { Idea, IdeaRequest } from '@/types/idea'
import { MAX_TITULO } from './formulario'

// Lógica pura de la hoja de ideas (sin React): los campos que se editan y cómo se arma el cuerpo del PUT.

/** Lo que la persona edita en la hoja. El estado (planteada/concluida) no se edita aquí: cambia con Concluir/Reabrir. */
export interface CamposIdea {
  titulo: string
  descripcion: string
  conclusion: string
  proyectoId: number | null
  objetivoId: number | null
}

export function camposDe(idea: Idea): CamposIdea {
  return {
    titulo: idea.titulo,
    descripcion: idea.descripcion ?? '',
    conclusion: idea.conclusion ?? '',
    proyectoId: idea.proyectoId,
    objetivoId: idea.objetivoId,
  }
}

export const tituloValido = (titulo: string) => titulo.trim() !== '' && titulo.trim().length <= MAX_TITULO

/** La conclusión se edita solo si la idea ya tiene una o está concluida (igual que `conclusionEditable`). */
export const conclusionEditableEn = (base: Pick<Idea, 'conclusion' | 'estado'>) => base.conclusion !== null || base.estado === 'CONCLUIDA'

/**
 * Lo que de verdad se mandaría al servidor, en forma de campos:
 * - título: el escrito (recortado) si es válido; si no, el último válido (P3);
 * - descripción: tal cual (un bloc de notas no se recorta); solo espacios = vacía;
 * - conclusión: la escrita (recortada) si el campo es editable; si no, la vigente (nunca se pierde por omisión).
 */
export function normalizar(local: CamposIdea, base: Idea): CamposIdea {
  return {
    titulo: tituloValido(local.titulo) ? local.titulo.trim() : base.titulo,
    descripcion: local.descripcion.trim() === '' ? '' : local.descripcion,
    conclusion: conclusionEditableEn(base) ? local.conclusion.trim() : (base.conclusion ?? ''),
    proyectoId: local.proyectoId,
    objetivoId: local.objetivoId,
  }
}

export function camposIguales(a: CamposIdea, b: CamposIdea): boolean {
  return (
    a.titulo === b.titulo &&
    a.descripcion === b.descripcion &&
    a.conclusion === b.conclusion &&
    a.proyectoId === b.proyectoId &&
    a.objetivoId === b.objetivoId
  )
}

/** ¿Lo escrito difiere de lo que tiene el servidor? Compara en la forma que se enviaría. */
export function hayCambios(local: CamposIdea, base: Idea): boolean {
  return !camposIguales(normalizar(local, base), camposDe(base))
}

/** Cuerpo del PUT: SIEMPRE los cinco campos (el PUT reemplaza todo), con el vínculo y la conclusión vigentes. */
export function cuerpoDe(local: CamposIdea, base: Idea): IdeaRequest {
  const n = normalizar(local, base)
  // Una idea no puede tener proyecto y objetivo a la vez: si por un error llegaran los dos, manda solo el proyecto.
  return {
    titulo: n.titulo,
    descripcion: n.descripcion === '' ? null : n.descripcion,
    proyectoId: n.proyectoId,
    objetivoId: n.proyectoId !== null ? null : n.objetivoId,
    conclusion: n.conclusion === '' ? null : n.conclusion,
  }
}
