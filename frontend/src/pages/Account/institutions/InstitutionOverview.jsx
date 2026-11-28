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

  const base = `/app/instituciones/${institution.idInstitucion}`;

  const showTeam = can(institution, 'CONSULTAR_EQUIPO');

  return (

    <>

      {can(institution, 'GESTIONAR_MODERADORES') && institution.cantidadModeradores === 0 && (

        <p className="field-hint quick-note">

          Los operadores los incorporan los moderadores: empezá designando un moderador (sección Personal).

        </p>

      )}

      <ExecutiveIndicators institution={institution} />

      <div className="exec-columns">

        {showTeam && <CapacityPanel institution={institution} />}

        {showTeam && <PendingPanel institution={institution} />}

      </div>

      {/* Un solo acceso a la actividad: el historial de auditoría (quien puede consultarlo). El resto la sigue desde Supervisión. */}
      <InstitutionActivity institution={institution} compact
        link={can(institution, 'CONSULTAR_AUDITORIA') ? { to: `${base}/auditoria`, label: 'Historial de auditoría' } : null} />

    </>

  );

}

