// Detalle de un dispositivo, acciones autorizadas y usuarios del dispositivo (responsable institucional y cuentas individuales
// vinculadas). Las acciones salen de `permisos` (rol, institución y estado, calculados por FastAPI) y cada operación se vuelve a
// validar en el servidor. Cambiar la asignación, el estado o el firmware no modifica las mediciones anteriores.

import { Ban, Cpu, Download, Link2Off, Pencil, UserCog } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import { ActionMenu } from '../../../components/ActionMenu.jsx';
import { Badge, toneFromClass } from '../../../components/Badge.jsx';
import { Alert, SelectField, SubmitButton, TextField } from '../../../components/FormControls.jsx';
import { saveBlob } from '../../../utils/downloadFile.js';
import { EXPORT_FORMATS } from '../../../utils/exportFormats.js';
import '../institutions/exportControls.css';
import { ExportFormatMenu } from '../measurements/ExportFormatMenu.jsx';
import { DeviceForm } from './DeviceForm.jsx';
import { DEVICE_STATES, EDITABLE_STATES, formatDateTime, personLabel, stateBadge } from './deviceFormat.js';

const REGISTRATION_ORIGINS = {
  CONEXION_OPERADOR: 'Primera conexión de un operador',
  AUTOMATICO_PUENTE: 'Alta automática del puente',
  MANUAL: 'Alta administrativa desde el inventario',
};
const CONNECTION_MEDIA = { BLUETOOTH: 'Bluetooth', USB: 'USB' };

function registrationText(registro) {
  if (!registro) return undefined;
  const person = [registro.nombre, registro.apellido].filter(Boolean).join(' ');
  const medium = registro.medio ? ` por ${CONNECTION_MEDIA[registro.medio] ?? registro.medio}` : '';
  return `${REGISTRATION_ORIGINS[registro.origen] ?? registro.origen}${person ? `: ${person}` : ''}${medium}, el ${formatDateTime(registro.fecha)}`;
}

/** Seguimiento de un usuario con este dispositivo: una etiqueta por estado y la fecha de la última medición. Sin valores clínicos. */
function FollowUpLine({ row }) {
  if (row.total === 0) {
    return <span className="field-hint" style={{ display: 'block', marginTop: 6 }}>Sin mediciones con este dispositivo</span>;
  }
  const chips = [
    { label: 'Mediciones', value: row.total, tone: 'neutral' },
    { label: 'Completadas', value: row.completadas, tone: 'success' },
    { label: 'Canceladas', value: row.canceladas, tone: 'danger' },
    { label: 'Inválidas', value: row.invalidas, tone: 'danger' },
    { label: 'En curso', value: row.enCurso, tone: 'info' },
  ];
  return (
    <span style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
      <span role="group" aria-label="Seguimiento de mediciones" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {chips.map((chip) => (
          <Badge key={chip.label} tone={chip.tone}>{chip.label}: {chip.value}</Badge>
        ))}
      </span>
      {row.ultimaMedicion && (
        <span style={{ marginLeft: 'auto', fontSize: '0.85em', whiteSpace: 'nowrap' }}>Última medición: {formatDateTime(row.ultimaMedicion)}</span>
      )}
    </span>
  );
}

function Row({ label, children }) {
  return <div><dt>{label}</dt><dd className={children ? undefined : 'is-empty'}>{children || '—'}</dd></div>;
}

