import type { Ref, TextareaHTMLAttributes } from 'react'

import { cn } from '@/lib/utils'

interface Props extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange' | 'rows'> {
  value: string
  onChange: (valor: string) => void
  ref?: Ref<HTMLTextAreaElement>
}

/**
 * Área de texto que se agranda sola con lo escrito, sin JavaScript de medición: una réplica invisible del texto ocupa
 * la misma celda de una grilla y manda el alto. Así el alto nunca pasa por `height: auto` (con textos largos eso hace
 * saltar el scroll de la página) y pegar mucho texto no mueve nada. La clase de texto, relleno y borde va a las dos.
 */
export function TextoAutoajustable({ value, onChange, className, ref, ...resto }: Props) {
  return (
    <div className="grid">
      {/* El salto final hace que una última línea vacía también cuente para el alto. */}
      <div aria-hidden="true" data-replica className={cn(className, 'invisible col-start-1 row-start-1 min-w-0 break-words whitespace-pre-wrap')}>
        {value}
        {'\n'}
      </div>
      <textarea
        ref={ref}
        rows={1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(className, 'col-start-1 row-start-1 min-w-0 resize-none overflow-hidden')}
        {...resto}
      />
    </div>
  )
}
