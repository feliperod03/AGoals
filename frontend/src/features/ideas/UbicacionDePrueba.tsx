import { useLocation } from 'react-router-dom'

/** Muestra dónde está la navegación y el estado que lleva (el aviso que deja la hoja al borrar). */
export function UbicacionDePrueba({ nombre }: { nombre: string }) {
  const u = useLocation()
  return (
    <div>
      <p>{nombre}</p>
      <p data-testid="ubicacion">{u.pathname + u.search}</p>
      <p data-testid="estado-nav">{JSON.stringify(u.state)}</p>
    </div>
  )
}

/** La URL actual, puesta fuera de las rutas (no se desmonta al cambiar de ruta). */
export function UrlActual() {
  const u = useLocation()
  return <p data-testid="url-actual">{u.pathname + u.search}</p>
}
