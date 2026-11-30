// Contenedores lumínicos de la medición en curso, dentro de la tarjeta de su variable (no debajo de la pantalla):
//   · Glucosa experimental → `GlucoseLights`: semáforo según la regla de la matriz que corresponde a la alimentación informada. Con la
//     alimentación sin informar hay dos luces (en ayunas arriba y después de comer abajo). Orientativo: no es una clasificación clínica.
//   · Oximetría → `OximetryLight`: semáforo orientativo de la SpO₂ (normal, revisar, bajo) con cada valor válido; sin valor, la luz de
//     progreso de la adquisición (`AcquisitionLight`: esperando, midiendo, estable). Los umbrales están en lightRules.js.
// Ritmo: las reglas de la matriz se piden UNA vez por medición; cada lectura del dispositivo (≈1 por segundo, por el mismo SSE de la
// pantalla) recolorea la luz en el acto. No hay retardos ni una consulta por lectura.

import { Lightbulb } from 'lucide-react';
import { useEffect, useState } from 'react';

import * as measurementsApi from '../../../api/measurementsApi.js';
import { friendlyError } from '../../../auth/errorMessages.js';
import { Semaforo, SPO2_LABELS } from './Semaforo.jsx';
import { semaforoDeRegla, semaforoSpo2 } from './lightRules.js';

const RETRY_MS = 2000; // si la consulta de las reglas falla, se vuelve a intentar una vez sin que la persona haga nada

export function GlucoseLights({ idMedicion, valor }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    if (!idMedicion) return undefined;
    let active = true;
    let retry = null;
    setData(null);
    function load(again) {
      measurementsApi.getLiveLights(idMedicion).then(
        (result) => { if (active) setData(result); },
        (error) => {
          if (!active) return;
          // Se informa el motivo real que devuelve el servidor (no un texto genérico) y se reintenta una vez.
          setData({ luces: [], aviso: `No se pudieron cargar las reglas de la matriz: ${friendlyError(error)}` });
          if (!again) retry = setTimeout(() => load(true), RETRY_MS);
        },
      );
    }
    load(false);
    return () => { active = false; clearTimeout(retry); };
  }, [idMedicion]);
  if (!data) return null;
  return (
    <section className="live-indicator" aria-label="Indicador lumínico de glucosa">
      <h4><Lightbulb size={16} aria-hidden="true" /> Indicador lumínico</h4>
      <div className={`live-indicator-lights is-${data.luces.length}`}>
        {data.luces.map((light) => {
          const color = semaforoDeRegla(light, valor);
          return (
            <div key={light.condicionComida} className="live-indicator-row">
              {color ? <Semaforo color={color} /> : <span className="field-hint">Sin dato</span>}
              <b>{light.etiqueta}</b>
              <small>{light.rango ?? light.mensaje}</small>
            </div>
          );
        })}
      </div>
      {data.aviso && <p className="field-hint">{data.aviso}</p>}
    </section>
  );
}

const ACQUISITION_LIGHTS = [
  { id: 'esperando', color: 'gris', label: 'Esperando señal' },
  { id: 'midiendo', color: 'amarillo', label: 'Midiendo' },
  { id: 'estable', color: 'verde', label: 'Estable' },
];

/** Luz de progreso de la adquisición de SpO₂ según la etapa que informa el dispositivo (sin umbrales clínicos). */
/** Luz de la oximetría: el semáforo orientativo de la SpO₂ con un valor válido; sin valor, el progreso de la adquisición. */
export function OximetryLight({ stage, valor }) {
  const color = semaforoSpo2(valor);
  if (!color) return <AcquisitionLight stage={stage} />;
  return (
    <section className="live-indicator" aria-label="Indicador lumínico de SpO₂">
      <h4><Lightbulb size={16} aria-hidden="true" /> Indicador lumínico</h4>
      <Semaforo color={color} labels={SPO2_LABELS} />
      <p className="field-hint">Orientativo: no es un diagnóstico.</p>
    </section>
  );
}

export function AcquisitionLight({ stage }) {
  const on = stage === 'ESTABLE' ? 'estable' : stage === 'ANALIZANDO' || stage === 'DETECTANDO' ? 'midiendo' : 'esperando';
  const label = ACQUISITION_LIGHTS.find((light) => light.id === on).label;
  return (
    <div className="acq-light" role="status" aria-label={`Progreso de la lectura: ${label}`}>
      <span className="semaforo-luces" aria-hidden="true">
        {ACQUISITION_LIGHTS.map((light) => (
          <i key={light.id} className={`semaforo-luz is-${light.color}${light.id === on ? ' is-on' : ''}`} />
        ))}
      </span>
      <b>{label}</b>
    </div>
  );
}
