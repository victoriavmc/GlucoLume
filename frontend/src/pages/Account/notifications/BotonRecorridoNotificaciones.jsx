// Botón «Recorrido de esta sección» de Notificaciones y Preferencias: inicia el recorrido que marca el camino para configurar los avisos.
// Fuera del espacio privado no hay proveedor del recorrido y no aparece.

import { useTour } from '../../../tour/TourProvider.jsx';

export function BotonRecorridoNotificaciones() {
  const recorrido = useTour();
  if (!recorrido?.seccion) return null;
  return (
    <button type="button" className="btn btn-outline tour-seccion-boton" disabled={recorrido.active}
      onClick={() => recorrido.startSection(recorrido.seccion.id)}>
      Recorrido de esta sección
    </button>
  );
}