export function DeviceDetail({ idDispositivo, api, institutional, handleOperationError }) {
  const [device, setDevice] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(null);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState({ estado: 'OPERATIVO', motivo: '' });
  const [responsibleId, setResponsibleId] = useState('');
  const [responsibles, setResponsibles] = useState([]);
  const [userFilter, setUserFilter] = useState({ texto: '', tipo: '' });
  const [followUp, setFollowUp] = useState(null); // seguimiento por usuario (null mientras carga)
  const [exporting, setExporting] = useState(false);
  const [selectedUsers, setSelectedUsers] = useState(() => new Set()); // claves de usuarios marcados para exportar

  useEffect(() => {
    setSelectedUsers(new Set());
  }, [idDispositivo]);

  const adopt = useCallback((loaded) => {
    setDevice(loaded);
    setState({ estado: loaded.estado === 'BAJA' ? 'OPERATIVO' : loaded.estado, motivo: '' });
    setResponsibleId(loaded.responsable?.idInstitucionUsuario ?? '');
  }, []);

  const load = useCallback(async () => {
    try {
      const loaded = await api.get(idDispositivo);
      adopt(loaded);
      setError('');
      return loaded;
    } catch (loadError) {
      setError(handleOperationError(loadError));
      return null;
    }
  }, [api, idDispositivo, handleOperationError, adopt]);

  useEffect(() => {
    setDevice(null);
    load();
  }, [load]);

  const permisos = device?.permisos;

  useEffect(() => {
    if (!permisos?.puedeVerMediciones) return;
    api.followUp(idDispositivo).then(setFollowUp, () => setFollowUp([]));
  }, [api, idDispositivo, permisos?.puedeVerMediciones]);

  useEffect(() => {
    if (!permisos?.puedeCambiarResponsable || !device?.idInstitucionAsignada) return;
    (institutional ? api.responsibles() : api.institutionResponsibles(device.idInstitucionAsignada)).then(setResponsibles, () => setResponsibles([]));
  }, [api, institutional, permisos?.puedeCambiarResponsable, device?.idInstitucionAsignada]);

  async function exportDevice(formato) {
    setExporting(true);
    setError('');
    setNotice('');
    try {
      const { blob, filename } = await api.exportOne(idDispositivo, formato);
      saveBlob(blob, filename);
      setNotice(`Exportación lista: ${filename}.`);
    } catch (failure) {
      setError(handleOperationError(failure));
    } finally {
      setExporting(false);
    }
  }

  // Exporta solo los usuarios marcados (el backend vuelve a validar que la cuenta los ve en el seguimiento).
  async function exportUsers(chosen, formato) {
    setExporting(true);
    setError('');
    setNotice('');
    try {
      const { blob, filename } = await api.exportUsers(idDispositivo, { usuarios: chosen.map((user) => user.ref) }, formato);
      saveBlob(blob, filename);
      setNotice(`Exportación lista: ${filename}.`);
    } catch (failure) {
      setError(handleOperationError(failure));
    } finally {
      setExporting(false);
    }
  }

  async function run(call, message) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      adopt(await call());
      setNotice(message);
      setConfirming(null);
    } catch (actionError) {
      const text = handleOperationError(actionError);
      setConfirming(null);
      await load();
      setError(text);
    } finally {
      setBusy(false);
    }
  }

  if (error && !device) return <Alert>{error}</Alert>;
  if (!device) return <p className="field-hint" role="status">Cargando dispositivo…</p>;
  const retired = device.estado === 'BAJA';
  // Todas las personas que tienen o usan el dispositivo: responsable, integrantes que midieron con él y cuentas individuales.
  // Cada una lleva su seguimiento (conteos), que llega del servidor y puede faltar mientras carga.
  const relacionResponsable = device.responsable?.idInstitucionUsuario;
  const followByRelation = new Map((followUp ?? []).filter((row) => row.tipo === 'INSTITUCIONAL').map((row) => [row.idInstitucionUsuario, row]));
  const followByEmail = new Map((followUp ?? []).filter((row) => row.tipo === 'INDIVIDUAL').map((row) => [row.correoElectronico, row]));
  // `ref`: cómo nombra el servidor a este usuario en la exportación (institucional por id de relación, individual por correo).
  const users = [
    ...(device.responsable ? [{
      key: `institucional-${relacionResponsable}`, nombre: personLabel(device.responsable), tipo: 'INSTITUCIONAL',
      correo: device.responsable.correoElectronico, rol: institutional ? 'Propietario asignado' : 'Responsable institucional',
      seguimiento: followByRelation.get(relacionResponsable),
      ref: { tipo: 'INSTITUCIONAL', idInstitucionUsuario: relacionResponsable },
    }] : []),
    ...(followUp ?? []).filter((row) => row.tipo === 'INSTITUCIONAL' && row.idInstitucionUsuario !== relacionResponsable).map((row) => ({
      key: `institucional-${row.idInstitucionUsuario}`, nombre: personLabel(row), tipo: 'INSTITUCIONAL',
      correo: row.correoElectronico, rol: 'Cuenta institucional', seguimiento: row,
      ref: { tipo: 'INSTITUCIONAL', idInstitucionUsuario: row.idInstitucionUsuario },
    })),
    ...(device.cuentasIndividuales ?? []).map((account) => ({
      key: `individual-${account.correoElectronico ?? personLabel(account)}`, nombre: personLabel(account), tipo: 'INDIVIDUAL',
      correo: account.correoElectronico, rol: 'Cuenta individual', seguimiento: followByEmail.get(account.correoElectronico),
      ref: { tipo: 'INDIVIDUAL', correoElectronico: account.correoElectronico },
    })),
  ];
  const termino = userFilter.texto.trim().toLowerCase();
  const visibleUsers = users.filter((user) => (!userFilter.tipo || user.tipo === userFilter.tipo)
    && (!termino || `${user.nombre} ${user.correo ?? ''}`.toLowerCase().includes(termino)));
  // Una cuenta individual sin correo no se puede identificar en la exportación: no se ofrece para marcar.
  const chosenUsers = users.filter((user) => selectedUsers.has(user.key) && (user.ref.tipo === 'INSTITUCIONAL' || user.ref.correoElectronico));
  const allVisibleSelected = visibleUsers.length > 0 && visibleUsers.every((user) => selectedUsers.has(user.key));

  function toggleUser(key) {
    setSelectedUsers((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  function toggleVisibleUsers() {
    setSelectedUsers((current) => {
      const next = new Set(current);
      visibleUsers.forEach((user) => (allVisibleSelected ? next.delete(user.key) : next.add(user.key)));
      return next;
    });
  }

  return (
    <>
      <section className="panel" aria-labelledby="dispositivo-titulo">
        <div className="panel-head">
          <div className="panel-title">
            <span className="panel-icon"><Cpu size={22} aria-hidden="true" /></span>
            <div>
              {institutional ? <h2 id="dispositivo-titulo">{device.nombre || device.codigoDispositivo}</h2> : <h1 id="dispositivo-titulo">{device.nombre || device.codigoDispositivo}</h1>}
              <p><Badge tone={toneFromClass(stateBadge(device.estado))}>{DEVICE_STATES[device.estado]}</Badge>{' '}
                {device.disponibleParaMedir ? 'Disponible para medir' : 'No disponible para nuevas mediciones'}</p>
            </div>
          </div>
          {permisos.puedeEditar && !editing && (
            <button type="button" className="btn btn-outline" onClick={() => { setNotice(''); setEditing(true); }}>
              <Pencil size={16} aria-hidden="true" /> Modificar
            </button>
          )}
        </div>
        {notice && <Alert kind="success">{notice}</Alert>}
        {error && <Alert>{error}</Alert>}
        <dl className="data-list">
          <Row label="Identificador">{device.idDispositivo}</Row>
          <Row label="Código">{device.codigoDispositivo}</Row>
          <Row label="Nombre">{device.nombre}</Row>
          <Row label="Modelo">{device.modelo}</Row>
          <Row label="Sensor">{device.modeloSensor}</Row>
          <Row label="Firmware">{device.versionFirmware}</Row>
          <Row label="Estado operativo">{DEVICE_STATES[device.estado]}</Row>
          <Row label="Institución">{institutional ? undefined : device.nombreInstitucion ?? 'Sin asignar'}</Row>
          <Row label="Registrado">{formatDateTime(device.fechaRegistro)}</Row>
          <Row label="Registrado por">{registrationText(device.registro)}</Row>
          <Row label="Asignado desde">{device.fechaAsignacionInstitucional && formatDateTime(device.fechaAsignacionInstitucional)}</Row>
        </dl>
        <div className="export-toolbar device-export" role="group" aria-label="Exportar datos del dispositivo">
          <ActionMenu label="Exportar datos del dispositivo" buttonClassName="btn btn-primary btn-sm"
            trigger={<><Download size={16} aria-hidden="true" /> Exportar</>}
            items={EXPORT_FORMATS.map((item) => ({ key: item.value, label: item.label, onSelect: () => exportDevice(item.value), disabled: exporting }))} />
        </div>
        {retired && <Alert kind="info">Este dispositivo fue descomisionado: se conserva su historial pero ya no admite cambios ni mediciones nuevas.</Alert>}
      </section>

      {editing && (
        <DeviceForm api={api} device={device} institutional={institutional} handleOperationError={handleOperationError}
          onCancel={() => setEditing(false)}
          onSaved={(saved) => { setEditing(false); setDevice(saved); setNotice('Guardamos los cambios del dispositivo.'); load(); }} />
      )}

      {permisos.puedeCambiarEstado && (
        <section className="panel" aria-labelledby="dispositivo-estado">
          <h2 id="dispositivo-estado">Cambiar estado</h2>
          <p className="field-hint">Un dispositivo que no está operativo no puede iniciar ni continuar adquisiciones.</p>
          <div className="form-grid">
            <SelectField label="Nuevo estado" value={state.estado} onChange={(event) => setState((c) => ({ ...c, estado: event.target.value }))}>
              {EDITABLE_STATES.map((key) => <option key={key} value={key}>{DEVICE_STATES[key]}</option>)}
            </SelectField>
            <TextField label="Motivo (opcional)" maxLength={300} value={state.motivo} onChange={(event) => setState((c) => ({ ...c, motivo: event.target.value }))} />
          </div>
          <div className="form-actions">
            <SubmitButton type="button" loading={busy} loadingLabel="Guardando…" className="btn btn-outline" disabled={busy || state.estado === device.estado}
              onClick={() => run(() => api.setState(idDispositivo, state.estado, state.motivo.trim()), `El dispositivo quedó ${DEVICE_STATES[state.estado].toLowerCase()}.`)}>
              Cambiar estado
            </SubmitButton>
          </div>
        </section>
      )}

      {/* Un dispositivo vinculado a una cuenta individual no se asigna a una institución. */}
      {permisos.puedeCambiarResponsable && (
        <section className="panel" aria-labelledby="dispositivo-responsable">
          <h2 id="dispositivo-responsable">Responsable</h2>
          <p className="field-hint">Solo integrantes activos de la institución del dispositivo.</p>
          <SelectField label="Responsable" value={responsibleId} onChange={(event) => setResponsibleId(event.target.value)}>
            <option value="">Sin responsable</option>
            {responsibles.map((person) => <option key={person.idInstitucionUsuario} value={person.idInstitucionUsuario}>{personLabel(person)}</option>)}
          </SelectField>
          <div className="form-actions">
            <SubmitButton type="button" loading={busy} loadingLabel="Guardando…" className="btn btn-outline"
              disabled={busy || responsibleId === (device.responsable?.idInstitucionUsuario ?? '')}
              onClick={() => run(() => api.setResponsible(idDispositivo, responsibleId || null), 'Cambiamos el responsable.')}>
              Cambiar responsable
            </SubmitButton>
          </div>
        </section>
      )}

      {(permisos.puedeDesvincular || permisos.puedeDescomisionar) && (
        <section className="panel is-danger" aria-labelledby="dispositivo-retiro">
          <h2 id="dispositivo-retiro">Retirar</h2>
          <p className="field-hint">El dispositivo y las mediciones realizadas con él se conservan siempre.</p>
          <div className="form-actions">
            {confirming ? (
              <>
                <span className="field-hint">
                  {confirming === 'unassign'
                    ? '¿Desvincular el dispositivo de la institución? Queda sin institución ni responsable.'
                    : '¿Descomisionar definitivamente? Sigue en el inventario como «Descomisionado», conserva su historial y no se puede reactivar ni volver a usar para medir.'}
                </span>
                <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setConfirming(null)}>Volver</button>
                <button type="button" className="btn btn-primary" disabled={busy}
                  onClick={() => (confirming === 'unassign'
                    ? run(() => api.unassign(idDispositivo), 'Desvinculamos el dispositivo.')
                    : run(() => api.decommission(idDispositivo), 'El dispositivo quedó descomisionado.'))}>
                  {busy && <span className="spinner" aria-hidden="true" />} Confirmar
                </button>
              </>
            ) : (
              <>
                {permisos.puedeDesvincular && (
                  <button type="button" className="btn btn-outline" onClick={() => setConfirming('unassign')}>
                    <Link2Off size={16} aria-hidden="true" /> Desvincular
                  </button>
                )}
                {permisos.puedeDescomisionar && (
                  <button type="button" className="btn btn-outline" onClick={() => setConfirming('decommission')}>
                    <Ban size={16} aria-hidden="true" /> Descomisionar
                  </button>
                )}
              </>
            )}
          </div>
        </section>
      )}

      <section className="panel" aria-labelledby="dispositivo-usuarios">
        <h2 id="dispositivo-usuarios">Usuarios del dispositivo</h2>
        <p className="field-hint">
          Quienes tienen o usan este dispositivo.{institutional ? ' Solo se muestra el responsable de esta institución.' : ''}
        </p>
        {users.length === 0 ? (
          <p className="field-hint">Ningún usuario tiene este dispositivo.</p>
        ) : (
          <>
            <div className="form-grid">
              <TextField label="Buscar por nombre o correo" value={userFilter.texto} maxLength={100}
                onChange={(event) => setUserFilter((c) => ({ ...c, texto: event.target.value }))} />
              <SelectField label="Tipo de cuenta" value={userFilter.tipo}
                onChange={(event) => setUserFilter((c) => ({ ...c, tipo: event.target.value }))}>
                <option value="">Todas</option>
                <option value="INSTITUCIONAL">Institucional</option>
                <option value="INDIVIDUAL">Individual</option>
              </SelectField>
            </div>
            {visibleUsers.length === 0 ? (
              <p className="field-hint">Ningún usuario coincide con el filtro.</p>
            ) : (
              <>
                <div className="export-toolbar" role="group" aria-label="Exportar usuarios seleccionados">
                  <ExportFormatMenu label="Exportar" ariaLabel="Exportar usuarios del dispositivo" busy={exporting} scopes={[
                    {
                      label: `Exportar seleccionados${chosenUsers.length > 0 ? ` (${chosenUsers.length})` : ''}`, disabled: chosenUsers.length === 0,
                      onPick: (format) => exportUsers(chosenUsers, format),
                    },
                  ]} />
                  <label className="field-hint" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <input type="checkbox" className="export-check" checked={allVisibleSelected} disabled={exporting}
                      onChange={toggleVisibleUsers} aria-label="Seleccionar todos los usuarios visibles" />
                    Seleccionar todos los visibles
                  </label>
                </div>
                <ul className="member-list-items" aria-label="Usuarios del dispositivo">
                  {visibleUsers.map((user) => (
                    <li key={user.key} className="member-row">
                      <span className="export-check-slot">
                        {(user.ref.tipo === 'INSTITUCIONAL' || user.ref.correoElectronico) && (
                          <input type="checkbox" className="export-check" checked={selectedUsers.has(user.key)} disabled={exporting}
                            onChange={() => toggleUser(user.key)} aria-label={`Seleccionar a ${user.nombre}`} />
                        )}
                      </span>
                      <span>
                        <b>{user.nombre}</b>
                        <span style={{ display: 'block', fontSize: '0.9em' }}>{user.rol}{user.correo ? ` · ${user.correo}` : ''}</span>
                        {user.seguimiento && <FollowUpLine row={user.seguimiento} />}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </section>
    </>
  );
}
