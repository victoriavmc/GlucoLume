// Supervisión (propietario y moderador): estadísticas administrativas y operativas de la institución, gráficos, filtros y actividad.
// Lo que antes ocupaba el resumen. Los datos y permisos son los de siempre (dashboard de la institución).

import { useOutletContext } from 'react-router-dom';

import { InstitutionActivity } from './InstitutionActivity.jsx';
import { ManagementDashboard } from './dashboard/ManagementPanel.jsx';

export function InstitutionSupervisionPage() {
  const { institution, handleOperationError } = useOutletContext();
  return (
    <>
      <ManagementDashboard institution={institution} handleOperationError={handleOperationError} />
      <InstitutionActivity institution={institution} full />
    </>
  );
}
