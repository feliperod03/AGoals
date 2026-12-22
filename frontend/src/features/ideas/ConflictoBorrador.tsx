import { Button } from '@/components/ui/button'
import type { CamposIdea } from './campos'
import type { CampoEnConflicto } from './fusion'
import type { ConflictoHoja } from './autoguardado'
import { textoVinculoDe } from './vinculo'

type Nombres = readonly { id: number; nombre: string }[] | undefined

const ETIQUETA: Record<CampoEnConflicto, string> = { titulo: 'Título', descripcion: 'Descripción', conclusion: 'Conclusión', vinculo: 'Ligada a' }

function valorDe(c: CamposIdea, campo: CampoEnConflicto, proyectos: Nombres, objetivos: Nombres): string {
  if (campo === 'vinculo') return textoVinculoDe(c.proyectoId, c.objetivoId, proyectos, objetivos)
  // Completo: con notas largas que difieren al final, recortar haría que las dos versiones parezcan iguales.
  const texto = c[campo].trim()
  return texto === '' ? '(vacío)' : texto
}

interface Props {
  conflicto: ConflictoHoja
  local: CamposIdea
  proyectos: Nombres
  objetivos: Nombres
  alElegir: (eleccion: 'mias' | 'servidor') => void
}

/**
 * Una versión completa, seleccionable, en una caja con alto máximo y scroll propio. Es una región enfocable con el
 * teclado (Tab) para poder desplazarla con las flechas sin ratón.
 */
function Version({ titulo, campo, texto }: { titulo: string; campo: string; texto: string }) {
  return (
    <div className="min-w-0 rounded-lg bg-muted px-3 py-2">
      <p className="text-xs text-mut">{titulo}</p>
      <div
        role="region"
        tabIndex={0}
        aria-label={`${titulo}: ${campo}`}
        className="mt-1 max-h-48 overflow-y-auto rounded-sm break-words whitespace-pre-wrap select-text focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        {texto}
      </div>
    </div>
  )
}

/**
 * El mismo campo cambió aquí y en otro dispositivo. Sin fecha de modificación en el backend no se puede saber cuál es
 * más reciente: se muestran las dos versiones y elige la persona. Mientras tanto la hoja queda de solo lectura y no
 * sale nada al servidor.
 */
export function ConflictoBorrador({ conflicto, local, proyectos, objetivos, alElegir }: Props) {
  return (
    <section aria-labelledby="hoja-conflicto" className="mb-4 flex flex-col gap-3 rounded-xl border border-alta px-4 py-3 text-sm">
      <h2 id="hoja-conflicto" className="font-medium">
        Esta idea cambió en otro dispositivo
      </h2>
      <p className="text-mut">Cambiaste lo mismo aquí y allí. Elige qué versión conservar; lo demás ya quedó fusionado.</p>
      {conflicto.campos.map((campo) => (
        <div key={campo} className="flex flex-col gap-2">
          <p className="font-medium">{ETIQUETA[campo]}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Version titulo="Tu versión" campo={ETIQUETA[campo]} texto={valorDe(local, campo, proyectos, objetivos)} />
            <Version titulo="En el servidor" campo={ETIQUETA[campo]} texto={valorDe(conflicto.servidor, campo, proyectos, objetivos)} />
          </div>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => alElegir('mias')}>
          Quedarme con lo mío
        </Button>
        <Button type="button" variant="secondary" onClick={() => alElegir('servidor')}>
          Usar la del servidor
        </Button>
      </div>
    </section>
  )
}
