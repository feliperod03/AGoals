import { useMemo } from 'react'

import { Campo } from '@/components/Campo'
import { opcionesVinculo } from '@/features/jerarquia/candidatosPadre'
import type { ItemJerarquico } from '@/features/jerarquia/tipos'
import { useObjetivos, useProyectos } from '@/features/jerarquia/useListasVinculo'
import { CAMPO } from './estilos'
import type { VinculoTarea } from './formularioTarea'

interface Props {
  vinculo: VinculoTarea
  alCambiar: (vinculo: VinculoTarea) => void
}

/**
 * Campos «Proyecto» y «Objetivo» de una tarea NUEVA (S3b): el vínculo viaja en su mismo POST. Viven aparte para que las
 * listas solo se pidan al crear (al editar se usa «Proyecto y objetivo…»). Solo ofrecen lo que ya está en el servidor.
 */
export function CamposVinculo({ vinculo, alCambiar }: Props) {
  const proyectos = useProyectos()
  const objetivos = useObjetivos()
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Selector
        id="tarea-proyecto"
        etiqueta="Proyecto"
        plural="proyectos"
        consulta={proyectos}
        elegido={vinculo.proyectoId}
        alElegir={(proyectoId) => alCambiar({ ...vinculo, proyectoId })}
      />
      <Selector
        id="tarea-objetivo"
        etiqueta="Objetivo"
        plural="objetivos"
        consulta={objetivos}
        elegido={vinculo.objetivoId}
        alElegir={(objetivoId) => alCambiar({ ...vinculo, objetivoId })}
      />
    </div>
  )
}

function Selector({
  id,
  etiqueta,
  plural,
  consulta,
  elegido,
  alElegir,
}: {
  id: string
  etiqueta: 'Proyecto' | 'Objetivo'
  plural: string
  consulta: { data: ItemJerarquico[] | undefined; isError: boolean }
  elegido: number | null
  alElegir: (id: number | null) => void
}) {
  // Manda `data` y no `isError`: sin conexión la lista de la copia está, aunque su refresco haya fallado, y sirve.
  const { data } = consulta
  const nota = data
    ? undefined
    : consulta.isError
      ? `No se pudo cargar la lista de ${plural}; puedes guardar sin ${etiqueta.toLowerCase()}.`
      : `Cargando ${plural}…`
  const opciones = useMemo(() => opcionesVinculo(data, elegido, etiqueta), [data, elegido, etiqueta])
  return (
    <Campo id={id} etiqueta={etiqueta} ayuda={nota}>
      <select
        id={id}
        className={CAMPO}
        disabled={!data}
        aria-describedby={nota ? `${id}-ayuda` : undefined}
        value={elegido === null ? '' : String(elegido)}
        onChange={(e) => alElegir(e.target.value === '' ? null : Number(e.target.value))}
      >
        <option value="">Sin {etiqueta.toLowerCase()}</option>
        {opciones.map((o) => (
          <option key={o.id} value={String(o.id)}>
            {o.texto}
          </option>
        ))}
      </select>
    </Campo>
  )
}
