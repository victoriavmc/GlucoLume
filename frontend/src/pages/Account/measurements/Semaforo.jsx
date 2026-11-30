// Semáforo de una glucosa frente al intervalo recomendado de su regla: rojo «Muy alto», amarillo «Revisar» (al borde o por debajo)
// y verde «Está bien». Es una comparación con el intervalo configurado, no una clasificación clínica. Lo calcula el backend (`semaforo`).

const LIGHTS = ['ROJO', 'AMARILLO', 'VERDE'];
/** Rótulos de glucosa (frente al intervalo de la regla). La oximetría usa los suyos: `SPO2_LABELS`. */
export const GLUCOSE_LABELS = { ROJO: 'Muy alto', AMARILLO: 'Revisar', VERDE: 'Está bien' };
export const SPO2_LABELS = { ROJO: 'Bajo', AMARILLO: 'Revisar', VERDE: 'Normal' };

export function Semaforo({ color, labels = GLUCOSE_LABELS }) {
  if (!color || !labels[color]) return null;
  return (
    <span className={`semaforo is-${color.toLowerCase()}`}>
      <span className="semaforo-luces" aria-hidden="true">
        {LIGHTS.map((light) => (
          <i key={light} className={`semaforo-luz is-${light.toLowerCase()}${light === color ? ' is-on' : ''}`} />
        ))}
      </span>
      <span>{labels[color]}</span>
    </span>
  );
}
