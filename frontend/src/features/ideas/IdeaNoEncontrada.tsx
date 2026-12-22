import { Link } from 'react-router-dom'

/** Id inexistente o no numérico, o un 404 al abrir. Solo un 404 (nunca un fallo de red) llega aquí. */
export function IdeaNoEncontrada() {
  return (
    <section className="mx-auto max-w-xl py-10 text-center">
      <h1 data-foco-respaldo tabIndex={-1} className="text-3xl outline-none">
        No encontramos esta idea
      </h1>
      <p className="mt-2 text-sm text-mut">Puede que la hayas borrado en otro dispositivo, o que el enlace esté mal escrito.</p>
      <Link to="/ideas" className="mt-4 inline-flex items-center rounded-sm underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none pointer-coarse:min-h-11">
        Ir a Ideas
      </Link>
    </section>
  )
}
