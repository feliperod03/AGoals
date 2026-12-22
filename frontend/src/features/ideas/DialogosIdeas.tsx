import { BorrarIdeaDialog } from './BorrarIdeaDialog'
import { ConcluirIdeaDialog } from './ConcluirIdeaDialog'
import type { AccionesIdeas } from './useAccionesIdeas'

/** Concluir y borrar; se montan una sola vez en la página (crear y editar se hacen en la hoja, `/ideas/:id`). */
export function DialogosIdeas({ acciones }: { acciones: AccionesIdeas }) {
  return (
    <>
      <ConcluirIdeaDialog concluir={acciones.concluir} />
      <BorrarIdeaDialog borrado={acciones.borrado} />
    </>
  )
}
