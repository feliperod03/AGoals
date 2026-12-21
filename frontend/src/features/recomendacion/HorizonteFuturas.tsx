import { TACTIL } from '@/components/ui/tactil'
import { cn } from '@/lib/utils'
import { HORIZONTES, type Horizonte } from './useRecomendacion'

interface Props {
  /** `null` = interruptor apagado. */
  horizonte: Horizonte | null
  alEncender: (encendido: boolean) => void
  alElegir: (dias: Horizonte) => void
  deshabilitado: boolean
}

const FOCO = 'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'

/** Interruptor «Incluir tareas de los próximos días»; el selector de N solo aparece con el interruptor encendido. */
export function HorizonteFuturas({ horizonte, alEncender, alElegir, deshabilitado }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <label htmlFor="incluir-futuras" className={cn('inline-flex items-center gap-2 text-sm', TACTIL)}>
        <input
          id="incluir-futuras"
          type="checkbox"
          role="switch"
          checked={horizonte !== null}
          disabled={deshabilitado}
          onChange={(e) => alEncender(e.target.checked)}
          className={cn('size-4 accent-acc', FOCO)}
        />
        Incluir tareas de los próximos días
      </label>
      {horizonte !== null && (
        <select
          aria-label="Cantidad de días"
          value={horizonte}
          disabled={deshabilitado}
          onChange={(e) => alElegir(Number(e.target.value) as Horizonte)}
          className={cn('h-10 rounded-xl border border-input bg-background px-3 text-sm text-tx', FOCO)}
        >
          {HORIZONTES.map((n) => (
            <option key={n} value={n}>
              {n} días
            </option>
          ))}
        </select>
      )}
    </div>
  )
}
