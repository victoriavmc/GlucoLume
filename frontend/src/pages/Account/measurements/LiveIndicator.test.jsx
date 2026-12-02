// Indicador lumínico: las reglas de la matriz se piden una sola vez por medición y cada lectura recolorea la luz sin consultar de nuevo.

import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import * as measurementsApi from '../../../api/measurementsApi.js';
import { AcquisitionLight, GlucoseLights, OximetryLight } from './LiveIndicator.jsx';

vi.mock('../../../api/measurementsApi.js', () => ({ getLiveLights: vi.fn() }));

const RULES = {
  valor: null,
  aviso: 'La alimentación no fue informada: se muestran las dos referencias posibles (en ayunas y después de comer).',
  luces: [
    { condicionComida: 'AYUNO', etiqueta: 'En ayunas', rango: '70–105 mg/dL', glucosaMinReferencia: 70, glucosaMaxReferencia: 105, semaforo: null },
    { condicionComida: 'POSTPRANDIAL', etiqueta: 'Después de comer', rango: null, mensaje: 'Sin regla de referencia para esta condición.',
      glucosaMinReferencia: null, glucosaMaxReferencia: null, semaforo: null },
  ],
};

function litLights(container) {
  return [...container.querySelectorAll('.semaforo-luz.is-on')].map((light) => light.className);
}

describe('GlucoseLights', () => {
  beforeEach(() => {
    vi.mocked(measurementsApi.getLiveLights).mockReset();
    vi.mocked(measurementsApi.getLiveLights).mockResolvedValue(RULES);
  });

  it('pide las reglas una sola vez y recolorea con cada lectura sin volver a consultar', async () => {
    const { rerender, container } = render(<GlucoseLights idMedicion="m1" valor={90} />);
    await waitFor(() => expect(screen.getByText('En ayunas')).toBeInTheDocument());
    expect(litLights(container)[0]).toContain('is-verde');

    rerender(<GlucoseLights idMedicion="m1" valor={104} />);
    expect(litLights(container)[0]).toContain('is-amarillo');
    rerender(<GlucoseLights idMedicion="m1" valor={120} />);
    expect(litLights(container)[0]).toContain('is-rojo');

    expect(measurementsApi.getLiveLights).toHaveBeenCalledTimes(1);
  });

  it('sin lectura muestra «Sin dato» y no enciende ninguna luz', async () => {
    const { container } = render(<GlucoseLights idMedicion="m1" valor={null} />);
    await waitFor(() => expect(screen.getByText('En ayunas')).toBeInTheDocument());
    expect(screen.getAllByText('Sin dato')).toHaveLength(2);
    expect(litLights(container)).toHaveLength(0);
  });

  it('muestra el aviso de la alimentación no informada y no inventa luz para la condición sin regla', async () => {
    const { container } = render(<GlucoseLights idMedicion="m1" valor={90} />);
    await waitFor(() => expect(screen.getByText(/no fue informada/)).toBeInTheDocument());
    expect(container.querySelectorAll('.semaforo')).toHaveLength(1);
  });

  it('si no se pueden cargar las reglas no muestra luces inventadas', async () => {
    vi.mocked(measurementsApi.getLiveLights).mockRejectedValue(new Error('red'));
    const { container } = render(<GlucoseLights idMedicion="m1" valor={90} />);
    await waitFor(() => expect(screen.getByText(/No se pudieron cargar/)).toBeInTheDocument());
    expect(container.querySelectorAll('.semaforo')).toHaveLength(0);
  });
});

describe('OximetryLight', () => {
  it('con SpO₂ válida muestra el semáforo orientativo con sus rótulos (no los de glucosa)', () => {
    const { container } = render(<OximetryLight stage="ANALIZANDO" valor={92} />);
    expect(screen.getByText('Revisar')).toBeInTheDocument();
    expect(screen.queryByText('Muy alto')).toBeNull();
    expect(container.querySelector('.semaforo-luz.is-on')).toHaveClass('is-amarillo');
    expect(screen.getByText(/no es un diagnóstico/)).toBeInTheDocument();
  });

  it('sin valor no muestra ninguna luz (ni «Esperando señal»)', () => {
    const { container } = render(<OximetryLight valor={null} />);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByText('Esperando señal')).toBeNull();
  });
});

describe('AcquisitionLight', () => {
  it.each([
    ['ESPERANDO_DEDO', 'Esperando señal', 'is-gris'],
    ['DETECTANDO', 'Midiendo', 'is-amarillo'],
    ['ANALIZANDO', 'Midiendo', 'is-amarillo'],
    ['ESTABLE', 'Estable', 'is-verde'],
  ])('etapa %s enciende «%s»', (stage, label, lightClass) => {
    const { container } = render(<AcquisitionLight stage={stage} />);
    expect(screen.getByText(label)).toBeInTheDocument();
    const on = [...container.querySelectorAll('.semaforo-luz.is-on')];
    expect(on).toHaveLength(1);
    expect(on[0].className).toContain(lightClass);
  });
});
