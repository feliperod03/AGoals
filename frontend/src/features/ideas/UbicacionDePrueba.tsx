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
