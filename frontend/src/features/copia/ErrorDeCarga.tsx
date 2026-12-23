import { ErrorEnLinea } from '@/components/Tarjeta'
import { errorVisible } from './estado'

/** El error de carga de una consulta, según `errorVisible` (S2: con datos y sin conexión no se muestra). */
export function ErrorDeCarga({ consulta }: { consulta: { data: unknown; error: Error | null } }) {
  const error = errorVisible(consulta)
  return error ? <ErrorEnLinea mensaje={error.message} /> : null
}
