// Panel del OPERADOR/A: una pantalla de trabajo individual. Solo lo que su rol permite: sus pacientes, nuevas mediciones, su propia
// actividad y sus indicadores y transferencias. No muestra estadísticas generales de la institución, personal, matrices, inventario ni
// auditoría. Todo lo que llega está filtrado en FastAPI por el usuario autenticado y su vínculo (no por nombre, ni en React).

import { useOutletContext } from 'react-router-dom';

import { Alert } from '../../../components/FormControls.jsx';
import {
  AssignedPatientsPanel, OperatorKpiPanel, OperatorWorkCards, useOperatorCharts, useOperatorDashboard,
} from './dashboard/InstitutionDashboards.jsx';
import { OperatorChartsSection } from './dashboard/OperatorCharts.jsx';
import { InstitutionActivity } from './InstitutionActivity.jsx';

export function OperatorOverview() {
  const { institution, handleOperationError } = useOutletContext();
  const { data, error, period, setPeriod } = useOperatorDashboard(institution, 'me', handleOperationError);
  // Los gráficos se piden aparte: los indicadores y los pacientes no esperan a la consulta más pesada.
  const charts = useOperatorCharts(institution, period, handleOperationError);
  // Las acciones del operador («Mis pacientes», «Nueva medición») están en la navegación del encabezado.
  return (
    <>
      <OperatorKpiPanel institution={institution} data={data} error={error} period={period} setPeriod={setPeriod} />
      {data && (charts.error ? <Alert>{charts.error}</Alert>
        : charts.loaded ? <OperatorChartsSection institution={institution} data={{ ...data, graficos: charts.charts }} />
          : <p className="field-hint" role="status">Cargando gráficos…</p>)}
      <div className="op-columns">
        <InstitutionActivity institution={institution} />
        {data && <AssignedPatientsPanel institution={institution} data={data} />}
      </div>
      {data && <OperatorWorkCards data={data} institution={institution} />}
    </>
  );
}
