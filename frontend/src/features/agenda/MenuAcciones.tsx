import { Ellipsis } from 'lucide-react'

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { PULSAR } from '@/components/ui/pulsar'
import { TACTIL_CUADRADO } from '@/components/ui/tactil'
import { cn } from '@/lib/utils'
import type { Tarea } from '@/types/tarea'
import { esTareaAbierta, puedePosponer } from './formularioTarea'
import type { Acciones } from './useAccionesTarea'

const FOCO = 'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'

/** Menú "Acciones de «título»": recordatorio (solo abiertas), agendar para hoy (solo si la página pasa `alAgendar`), agregar subtarea (solo abiertas), posponer (solo abiertas con fecha), proyecto y objetivo (cualquier tarea), cancelar o reactivar, y borrar. */
export function MenuAcciones({ tarea, acciones, alAgendar }: { tarea: Tarea; acciones: Acciones; alAgendar?: (tarea: Tarea) => void }) {
  const cancelada = tarea.estado === 'CANCELADO'
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Acciones de «${tarea.titulo}»`}
        disabled={acciones.pendiente}
        className={cn('inline-flex size-9 shrink-0 items-center justify-center rounded-full text-mut hover:bg-muted disabled:opacity-60', TACTIL_CUADRADO, PULSAR, FOCO)}
      >
        <Ellipsis className="size-5" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {alAgendar && <DropdownMenuItem onSelect={() => alAgendar(tarea)}>Agendar para hoy</DropdownMenuItem>}
        {esTareaAbierta(tarea) && (
          <DropdownMenuItem onSelect={() => acciones.pedirSubtarea(tarea)}>Agregar subtarea</DropdownMenuItem>
        )}
        {puedePosponer(tarea) && <DropdownMenuItem onSelect={() => acciones.pedirPosponer(tarea)}>Posponer</DropdownMenuItem>}
        <DropdownMenuItem onSelect={() => acciones.pedirVinculo(tarea)}>Proyecto y objetivo…</DropdownMenuItem>
        {esTareaAbierta(tarea) && <DropdownMenuItem onSelect={() => acciones.pedirRecordatorio(tarea)}>Recordatorio…</DropdownMenuItem>}
        {cancelada ? (
          <DropdownMenuItem onSelect={() => acciones.ejecutar('reactivar', tarea)}>Reactivar</DropdownMenuItem>
        ) : (
          <DropdownMenuItem onSelect={() => acciones.ejecutar('cancelar', tarea)}>Marcar como cancelada</DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => acciones.pedirBorrado(tarea)}>Borrar</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
