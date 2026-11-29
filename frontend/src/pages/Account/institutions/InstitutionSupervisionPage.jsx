// Supervisión (propietario y moderador): ruta /supervision. La pantalla completa la arma SupervisionPanel (pestañas Actividad operativa,
// Análisis de mediciones y Resultados agregados). Personal, pacientes, dispositivos y auditoría viven en sus propios módulos.

import { useOutletContext } from 'react-router-dom';

import { SupervisionPanel } from './dashboard/SupervisionPanel.jsx';

export function InstitutionSupervisionPage() {
  const { institution, handleOperationError } = useOutletContext();
  return <SupervisionPanel institution={institution} handleOperationError={handleOperationError} />;
}
