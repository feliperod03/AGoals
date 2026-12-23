import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '@/components/ui/dialog'
import { formatearDiaMes, formatearFechaHoraCorta, formatearHora } from '@/lib/fechas'
import type { Prioridad } from '@/types/tarea'
import type { Pendiente, PendienteIdea } from './tipos'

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

function detalles(e: Pendiente): string[] {
  if (e.tipo === 'idea') return e.cuerpo.descripcion?.trim() ? [e.cuerpo.descripcion.trim()] : []
  const c = e.cuerpo
  const lineas: string[] = []
  if (c.padreId != null) lineas.push('Subtarea')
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

interface PropsFila {
  elemento: Pendiente
  enviando: boolean
  alDescartar: () => void
  alReintentar: () => void
  alSeguir?: () => void
}

function Fila({ elemento: e, enviando, alDescartar, alReintentar, alSeguir }: PropsFila) {
  const [confirmando, setConfirmando] = useState(false)
  const titulo = e.cuerpo.titulo.trim() || 'Sin título'
  const estado = enviando ? 'Enviando…' : e.rechazo ? `No se pudo enviar: ${e.rechazo.mensaje}` : 'Esperando conexión'
  return (
    <li className="rounded-xl border border-line bg-card p-3">
      <p className="text-xs font-medium tracking-wide text-mut uppercase">{e.tipo === 'tarea' ? 'Tarea' : 'Idea'}</p>
      <p className="font-medium break-words text-tx">{titulo}</p>
      {detalles(e).map((linea, i) => (
        <p key={i} className="text-sm break-words whitespace-pre-line text-mut">
          {linea}
        </p>
      ))}
      <p className="mt-1 text-xs text-mut">Anotada el {formatearFechaHoraCorta(e.creadoEn)}</p>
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
