import { BorrarIdeaDialog } from './BorrarIdeaDialog'
import type { ListaVinculable } from './CampoVinculoIdea'
import { ConcluirIdeaDialog } from './ConcluirIdeaDialog'
import { IdeaDialog } from './IdeaDialog'
import type { AccionesIdeas } from './useAccionesIdeas'

/** Crear, concluir y borrar; se montan una sola vez en la página. */
export function DialogosIdeas({ acciones, proyectos, objetivos }: { acciones: AccionesIdeas; proyectos: ListaVinculable; objetivos: ListaVinculable }) {
  return (
    <>
      <IdeaDialog acciones={acciones} proyectos={proyectos} objetivos={objetivos} />
      <ConcluirIdeaDialog concluir={acciones.concluir} />
      <BorrarIdeaDialog borrado={acciones.borrado} />
    </>
  )
}
