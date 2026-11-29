// Recursos de la institución: inventario de dispositivos y matrices de glucosa. Cada módulo tiene una descripción breve, sus indicadores
// (salen del backend) y un único acceso principal. Las funciones internas siguen en sus páginas de siempre.

import { Cpu, Table2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';

import { devicesApi } from '../../../api/devicesApi.js';
import * as matricesApi from '../../../api/matricesApi.js';
import { IndicatorStrip, number } from './institutionIndicators.jsx';
import { can } from './institutionFormat.js';

function ResourceCard({ id, icon: Icon, title, description, indicators, to, action }) {
  return (
    <section className="panel resource-card" aria-labelledby={id}>
      <div className="panel-title">
        <span className="panel-icon" aria-hidden="true"><Icon size={22} /></span>
        <div><h2 id={id}>{title}</h2><p>{description}</p></div>
      </div>
      {indicators}
      <div className="form-actions">
        <Link to={to} className="btn btn-primary">{action}</Link>
      </div>
    </section>
  );
}

function DevicesCard({ institution }) {
  const base = `/app/instituciones/${institution.idInstitucion}`;
  const [summary, setSummary] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    devicesApi(institution.idInstitucion).summary().then(
      (result) => active && setSummary(result),
      () => active && setFailed(true),
    );
    return () => { active = false; };
  }, [institution.idInstitucion]);
  const value = (key) => (summary ? number(summary[key]) : '—');
  return (
    <ResourceCard id="recursos-dispositivos" icon={Cpu} title="Dispositivos"
      description="Inventario de los dispositivos asignados a la institución: alta, estado y asignación."
      to={`${base}/dispositivos`} action="Ver inventario"
      indicators={failed ? <p className="field-hint">No pudimos cargar el inventario ahora.</p> : (
        <IndicatorStrip label="Indicadores de dispositivos" items={[
          { label: 'Total', value: value('total') },
          { label: 'Operativos', value: value('operativos') },
          { label: 'En mantenimiento', value: value('enMantenimiento') },
          { label: 'Fuera de servicio', value: value('fueraDeServicio'), tone: summary?.fueraDeServicio > 0 ? 'warn' : undefined },
        ]} />
      )} />
  );
}

function MatricesCard({ institution }) {
  const base = `/app/instituciones/${institution.idInstitucion}`;
  const [overview, setOverview] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    matricesApi.getInstitutionMatrices(institution.idInstitucion).then(
      (result) => active && setOverview(result),
      () => active && setFailed(true),
    );
    return () => { active = false; };
  }, [institution.idInstitucion]);
  const effective = overview?.efectiva;
  return (
    <ResourceCard id="recursos-matrices" icon={Table2} title="Matrices de glucosa"
      description="Criterios de referencia con los que se interpretan las estimaciones experimentales de la institución."
      to={`${base}/matrices`} action="Administrar matrices"
      indicators={failed ? <p className="field-hint">No pudimos cargar las matrices ahora.</p> : (
        <IndicatorStrip label="Indicadores de matrices" items={[
          { label: 'Vigente', value: effective ? `${effective.nombre ?? 'Matriz'} · v${effective.version ?? '—'}` : (overview ? '—' : '…') },
          { label: 'Versiones institucionales', value: overview ? number(overview.versiones?.length ?? 0) : '—' },
        ]} />
      )} />
  );
}

export function InstitutionResourcesPage() {
  const { institution } = useOutletContext();
  const devices = can(institution, 'GESTIONAR_DISPOSITIVOS');
  const matrices = can(institution, 'GESTIONAR_MATRICES');
  if (!devices && !matrices) return null;
  return (
    <div className="resource-grid">
      {devices && <DevicesCard institution={institution} />}
      {matrices && <MatricesCard institution={institution} />}
    </div>
  );
}
