// Indicador lumínico durante la medición de glucosa experimental: un semáforo según la regla de la matriz que corresponde a la
// alimentación informada. Con la alimentación sin informar hay dos luces, una arriba (en ayunas) y otra abajo (después de comer).
// Es orientativo: no es una clasificación clínica ni cambia la medición.

import { Lightbulb } from 'lucide-react';
import { useEffect, useState } from 'react';

import * as measurementsApi from '../../../api/measurementsApi.js';
import { Semaforo } from './Semaforo.jsx';

export function LiveIndicator({ idMedicion, valor }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    if (!idMedicion) return undefined;
    let active = true;
    // Espera medio segundo: el valor de glucosa cambia cada segundo y no conviene pedir una luz por cada cambio.
    const timer = setTimeout(() => {
      measurementsApi.getLiveLights(idMedicion, valor ?? undefined).then(
        (result) => { if (active) setData(result); },
        () => { if (active) setData(null); },
      );
    }, 500);
    return () => { active = false; clearTimeout(timer); };
  }, [idMedicion, valor]);
  if (!data) return null;
  return (
    <section className="live-indicator" aria-label="Indicador lumínico">
      <h4><Lightbulb size={18} aria-hidden="true" /> Indicador lumínico</h4>
      <div className={`live-indicator-lights is-${data.luces.length}`}>
        {data.luces.map((light) => (
          <div key={light.condicionComida} className="live-indicator-row">
            <Semaforo color={light.semaforo} />
            <b>{light.etiqueta}</b>
            <small>{light.rango ?? light.mensaje}</small>
          </div>
        ))}
      </div>
      {data.aviso && <p className="field-hint">{data.aviso}</p>}
    </section>
  );
}
