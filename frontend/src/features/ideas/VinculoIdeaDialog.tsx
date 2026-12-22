import { useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '@/components/ui/dialog'
import { CampoVinculoIdea, type ListaVinculable, type VinculoElegido } from './CampoVinculoIdea'
import type { TipoVinculoIdea } from './formulario'

interface Props {
  abierto: boolean
  /** El vínculo vigente de la idea. */
  actual: { tipo: TipoVinculoIdea; id: number | null }
  proyectos: ListaVinculable
  objetivos: ListaVinculable
  alGuardar: (tipo: TipoVinculoIdea, id: number | null) => void
  alCerrar: () => void
}

/** «Ligada a…» de la hoja: elige proyecto, objetivo o ninguno. Al aceptar se guarda en el acto (no espera al autoguardado). */
export function VinculoIdeaDialog({ abierto, actual, proyectos, objetivos, alGuardar, alCerrar }: Props) {
  const selectorAbierto = useRef(false)
  return (
    <Dialog open={abierto} onOpenChange={(open) => !open && alCerrar()}>
      <DialogContent onEscapeKeyDown={(e) => selectorAbierto.current && e.preventDefault()}>
        {abierto && <Contenido actual={actual} proyectos={proyectos} objetivos={objetivos} alGuardar={alGuardar} alCerrar={alCerrar} selectorAbierto={selectorAbierto} />}
      </DialogContent>
    </Dialog>
  )
}

function Contenido({ actual, proyectos, objetivos, alGuardar, alCerrar, selectorAbierto }: Omit<Props, 'abierto'> & { selectorAbierto: React.MutableRefObject<boolean> }) {
  const [vinculo, setVinculo] = useState<VinculoElegido>({ tipo: actual.tipo, id: actual.id, nombre: null })
  const [falta, setFalta] = useState<string | null>(null)

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (vinculo.tipo !== 'ninguno' && vinculo.id === null) {
          setFalta(`Elige un ${vinculo.tipo}`)
          return
        }
        alGuardar(vinculo.tipo, vinculo.tipo === 'ninguno' ? null : vinculo.id)
      }}
    >
      <div>
        <DialogTitle>Ligada a</DialogTitle>
        <DialogDescription>Un proyecto, un objetivo o ninguno. Se guarda al aceptar.</DialogDescription>
      </div>
      <CampoVinculoIdea
        vinculo={vinculo}
        original={actual}
        alCambiar={(v) => {
          setFalta(null)
          setVinculo(v)
        }}
        proyectos={proyectos}
        objetivos={objetivos}
        bloqueado={false}
        selectorAbierto={selectorAbierto}
        falta={falta}
      />
      <DialogFooter>
        <Button type="button" variant="secondary" onClick={alCerrar}>
          Cancelar
        </Button>
        <Button type="submit">Aceptar</Button>
      </DialogFooter>
    </form>
  )
}
