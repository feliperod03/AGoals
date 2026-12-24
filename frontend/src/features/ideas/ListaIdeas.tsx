import { CircleCheck, Lightbulb } from 'lucide-react'
import { Link } from 'react-router-dom'

import { PULSAR_FONDO } from '@/components/ui/pulsar'
import type { ItemJerarquico } from '@/features/jerarquia/tipos'
import { formatearFechaCorta } from '@/lib/fechas'
import { cn } from '@/lib/utils'
import type { Idea } from '@/types/idea'
import { FOCO } from '@/features/cofre/estilos'
import { fechaDeOrden } from './filtros'
import { MenuAccionesIdea } from './MenuAccionesIdea'
import type { AccionesIdeas } from './useAccionesIdeas'
import { textoVinculo } from './vinculo'

interface Props {
  ideas: Idea[]
  /** `undefined` si la lista no cargó: el vínculo se rotula con «n.º N». */
  proyectos: ItemJerarquico[] | undefined
  objetivos: ItemJerarquico[] | undefined
  acciones: AccionesIdeas
  /** Ideas con cambios sin guardar en este dispositivo (borrador local). */
  conBorrador: ReadonlySet<number>
  /** Se llama al abrir una fila (la página guarda el scroll). */
  alAbrir: () => void
}

/** Lista compacta: cada fila abre la hoja de la idea. La descripción completa solo se ve en la hoja (la búsqueda sí la mira). */
export function ListaIdeas({ ideas, proyectos, objetivos, acciones, conBorrador, alAbrir }: Props) {
  return (
    <ul className="flex flex-col">
      {ideas.map((idea) => (
        <FilaIdea key={idea.id} idea={idea} vinculo={textoVinculo(idea, proyectos, objetivos)} acciones={acciones} sinGuardar={conBorrador.has(idea.id)} alAbrir={alAbrir} />
      ))}
    </ul>
  )
}

function FilaIdea({ idea, vinculo, acciones, sinGuardar, alAbrir }: { idea: Idea; vinculo: string; acciones: AccionesIdeas; sinGuardar: boolean; alAbrir: () => void }) {
  const concluida = idea.estado === 'CONCLUIDA'
  const Icono = concluida ? CircleCheck : Lightbulb
  return (
    <li data-fila-idea={idea.id} className="border-b border-line last:border-b-0">
      <div className="flex items-start gap-2 py-1">
        {/* El enlace ocupa toda la fila (44 px de alto como mínimo en táctil); el menú es su hermano, no está dentro. */}
        <Link
          to={`/ideas/${idea.id}`}
          state={{ desdeLista: true }}
          onClick={alAbrir}
          className={cn('flex min-w-0 flex-1 flex-col gap-1 rounded-xl py-2 pointer-coarse:min-h-11', FOCO, PULSAR_FONDO)}
        >
          <span className="font-medium break-words">{idea.titulo}</span>
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-mut">
            {/* Estado en texto además del ícono: no depende solo del color. */}
            <span className="inline-flex items-center gap-1">
              <Icono className={concluida ? 'size-4 text-mut' : 'size-4 text-gold'} aria-hidden="true" />
              {concluida ? 'Concluida' : 'Planteada'}
            </span>
            <span>{vinculo}</span>
            <span>
              {concluida ? 'Cerrada el' : 'Creada el'} {formatearFechaCorta(fechaDeOrden(idea))}
            </span>
            {sinGuardar && <span className="font-medium text-tx">Sin guardar</span>}
          </span>
          {idea.descripcion && <span className="line-clamp-2 text-sm break-words whitespace-pre-line text-mut">{idea.descripcion}</span>}
        </Link>
        <MenuAccionesIdea idea={idea} acciones={acciones} />
      </div>
    </li>
  )
}
