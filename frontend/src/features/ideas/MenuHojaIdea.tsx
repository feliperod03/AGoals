import { Ellipsis } from 'lucide-react'

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { PULSAR } from '@/components/ui/pulsar'
import { TACTIL_CUADRADO } from '@/components/ui/tactil'
import { cn } from '@/lib/utils'
import type { EstadoIdea } from '@/types/idea'

interface Props {
  estado: EstadoIdea
  deshabilitado: boolean
  alLigar: () => void
  alConcluir: () => void
  alReabrir: () => void
  alBorrar: () => void
}

/** «⋯» de la hoja: Ligada a, Concluir o Reabrir, y Borrar. */
export function MenuHojaIdea({ estado, deshabilitado, alLigar, alConcluir, alReabrir, alBorrar }: Props) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Acciones de la idea"
        disabled={deshabilitado}
        className={cn('inline-flex size-9 shrink-0 items-center justify-center rounded-full text-mut hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60', TACTIL_CUADRADO, PULSAR)}
      >
        <Ellipsis className="size-5" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={alLigar}>Ligada a…</DropdownMenuItem>
        {estado === 'PLANTEADA' && <DropdownMenuItem onSelect={alConcluir}>Concluir</DropdownMenuItem>}
        {estado === 'CONCLUIDA' && <DropdownMenuItem onSelect={alReabrir}>Reabrir</DropdownMenuItem>}
        <DropdownMenuItem onSelect={alBorrar}>Borrar</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
