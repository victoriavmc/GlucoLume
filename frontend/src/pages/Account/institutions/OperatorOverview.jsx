// Resumen del OPERADOR/A: dos secciones. «Mi actividad operativa» (pacientes asignados, mediciones realizadas por él y su última
// actividad) y «Transferencias de pacientes» (recibidas y enviadas, con sus pendientes). Todo llega ya acotado por FastAPI al usuario
// autenticado y a esta institución (endpoint «me»); aquí solo se presenta. Gráficos, dispositivos, listados y período viven en otras
// pantallas (Supervisión, Pacientes, Personal) y no se muestran en este resumen.

import { CalendarDays, Download, FileText, Upload, Users } from 'lucide-react';
import { useOutletContext } from 'react-router-dom';

import { Badge } from '../../../components/Badge.jsx';
import { Alert } from '../../../components/FormControls.jsx';
import { Kpi } from '../../../components/dashboard.jsx';
import { formatDateTime } from '../measurements/measurementFormat.js';
import { useOperatorDashboard } from './dashboard/InstitutionDashboards.jsx';

const pendingLabel = (count) => (count > 0
  ? <Badge tone="warning">{count} {count === 1 ? 'pendiente' : 'pendientes'}</Badge>
  : <span>Sin pendientes</span>);

export function OperatorOverview() {
  const { institution, handleOperationError } = useOutletContext();
  const { data, error } = useOperatorDashboard(institution, 'me', handleOperationError);
  const transfersPath = `/app/instituciones/${institution.idInstitucion}/pacientes/transferencias`;
  const loading = !data && !error;
  return (
    <>
      <section className="op-summary-section" aria-labelledby="op-activity-title">
        <h2 id="op-activity-title">Mi actividad operativa</h2>
        {error && <Alert>{error}</Alert>}
        {loading && <p className="field-hint" role="status">Cargando el resumen…</p>}
        {data && (
          <ul className="summary-grid kpi-grid op-summary-grid" aria-label="Mi actividad operativa">
            <Kpi icon={Users} label="Pacientes asignados" value={data.pacientesAsignados} to={`/app/instituciones/${institution.idInstitucion}/pacientes?mios=1`} />
            <Kpi icon={FileText} label="Mediciones realizadas" value={data.medicionesRealizadas + (data.medicionesRealizadasDemo ?? 0)} />
            <Kpi icon={CalendarDays} label="Última actividad"
              value={data.ultimaActividad ? formatDateTime(data.ultimaActividad) : 'Sin actividad registrada'}
              hint={data.ultimaActividad ? data.ultimaActividadDescripcion : undefined} />
          </ul>
        )}
      </section>

      <section className="op-summary-section" aria-labelledby="op-transfers-title">
        <h2 id="op-transfers-title">Transferencias de pacientes</h2>
        {data && (
          <ul className="summary-grid kpi-grid op-summary-grid is-two" aria-label="Transferencias de pacientes">
            <Kpi icon={Download} label="Transferencias recibidas" value={data.transferencias.recibidas}
              hint={pendingLabel(data.transferencias.recibidasPendientes)} to={`${transfersPath}?direccion=recibidas`} />
            <Kpi icon={Upload} label="Transferencias enviadas" value={data.transferencias.enviadas}
              hint={pendingLabel(data.transferencias.enviadasPendientes)} to={`${transfersPath}?direccion=enviadas`} />
          </ul>
        )}
      </section>
    </>
  );
}
