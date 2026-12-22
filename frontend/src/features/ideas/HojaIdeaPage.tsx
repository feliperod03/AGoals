import { useParams } from 'react-router-dom'

import { useSesion } from '@/features/sesion/useSesion'
import { HojaIdea } from './HojaIdea'
import { IdeaNoEncontrada } from './IdeaNoEncontrada'

/** Ruta `/ideas/:id`. Un id que no es un número entero positivo es «no encontrada», sin llamar al servidor. */
export function HojaIdeaPage() {
  const { id: parametro } = useParams()
  const sesion = useSesion()
  const id = parametro !== undefined && /^\d+$/.test(parametro) ? Number(parametro) : null
  if (id === null || id <= 0 || !Number.isSafeInteger(id)) return <IdeaNoEncontrada />
  if (!sesion.data) return null
  // `key`: al pasar de una idea a otra se monta una hoja nueva (estado propio, foco y diálogos limpios).
  return <HojaIdea key={id} id={id} usuarioId={sesion.data.id} />
}
