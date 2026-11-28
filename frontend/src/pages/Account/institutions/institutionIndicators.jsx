// Piezas compartidas de los indicadores de las secciones (Resumen, Personal y Pacientes): una fila de tarjetas compactas con el mismo
// aspecto y los mismos datos del backend. Ninguna cifra se calcula acá: `usePendingCounts` pide /reassignments y /transfers.

import { ArrowLeftRight, HeartPulse, UserRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import * as institutionsApi from '../../../api/institutionsApi.js';
import { can } from './institutionFormat.js';

export const number = (value) => Number(value ?? 0).toLocaleString('es-AR');

/** Tarjeta de un indicador: etiqueta con ícono, cifra y, si corresponde, un dato secundario y un enlace. */
export function Indicator({ icon: Icon, label, value, note, to, tone }) {
  const content = (
    <>
      <span className="exec-kpi-label">{Icon && <Icon size={16} aria-hidden="true" />} {label}</span>
      <b className="exec-kpi-value">{value}</b>
      {note && <small className="exec-kpi-note">{note}</small>}
    </>
  );
  const className = `exec-kpi${tone ? ` is-${tone}` : ''}`;
  return to ? <Link to={to} className={`${className} is-link`}>{content}</Link> : <div className={className}>{content}</div>;
}

/** Fila de indicadores. `items` ya viene filtrado por permisos: un elemento `null` o `false` no se muestra. */
export function IndicatorStrip({ label, items }) {
  return (
    <section className="exec-kpis" aria-label={label}>
      {items.filter(Boolean).map((item) => <Indicator key={item.label} {...item} />)}
    </section>
  );
}

/**
 * Pendientes de gestión de la institución: pacientes sin operador asignado (pendientes de reasignación más sin regularizar, solo para
 * quien administra el equipo) y transferencias pendientes. Cada cifra llega por su propia consulta; si una falla, la otra igual se muestra.
 */
export function usePendingCounts(institution) {
  const id = institution.idInstitucion;
  const manager = can(institution, 'CONSULTAR_EQUIPO');
  const [sinOperador, setSinOperador] = useState({ value: null, failed: false });
  const [transferencias, setTransferencias] = useState({ value: null, failed: false });
  useEffect(() => {
    let active = true;
    if (manager) {
      institutionsApi.getReassignments(id).then(
        (overview) => active && setSinOperador({ value: (overview.pendientes ?? 0) + (overview.sinRegularizar ?? 0), failed: false }),
        () => active && setSinOperador({ value: null, failed: true }),
      );
    }
    institutionsApi.listTransfers(id, { estado: 'PENDIENTE', pagina: 1, tamanioPagina: 1 }).then(
      (page) => active && setTransferencias({ value: page.total, failed: false }),
      () => active && setTransferencias({ value: null, failed: true }),
    );
    return () => { active = false; };
  }, [id, manager]);
  return { manager, sinOperador, transferencias };
}

/** Indicadores de la sección Pacientes: activos, sin operador asignado y transferencias pendientes. */
export function PatientIndicators({ institution }) {
  const base = `/app/instituciones/${institution.idInstitucion}`;
  const { manager, sinOperador, transferencias } = usePendingCounts(institution);
  return (
    <IndicatorStrip label="Indicadores de pacientes" items={[
      { icon: HeartPulse, label: 'Pacientes activos', value: number(institution.cantidadPacientes), to: `${base}/pacientes` },
      manager && { icon: UserRound, label: 'Sin operador asignado', value: sinOperador.failed ? '—' : number(sinOperador.value),
        to: `${base}/pacientes/reasignaciones`, tone: sinOperador.value > 0 ? 'warn' : undefined },
      { icon: ArrowLeftRight, label: 'Transferencias pendientes', value: transferencias.failed ? '—' : number(transferencias.value),
        to: `${base}/pacientes/transferencias`, tone: transferencias.value > 0 ? 'warn' : undefined },
    ]} />
  );
}
