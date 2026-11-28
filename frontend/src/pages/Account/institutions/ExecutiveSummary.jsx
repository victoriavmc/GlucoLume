// Resumen ejecutivo de la institución (propietario y moderador): indicadores principales, capacidad, pendientes de gestión y actividad
// reciente. Ninguna cifra se calcula acá: sale del backend (detalle de la institución, /dashboard con 30 días, /devices/summary,
// /patients, /quota, /reassignments y /transfers). Las estadísticas, gráficos y resultados viven en Supervisión.

import { ArrowRight, BellRing, CircleCheck, Cpu, Gauge, HeartPulse, Stethoscope, UserRound, UsersRound, ArrowLeftRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import * as dashboardApi from '../../../api/dashboardApi.js';
import * as institutionsApi from '../../../api/institutionsApi.js';
import { devicesApi } from '../../../api/devicesApi.js';
import { Badge, toneFromClass } from '../../../components/Badge.jsx';
import { Alert } from '../../../components/FormControls.jsx';
import { QUOTA_STATES, useQuota } from './QuotaSection.jsx';
import { can } from './institutionFormat.js';
import './Quota.css';

const number = (value) => Number(value ?? 0).toLocaleString('es-AR');
const percent = (value) => `${Number(value).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 1 })} %`;
const plural = (count, one, many) => `${number(count)} ${count === 1 ? one : many}`;

/** Indicadores principales de la institución. Cada cifra sale de su consulta; si una falla, muestra «—» y no bloquea a las demás. */
function useExecutiveFigures(institution) {
  const id = institution.idInstitucion;
  const [figures, setFigures] = useState({ patientsTotal: null, devices: null, measurements30: null });
  const wantsDevices = can(institution, 'CONSULTAR_DISPOSITIVOS');
  useEffect(() => {
    let active = true;
    institutionsApi.listPatients(id, { estado: 'TODOS', pagina: 1, tamanioPagina: 1 }).then(
      (page) => active && setFigures((current) => ({ ...current, patientsTotal: page.total })),
      () => {},
    );
    dashboardApi.getInstitutionDashboard(id, { dias: 30 }).then(
      (data) => active && setFigures((current) => ({ ...current, measurements30: data.medicionesUltimos30Dias })),
      () => {},
    );
    if (wantsDevices) {
      // Mismo criterio que el inventario: registrados = no dados de baja (total menos descomisionados).
      devicesApi(id).summary().then(
        (result) => active && setFigures((current) => ({ ...current, devices: result.total - result.descomisionados })),
        () => {},
      );
    }
    return () => { active = false; };
  }, [id, wantsDevices]);
  return figures;
}

function Indicator({ icon: Icon, label, value, note, to, tone }) {
  const content = (
    <>
      <span className="exec-kpi-label"><Icon size={16} aria-hidden="true" /> {label}</span>
      <b className="exec-kpi-value">{value}</b>
      {note && <small className="exec-kpi-note">{note}</small>}
    </>
  );
  const className = `exec-kpi${tone ? ` is-${tone}` : ''}`;
  return to ? <Link to={to} className={`${className} is-link`}>{content}</Link> : <div className={className}>{content}</div>;
}

/** Fila de cuatro indicadores: pacientes activos (total registrado como dato secundario), personal activo, dispositivos y mediciones iniciadas en 30 días. */
export function ExecutiveIndicators({ institution }) {
  const base = `/app/instituciones/${institution.idInstitucion}`;
  const figures = useExecutiveFigures(institution);
  const moderators = institution.cantidadModeradores;
  const operators = institution.cantidadOperadores;
  return (
    <section className="exec-kpis" aria-label="Indicadores principales">
      {can(institution, 'CONSULTAR_PACIENTES') && (
        <Indicator icon={HeartPulse} label="Pacientes activos" value={number(institution.cantidadPacientes)}
          note={figures.patientsTotal === null ? null : `${number(figures.patientsTotal)} registrados en total`} to={`${base}/pacientes`} />
      )}
      <Indicator icon={UsersRound} label="Personal activo" value={number(moderators + operators)}
        note={`${plural(moderators, 'moderador', 'moderadores')} · ${plural(operators, 'operador', 'operadores')}`} to={`${base}/personal`} />
      {can(institution, 'CONSULTAR_DISPOSITIVOS') && (
        <Indicator icon={Cpu} label="Dispositivos registrados" value={figures.devices === null ? '—' : number(figures.devices)}
          to={`${base}/dispositivos`} />
      )}
      <Indicator icon={Stethoscope} label="Mediciones iniciadas" value={figures.measurements30 === null ? '—' : number(figures.measurements30)}
        note="Últimos 30 días" />
    </section>
  );
}

/** Capacidad institucional en un solo componente: capacidad, cuentas activas, disponibles, utilización, barra y estado. */
export function CapacityPanel({ institution }) {
  const { quota, failed } = useQuota(institution);
  const state = quota ? QUOTA_STATES[quota.estado] : null;
  const width = quota ? Math.min(100, Number(quota.porcentajeUtilizacion)) : 0;
  return (
    <section className="panel exec-panel" aria-labelledby="exec-capacidad">
      <header className="exec-panel-head">
        <h2 id="exec-capacidad"><Gauge size={18} aria-hidden="true" /> Capacidad institucional</h2>
        {state && <Badge tone={toneFromClass(state.tone)}>{state.label}</Badge>}
      </header>
      {failed && <Alert>No pudimos cargar la capacidad ahora.</Alert>}
      {!quota && !failed && <p className="field-hint" role="status">Cargando capacidad…</p>}
      {quota && (
        <>
          <dl className="exec-capacity">
            <div><dt>Capacidad máxima</dt><dd>{number(quota.capacidadMaximaUsuarios)}</dd></div>
            <div><dt>Cuentas activas</dt><dd>{number(quota.usuariosActivos)}</dd></div>
            <div><dt>Disponibles</dt><dd>{number(quota.cuposDisponibles)}</dd></div>
            <div><dt>Utilización</dt><dd>{percent(quota.porcentajeUtilizacion)}</dd></div>
          </dl>
          <div className="quota-bar" role="progressbar" aria-label="Utilización de cupos" aria-valuemin={0} aria-valuemax={100}
            aria-valuenow={quota.porcentajeUtilizacion} aria-valuetext={`${percent(quota.porcentajeUtilizacion)} de utilización`}>
            <span className={`quota-fill ${state.tone}`} style={{ width: `${width}%` }} />
          </div>
          {quota.estado === 'COMPLETA' && <p className="field-hint">Sin cupos: para incorporar a otra persona hay que liberar un cupo o ampliar la capacidad.</p>}
          {quota.estado === 'EXCEDIDA' && (
            <p className="field-hint">Límite excedido en {number(quota.excedente)}: no se pueden incorporar personas hasta regularizarlo.</p>
          )}
        </>
      )}
    </section>
  );
}

/** Pendientes de gestión: pacientes sin operador asignado (pendientes de reasignación y sin regularizar) y transferencias pendientes.
 *  Cada cifra llega por su propia consulta: si una falla, la otra se muestra igual. */
export function PendingPanel({ institution }) {
  const id = institution.idInstitucion;
  const [sinOperador, setSinOperador] = useState({ value: null, failed: false });
  const [transferencias, setTransferencias] = useState({ value: null, failed: false });
  useEffect(() => {
    let active = true;
    institutionsApi.getReassignments(id).then(
      (overview) => active && setSinOperador({ value: (overview.pendientes ?? 0) + (overview.sinRegularizar ?? 0), failed: false }),
      () => active && setSinOperador({ value: null, failed: true }),
    );
    institutionsApi.listTransfers(id, { estado: 'PENDIENTE', pagina: 1, tamanioPagina: 1 }).then(
      (page) => active && setTransferencias({ value: page.total, failed: false }),
      () => active && setTransferencias({ value: null, failed: true }),
    );
    return () => { active = false; };
  }, [id]);
  const loading = (sinOperador.value === null && !sinOperador.failed) || (transferencias.value === null && !transferencias.failed);
  const none = sinOperador.value === 0 && transferencias.value === 0;
  return (
    <section className="panel exec-panel" aria-labelledby="exec-pendientes">
      <header className="exec-panel-head">
        <h2 id="exec-pendientes"><BellRing size={18} aria-hidden="true" /> Pendientes de gestión</h2>
      </header>
      {(sinOperador.failed || transferencias.failed) && <Alert>No pudimos cargar todos los pendientes ahora.</Alert>}
      {loading && <p className="field-hint" role="status">Cargando pendientes…</p>}
      {!loading && none && (
        <p className="exec-ok"><CircleCheck size={18} aria-hidden="true" /> Sin pendientes de gestión.</p>
      )}
      {!loading && !none && (
        <ul className="exec-pending">
          {sinOperador.value > 0 && (
            <li>
              <Link to="pacientes/reasignaciones" className="exec-pending-link">
                <span><UserRound size={16} aria-hidden="true" /> Pacientes sin operador asignado</span>
                <b>{number(sinOperador.value)}</b> <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </li>
          )}
          {transferencias.value > 0 && (
            <li>
              <Link to="pacientes/transferencias" className="exec-pending-link">
                <span><ArrowLeftRight size={16} aria-hidden="true" /> Transferencias pendientes</span>
                <b>{number(transferencias.value)}</b> <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}
