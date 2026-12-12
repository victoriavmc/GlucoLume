// Resumen ejecutivo de la institución (propietario y moderador): indicadores principales, capacidad, pendientes de gestión y actividad
// reciente. Ninguna cifra se calcula acá: sale del backend (detalle de la institución, /dashboard con 30 días, /devices/summary,
// /patients, /quota, /reassignments y /transfers). Las estadísticas, gráficos y resultados viven en Supervisión.

import { ArrowRight, BellRing, CircleCheck, Cpu, Gauge, HeartPulse, Stethoscope, UserPlus, UserRound, UsersRound, ArrowLeftRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import * as dashboardApi from '../../../api/dashboardApi.js';
import * as institutionsApi from '../../../api/institutionsApi.js';
import { devicesApi } from '../../../api/devicesApi.js';
import { Badge, toneFromClass } from '../../../components/Badge.jsx';
import { Alert } from '../../../components/FormControls.jsx';
import { Indicator, number, usePendingCounts } from './institutionIndicators.jsx';
import { QUOTA_STATES, useQuota } from './QuotaSection.jsx';
import { can } from './institutionFormat.js';
import './Quota.css';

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
      // Mismo criterio que «Mediciones iniciadas» de Supervisión (conteo administrativo de toda medición iniciada, DEMO incluidas):
      // medicionesUltimos30Dias excluye las DEMO y, con datos de demostración, mostraba 0 mientras Supervisión mostraba el total.
      (data) => active && setFigures((current) => ({ ...current, measurements30: data.administrativo?.kpis ?? { total: data.medicionesUltimos30Dias } })),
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

/** Fila de cuatro indicadores: pacientes activos (total registrado como dato secundario), personal activo, dispositivos y mediciones iniciadas en 30 días. */
export function ExecutiveIndicators({ institution }) {
  const base = `/app/instituciones/${institution.idInstitucion}`;
  const figures = useExecutiveFigures(institution);
  const moderators = institution.cantidadModeradores;
  const operators = institution.cantidadOperadores;
  return (
    <section className="exec-kpis" aria-label="Indicadores principales">
      <Indicator icon={UsersRound} label="Personal activo" value={number(moderators + operators)}
        note={`${plural(moderators, 'moderador', 'moderadores')} · ${plural(operators, 'operador', 'operadores')}`} to={`${base}/personal`} />
      {can(institution, 'CONSULTAR_PACIENTES') && (
        <Indicator icon={HeartPulse} label="Pacientes activos" value={number(institution.cantidadPacientes)}
          note={figures.patientsTotal === null ? null : `${number(figures.patientsTotal)} registrados en total`} to={`${base}/pacientes`} />
      )}
      {can(institution, 'CONSULTAR_DISPOSITIVOS') && (
        <Indicator icon={Cpu} label="Dispositivos registrados" value={figures.devices === null ? '—' : number(figures.devices)}
          to={`${base}/dispositivos`} />
      )}
      <Indicator icon={Stethoscope} label="Mediciones iniciadas" value={figures.measurements30 === null ? '—' : number(figures.measurements30.total)}
        note={figures.measurements30?.demo ? `Últimos 30 días · ${plural(figures.measurements30.demo, 'DEMO', 'DEMO')}` : 'Últimos 30 días'} />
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

/** Invitaciones pendientes de respuesta (personal que todavía no aceptó su incorporación). Solo para quien administra el equipo. */
function useInvitationCount(institution) {
  const id = institution.idInstitucion;
  const manager = can(institution, 'CONSULTAR_EQUIPO');
  const [state, setState] = useState({ value: null, failed: false });
  useEffect(() => {
    let active = true;
    if (manager) {
      institutionsApi.listSentInvitations(id, { estado: 'PENDIENTE', pagina: 1, tamanioPagina: 1 }).then(
        (page) => active && setState({ value: page.total, failed: false }),
        () => active && setState({ value: null, failed: true }),
      );
    }
    return () => { active = false; };
  }, [id, manager]);
  return state;
}

/** Pendientes de gestión: cada tipo pendiente es un contenedor propio con su cifra y un enlace a donde se gestiona. */
export function PendingPanel({ institution }) {
  const base = `/app/instituciones/${institution.idInstitucion}`;
  const { manager, sinOperador, transferencias } = usePendingCounts(institution);
  const invitaciones = useInvitationCount(institution);
  const failed = sinOperador.failed || transferencias.failed || invitaciones.failed;
  const loading = (manager && ((sinOperador.value === null && !sinOperador.failed) || (invitaciones.value === null && !invitaciones.failed)))
    || (transferencias.value === null && !transferencias.failed);
  const items = [
    manager && sinOperador.value > 0 && {
      key: 'sin-operador', icon: UserRound, title: 'Pacientes sin operador asignado',
      hint: 'Hay que asignarles un operador habilitado.', count: sinOperador.value, to: `${base}/pacientes/reasignaciones`,
    },
    manager && invitaciones.value > 0 && {
      key: 'invitaciones', icon: UserPlus, title: 'Invitaciones pendientes',
      hint: 'Personal que todavía no aceptó su incorporación.', count: invitaciones.value, to: `${base}/personal/invitaciones`,
    },
    transferencias.value > 0 && {
      key: 'transferencias', icon: ArrowLeftRight, title: 'Solicitudes de transferencia de paciente',
      hint: 'Pendientes de gestión.', count: transferencias.value, to: `${base}/pacientes/transferencias`,
    },
  ].filter(Boolean);
  const none = items.length === 0 && !loading && !failed;
  return (
    <section className="panel exec-panel" aria-labelledby="exec-pendientes">
      <header className="exec-panel-head">
        <h2 id="exec-pendientes"><BellRing size={18} aria-hidden="true" /> Pendientes de gestión</h2>
      </header>
      {failed && <Alert>No pudimos cargar todos los pendientes ahora.</Alert>}
      {loading && <p className="field-hint" role="status">Cargando pendientes…</p>}
      {none && (
        <p className="exec-ok"><CircleCheck size={18} aria-hidden="true" /> Sin pendientes de gestión.</p>
      )}
      {!loading && items.length > 0 && (
        <ul className="exec-pending">
          {items.map((item) => (
            <li key={item.key}>
              <Link to={item.to} className="exec-pending-link">
                <span className="exec-pending-main">
                  <span className="exec-pending-title"><item.icon size={16} aria-hidden="true" /> {item.title}</span>
                  <small className="exec-pending-hint">{item.hint}</small>
                </span>
                <span className="exec-pending-count"><b>{number(item.count)}</b> <ArrowRight size={16} aria-hidden="true" /></span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
