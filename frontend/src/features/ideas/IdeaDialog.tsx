import { useRef, useState } from 'react'
import { useForm } from 'react-hook-form'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '@/components/ui/dialog'
import { Campo } from '@/components/Campo'
import { ErrorDialogo } from '@/features/agenda/ErrorDialogo'
import { CAMPO } from '@/features/cofre/estilos'
import { CampoVinculoIdea, type ListaVinculable, type VinculoElegido } from './CampoVinculoIdea'
import { aRequestIdea, MAX_TITULO, valoresIniciales, type ValoresIdea } from './formulario'
import type { AccionesIdeas } from './useAccionesIdeas'

interface Props {
  acciones: AccionesIdeas
  proyectos: ListaVinculable
  objetivos: ListaVinculable
}

/** Diálogo para crear una idea (editar se hace en la hoja, `/ideas/:id`). Se monta de nuevo cada vez que se abre. */
export function IdeaDialog({ acciones, proyectos, objetivos }: Props) {
  const selectorAbierto = useRef(false)
  return (
    <Dialog open={acciones.dialogo} onOpenChange={(open) => !open && !acciones.guardando && acciones.cerrarDialogo()}>
      <DialogContent onEscapeKeyDown={(e) => selectorAbierto.current && e.preventDefault()}>
        {acciones.dialogo && <Formulario acciones={acciones} proyectos={proyectos} objetivos={objetivos} selectorAbierto={selectorAbierto} />}
      </DialogContent>
    </Dialog>
  )
}

const SIN_VINCULO: VinculoElegido = { tipo: 'ninguno', id: null, nombre: null }

function Formulario({ acciones, proyectos, objetivos, selectorAbierto }: Props & { selectorAbierto: React.MutableRefObject<boolean> }) {
  const { register, handleSubmit, formState: { errors } } = useForm<ValoresIdea>({ defaultValues: valoresIniciales() })
  const [vinculo, setVinculo] = useState<VinculoElegido>(SIN_VINCULO)
  const [falta, setFalta] = useState<string | null>(null)
  const bloqueado = acciones.guardando

  const enviar = handleSubmit((valores) => {
    if (vinculo.tipo !== 'ninguno' && vinculo.id === null) {
      setFalta(`Elige un ${vinculo.tipo}`)
      return
    }
    acciones.guardar(aRequestIdea({ ...valores, tipoVinculo: vinculo.tipo, vinculoId: vinculo.id }))
  })

  return (
    <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
      <div>
        <DialogTitle>Nueva idea</DialogTitle>
        <DialogDescription>Anota la idea antes de que se escape.</DialogDescription>
      </div>

      <Campo id="idea-titulo" etiqueta="Título" error={errors.titulo?.message}>
        <input
          id="idea-titulo"
          type="text"
          className={CAMPO}
          aria-invalid={errors.titulo ? true : undefined}
          aria-describedby={errors.titulo ? 'idea-titulo-error' : undefined}
          {...register('titulo', {
            validate: (v) => {
              if (!v.trim()) return 'El título es obligatorio'
              if (v.trim().length > MAX_TITULO) return `El título admite como máximo ${MAX_TITULO} caracteres`
              return true
            },
          })}
        />
      </Campo>

      <Campo id="idea-descripcion" etiqueta="Descripción">
        <textarea id="idea-descripcion" rows={3} className={CAMPO} {...register('descripcion')} />
      </Campo>

      <CampoVinculoIdea
        vinculo={vinculo}
        original={SIN_VINCULO}
        alCambiar={(v) => {
          setFalta(null)
          setVinculo(v)
        }}
        proyectos={proyectos}
        objetivos={objetivos}
        bloqueado={bloqueado}
        selectorAbierto={selectorAbierto}
        falta={falta}
      />

      <ErrorDialogo mensaje={acciones.errorGuardar} />

      <DialogFooter>
        <Button type="button" variant="secondary" onClick={acciones.cerrarDialogo} disabled={bloqueado}>
          Cancelar
        </Button>
        <Button type="submit" disabled={bloqueado}>
          {bloqueado ? 'Guardando…' : 'Guardar'}
        </Button>
      </DialogFooter>
    </form>
  )
}
