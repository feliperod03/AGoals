import type { ReactNode } from 'react'

/**
 * Etiqueta + control + mensaje de error (`id-error`) de un campo de formulario. El control debe tener el `id`.
 * `ayuda` es una nota corta bajo el control (`id-ayuda`); quien la pasa la suma al `aria-describedby` del control.
 */
export function Campo({ id, etiqueta, error, ayuda, children }: { id: string; etiqueta: string; error?: string; ayuda?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {etiqueta}
      </label>
      {children}
      {ayuda && (
        <p id={`${id}-ayuda`} className="text-xs text-mut">
          {ayuda}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs text-tx">
          {error}
        </p>
      )}
    </div>
  )
}
