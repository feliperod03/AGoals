import { nombreDe } from '@/features/jerarquia/candidatosVinculo'
import type { Idea } from '@/types/idea'

type Nombres = readonly { id: number; nombre: string }[] | undefined

/** Texto de un vínculo: «Proyecto: X», «Objetivo: Y» o «Suelta». Con la lista sin cargar, «n.º N». */
export function textoVinculoDe(proyectoId: number | null, objetivoId: number | null, proyectos: Nombres, objetivos: Nombres): string {
  if (proyectoId !== null) return `Proyecto: ${nombreDe(proyectos, proyectoId)}`
  if (objetivoId !== null) return `Objetivo: ${nombreDe(objetivos, objetivoId)}`
  return 'Suelta'
}

/** Texto del vínculo de una idea. */
export function textoVinculo(idea: Idea, proyectos: Nombres, objetivos: Nombres): string {
  return textoVinculoDe(idea.proyectoId, idea.objetivoId, proyectos, objetivos)
}
