import type { Estado, Prioridad } from '@/types/tarea'

/** Textos de estado y prioridad para lectores de pantalla y etiquetas (los chips visibles tienen los suyos). */
export const TEXTO_ESTADO: Record<Estado, string> = {
  PENDIENTE: 'Pendiente',
  EN_PROGRESO: 'En progreso',
  EN_PAUSA: 'En pausa',
  HECHO: 'Hecha',
  CANCELADO: 'Cancelada',
}

export const TEXTO_PRIORIDAD: Record<Prioridad, string> = { ALTA: 'alta', MEDIA: 'media', BAJA: 'baja' }
