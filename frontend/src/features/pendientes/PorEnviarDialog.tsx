import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '@/components/ui/dialog'
import { formatearDiaMes, formatearFechaHoraCorta, formatearHora } from '@/lib/fechas'
import type { ObjetivoRequest } from '@/types/objetivo'
import type { ProyectoRequest } from '@/types/proyecto'
import type { Estado, Prioridad } from '@/types/tarea'
import type { Pendiente, PendienteIdea, TipoPendiente } from './tipos'

const PRIORIDAD: Record<Prioridad, string> = { ALTA: 'Prioridad alta', MEDIA: 'Prioridad media', BAJA: 'Prioridad baja' }

interface Props {
  abierto: boolean
  alCerrar: () => void
  elementos: Pendiente[]
  enviando: string | null
  alEnviarAhora: () => void
  alDescartar: (id: string) => void
  alReintentar: (id: string) => void
  /** Solo ideas: vuelve a su hoja para seguir escribiendo (la acción la pone quien monta, desde `ideas/`). */
  alSeguirEscribiendo?: (e: PendienteIdea) => void
  /** Por qué no se pudo «Seguir escribiendo» (si pasó). */
  motivo?: string | null
}

/** Lo anotado en este dispositivo que todavía no llegó al servidor, con su estado y qué hacer con cada uno. */
export function PorEnviarDialog({ abierto, alCerrar, elementos, enviando, alEnviarAhora, alDescartar, alReintentar, alSeguirEscribiendo, motivo }: Props) {
  const porEnviar = elementos.filter((e) => e.rechazo === null).length
  return (
    <Dialog open={abierto} onOpenChange={(open) => !open && alCerrar()}>
      <DialogContent>
        <div>
          <DialogTitle>Por enviar</DialogTitle>
          <DialogDescription>Está guardado en este dispositivo y se envía solo cuando hay conexión.</DialogDescription>
        </div>
        {motivo && (
          <p role="alert" className="mt-3 text-sm text-tx">
            {motivo}
          </p>
        )}
        <ul className="mt-4 flex flex-col gap-3">
          {elementos.map((e) => (
            <Fila
              key={e.id}
              elemento={e}
              enviando={enviando === e.id}
              alDescartar={() => alDescartar(e.id)}
              alReintentar={() => alReintentar(e.id)}
              alSeguir={e.tipo === 'idea' && alSeguirEscribiendo ? () => alSeguirEscribiendo(e) : undefined}
            />
          ))}
        </ul>
        <DialogFooter className="mt-4">
          <Button type="button" variant="secondary" onClick={alCerrar}>
            Cerrar
          </Button>
          <Button type="button" onClick={alEnviarAhora} disabled={porEnviar === 0}>
            Enviar ahora
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Cómo se nombra cada tipo en la fila. Un `Record`: TypeScript obliga a cubrir todos. */
const TEXTOS_TIPO: Record<TipoPendiente, { etiqueta: string; anotado: string; sinNombre: string }> = {
  tarea: { etiqueta: 'Tarea', anotado: 'Anotada el', sinNombre: 'Sin título' },
  idea: { etiqueta: 'Idea', anotado: 'Anotada el', sinNombre: 'Sin título' },
  proyecto: { etiqueta: 'Proyecto', anotado: 'Anotado el', sinNombre: 'Sin nombre' },
  objetivo: { etiqueta: 'Objetivo', anotado: 'Anotado el', sinNombre: 'Sin nombre' },
}

/** En masculino, como en las páginas de proyectos y objetivos (esta carpeta no importa de `jerarquia/`). */
const ESTADO: Record<Estado, string> = {
  PENDIENTE: 'Pendiente',
  EN_PROGRESO: 'En progreso',
  EN_PAUSA: 'En pausa',
  HECHO: 'Hecho',
  CANCELADO: 'Cancelado',
}

/** Tareas e ideas tienen `titulo`; proyectos y objetivos, `nombre`. */
function nombreDe(e: Pendiente): string {
  const texto = e.tipo === 'tarea' || e.tipo === 'idea' ? e.cuerpo.titulo : e.cuerpo.nombre
  return texto.trim() || TEXTOS_TIPO[e.tipo].sinNombre
}

function detallesJerarquicos(c: ProyectoRequest | ObjetivoRequest, subDe: string): string[] {
  const lineas: string[] = []
  if (c.padreId != null) lineas.push(subDe)
  if ('objetivoId' in c && c.objetivoId != null) lineas.push('Ligado a un objetivo')
  if (c.estado !== 'PENDIENTE') lineas.push(`Estado: ${ESTADO[c.estado]}`)
  if (c.prioridad) lineas.push(PRIORIDAD[c.prioridad])
  if (c.descripcion?.trim()) lineas.push(c.descripcion.trim())
  return lineas
}

function detalles(e: Pendiente): string[] {
  switch (e.tipo) {
    case 'idea':
      return e.cuerpo.descripcion?.trim() ? [e.cuerpo.descripcion.trim()] : []
    case 'proyecto':
      return detallesJerarquicos(e.cuerpo, 'Subproyecto')
    case 'objetivo':
      return detallesJerarquicos(e.cuerpo, 'Subobjetivo')
    case 'tarea': {
      const c = e.cuerpo
      const lineas: string[] = []
      if (c.padreId != null) lineas.push('Subtarea')
      if (c.proyectoId != null) lineas.push('Ligada a un proyecto')
      if (c.objetivoId != null) lineas.push('Ligada a un objetivo')
      if (c.fecha) {
        const horas = c.horaInicio ? ` · ${formatearHora(c.horaInicio)}${c.horaFin ? `–${formatearHora(c.horaFin)}` : ''}` : ''
        lineas.push(`Para el ${formatearDiaMes(c.fecha)}${horas}`)
      } else {
        lineas.push('Sin fecha (al cofre)')
      }
      if (c.prioridad) lineas.push(PRIORIDAD[c.prioridad])
      if (c.descripcion?.trim()) lineas.push(c.descripcion.trim())
      return lineas
    }
    default: {
      const desconocido: never = e
      return desconocido
    }
  }
}

interface PropsFila {
  elemento: Pendiente
  enviando: boolean
  alDescartar: () => void
  alReintentar: () => void
  alSeguir?: () => void
}

function Fila({ elemento: e, enviando, alDescartar, alReintentar, alSeguir }: PropsFila) {
  const [confirmando, setConfirmando] = useState(false)
  const titulo = nombreDe(e)
  const textos = TEXTOS_TIPO[e.tipo]
  const estado = enviando ? 'Enviando…' : e.rechazo ? `No se pudo enviar: ${e.rechazo.mensaje}` : 'Esperando conexión'
  return (
    <li className="rounded-xl border border-line bg-card p-3">
      <p className="text-xs font-medium tracking-wide text-mut uppercase">{textos.etiqueta}</p>
      <p className="font-medium break-words text-tx">{titulo}</p>
      {detalles(e).map((linea, i) => (
        <p key={i} className="text-sm break-words whitespace-pre-line text-mut">
          {linea}
        </p>
      ))}
      <p className="mt-1 text-xs text-mut">
        {textos.anotado} {formatearFechaHoraCorta(e.creadoEn)}
      </p>
      <p className={e.rechazo ? 'mt-1 text-sm text-tx' : 'mt-1 text-sm text-mut'}>{estado}</p>
      {confirmando ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <p className="text-sm text-tx">¿Descartar «{titulo}»? Se borra de este dispositivo y no se enviará.</p>
          <Button type="button" size="sm" variant="destructive" disabled={enviando} onClick={alDescartar}>
            Sí, descartar
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmando(false)}>
            No
          </Button>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap gap-2">
          {alSeguir && (
            <Button type="button" size="sm" variant="secondary" disabled={enviando} onClick={alSeguir}>
              Seguir escribiendo
            </Button>
          )}
          {e.rechazo && (
            <Button type="button" size="sm" variant="secondary" onClick={alReintentar}>
              Reintentar
            </Button>
          )}
          <Button type="button" size="sm" variant="ghost" disabled={enviando} onClick={() => setConfirmando(true)}>
            Descartar
          </Button>
        </div>
      )}
    </li>
  )
}
