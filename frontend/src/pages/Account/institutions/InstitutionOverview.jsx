// Resumen de la institución (sección «Resumen»). Propietario y moderador: indicadores principales, capacidad institucional, pendientes de
// gestión y actividad reciente. El operador tiene su pantalla de trabajo (OperatorOverview). Las estadísticas y gráficos están en Supervisión.

import { useOutletContext } from 'react-router-dom';

import { CapacityPanel, ExecutiveIndicators, PendingPanel } from './ExecutiveSummary.jsx';
import { InstitutionActivity } from './InstitutionActivity.jsx';
import { OperatorOverview } from './OperatorOverview.jsx';
import { can } from './institutionFormat.js';

/** El panel depende del rol: el operador tiene su pantalla de trabajo; propietario y moderador, el resumen de gestión. */
export function InstitutionOverview() {
  const { institution } = useOutletContext();
  return institution.rolInstitucion === 'OPERADOR' ? <OperatorOverview /> : <ManagementOverview />;
}

function ManagementOverview() {
  const { institution } = useOutletContext();
  const showTeam = can(institution, 'CONSULTAR_EQUIPO');
  return (
    <>
      <ExecutiveIndicators institution={institution} />

      {showTeam && (
        <div className="exec-columns">
          <CapacityPanel institution={institution} />
          <PendingPanel institution={institution} />
        </div>
      )}

      {/* Sin accesos propios: Supervisión y Auditoría ya están en la navegación del encabezado. */}
      <InstitutionActivity institution={institution} compact />
    </>
  );
}
