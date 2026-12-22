import { useMemo, type MutableRefObject } from 'react'

import { candidatosParaTarea, nombreDe } from '@/features/jerarquia/candidatosVinculo'
import type { ItemJerarquico } from '@/features/jerarquia/tipos'
import type { TipoVinculoIdea } from './formulario'
import { SelectorVinculo } from './SelectorVinculo'

/** Proyectos u objetivos entre los que elegir; `lista` es `undefined` mientras cargan o si fallaron. */
export interface ListaVinculable {
  lista: ItemJerarquico[] | undefined
  error: boolean
}

/** El vínculo es UN solo par `{tipo, id}`: así es imposible armar un request con proyecto y objetivo a la vez. */
export interface VinculoElegido {
  tipo: TipoVinculoIdea
  id: number | null
  nombre: string | null
}

interface Props {
  vinculo: VinculoElegido
  /** El vínculo con que se abrió: volver a su tipo recupera su id. */
  original: { tipo: TipoVinculoIdea; id: number | null }
  alCambiar: (vinculo: VinculoElegido) => void
  proyectos: ListaVinculable
  objetivos: ListaVinculable
  bloqueado: boolean
  /** Lo escribe el selector: con la lista abierta, Escape cierra solo la lista y no el diálogo. */
  selectorAbierto: MutableRefObject<boolean>
  /** Error de validación («Elige un proyecto»). */
  falta: string | null
}

const NOMBRE_TIPO = { proyecto: 'proyectos', objetivo: 'objetivos' } as const

/** «Ligada a»: Ninguno / Proyecto / Objetivo con búsqueda. Lo comparten el diálogo de crear y el de la hoja. */
export function CampoVinculoIdea({ vinculo, original, alCambiar, proyectos, objetivos, bloqueado, selectorAbierto, falta }: Props) {
  const listas = { proyecto: proyectos, objetivo: objetivos }
  const disponible = (tipo: 'proyecto' | 'objetivo') => listas[tipo].lista !== undefined && !listas[tipo].error
  // Con un vínculo vigente cuya lista no está disponible, el campo entero queda quieto: se reenvía el original, nunca a ciegas.
  const vigente = vinculo.tipo === 'ninguno' ? null : vinculo.tipo
  const campoBloqueado = bloqueado || (vigente !== null && !disponible(vigente))

  function nota(tipo: 'proyecto' | 'objetivo'): string | undefined {
    if (disponible(tipo)) return undefined
    const plural = NOMBRE_TIPO[tipo]
    return listas[tipo].error ? `No se pudo cargar la lista de ${plural}.` : `Cargando ${plural}…`
  }

  function cambiarTipo(tipo: TipoVinculoIdea) {
    // Volver al tipo original recupera su id; cualquier otro empieza sin elegir.
    alCambiar({ tipo, id: tipo === original.tipo ? original.id : null, nombre: null })
  }

  const lista = vigente ? listas[vigente].lista : undefined
  const originalDelTipo = vigente !== null && vigente === original.tipo ? original.id : null
  const candidatos = useMemo(() => (lista ? candidatosParaTarea(lista, originalDelTipo) : undefined), [lista, originalDelTipo])
  const nombreVigente = vinculo.id === null ? null : (vinculo.nombre ?? nombreDe(lista, vinculo.id))

  return (
    <fieldset className="flex flex-col gap-2" disabled={campoBloqueado}>
      <legend className="mb-1 text-sm font-medium">Ligada a</legend>
      <div className="flex flex-wrap gap-4">
        <Radio valor="ninguno" etiqueta="Ninguno" elegido={vinculo.tipo} alElegir={cambiarTipo} />
        <Radio valor="proyecto" etiqueta="Proyecto" elegido={vinculo.tipo} alElegir={cambiarTipo} deshabilitado={!disponible('proyecto')} />
        <Radio valor="objetivo" etiqueta="Objetivo" elegido={vinculo.tipo} alElegir={cambiarTipo} deshabilitado={!disponible('objetivo')} />
      </div>
      {vigente === null && (nota('proyecto') || nota('objetivo')) && (
        <p className="text-xs text-mut">{[nota('proyecto'), nota('objetivo')].filter(Boolean).join(' ')}</p>
      )}
      {vigente !== null && (
        <SelectorVinculo
          key={vigente}
          tipo={vigente}
          nombreActual={nombreVigente}
          idActual={vinculo.id}
          candidatos={candidatos}
          deshabilitado={campoBloqueado}
          nota={nota(vigente) ? `${nota(vigente)} Se conserva el vínculo actual.` : undefined}
          abiertoRef={selectorAbierto}
          alElegir={(id, nombre) => alCambiar({ tipo: vigente, id, nombre })}
        />
      )}
      {falta && (
        <p role="alert" className="text-xs text-tx">
          {falta}
        </p>
      )}
    </fieldset>
  )
}

function Radio({
  valor,
  etiqueta,
  elegido,
  alElegir,
  deshabilitado = false,
}: {
  valor: TipoVinculoIdea
  etiqueta: string
  elegido: TipoVinculoIdea
  alElegir: (tipo: TipoVinculoIdea) => void
  deshabilitado?: boolean
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="radio" name="idea-ligada-a" value={valor} checked={elegido === valor} disabled={deshabilitado && elegido !== valor} onChange={() => alElegir(valor)} className="accent-acc" />
      {etiqueta}
    </label>
  )
}
