// Inventario de dispositivos: encabezado con la única acción de alta, resumen de estados, listado con búsqueda, filtros,
// paginación y exportación. Compartido por el inventario global (plataforma) y el de cada institución; cambia solo `api` y lo que
// el backend permite. En una institución el alta asigna el dispositivo al propietario (lo decide FastAPI) y lo único que se
// modifica desde la lista es el estado; la autorización de cada operación se vuelve a validar en el servidor.

import {
  AlertCircle, Archive, CheckCircle2, ChevronLeft, ChevronRight, Download, MoreHorizontal, PackageOpen, Plus, Search, Wrench,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import { ActionMenu } from '../../../components/ActionMenu.jsx';
import { Badge, toneFromClass } from '../../../components/Badge.jsx';
import { EmptyState } from '../../../components/EmptyState.jsx';
import { Alert, SelectField, TextField } from '../../../components/FormControls.jsx';
import { Modal } from '../../../components/Modal.jsx';
import { PageHeader } from '../../../components/PageHeader.jsx';
import { saveBlob } from '../../../utils/downloadFile.js';
import { EXPORT_FORMATS } from '../../../utils/exportFormats.js';
import { useLatestRequest } from '../../../utils/useLatestRequest.js';
import '../institutions/InstitutionPanel.css';
import '../institutions/exportControls.css';
import './DevicesInventory.css';
import { DeviceForm } from './DeviceForm.jsx';
import { DEVICE_STATES, EDITABLE_STATES, personLabel, stateBadge } from './deviceFormat.js';

const PAGE_SIZE = 10;
const EMPTY_FILTERS = { busqueda: '', estado: '', asignado: '' };
const EMPTY_SUMMARY = { total: 0, operativos: 0, enMantenimiento: 0, fueraDeServicio: 0, descomisionados: 0, asignados: 0, sinAsignar: 0 };

/** Total y cuatro estados en una sola fila (en pantallas angostas, se apilan). Cada estado lleva su color semántico y su icono. */
const STATUS_ITEMS = [
  { key: 'operativos', label: 'Operativos', tone: 'ok', icon: CheckCircle2 },
  { key: 'enMantenimiento', label: 'En mantenimiento', tone: 'warn', icon: Wrench },
  { key: 'fueraDeServicio', label: 'Fuera de servicio', tone: 'danger', icon: AlertCircle },
  { key: 'descomisionados', label: 'Descomisionados', tone: 'muted', icon: Archive },
];

function Summary({ summary, failed, institutional }) {
  if (!summary) {
    return <p className="field-hint" role="status">{failed ? 'No pudimos cargar los indicadores.' : 'Cargando indicadores…'}</p>;
  }
  return (
    <ul className="device-summary" aria-label="Indicadores del inventario">
      <li className="device-summary-item is-total">
        <span>Total de dispositivos</span>
        <b>{summary.total}</b>
      </li>
      {STATUS_ITEMS.map(({ key, label, tone, icon: Icon }) => (
        <li key={key} className={`device-summary-item is-${tone}`}>
          <span><Icon size={16} aria-hidden="true" /> {label}</span>
          <b>{summary[key]}</b>
        </li>
      ))}
      {!institutional && (
        <>
          <li className="device-summary-item is-muted"><span>Asignados</span><b>{summary.asignados}</b></li>
          <li className="device-summary-item is-muted"><span>Sin asignar</span><b>{summary.sinAsignar}</b></li>
        </>
      )}
    </ul>
  );
}

/** Explicaciones del inventario en un desplegable compacto. Las advertencias de operaciones irreversibles viven en esas operaciones. */
function InventoryNote() {
  return (
    <div className="device-note" role="note">
      <details>
        <summary>Cómo se registran los dispositivos y qué significa cada estado</summary>
        <ul>
          <li><b>Registro automático:</b> cuando un operador conecta un Arduino nuevo, el dispositivo se registra solo y los dispositivos quedan a cargo del propietario/a de la institución. Quien lo conectó no adquiere su titularidad.</li>
          <li><b>Registro manual:</b> sirve para cargar un equipo que todavía no se conectó (o con firmware sin identificador). Si ya está registrado, no se duplica: el sistema lo impide.</li>
          <li><b>Estado y disponibilidad:</b> «Operativo» indica que el dispositivo está habilitado administrativamente, pero no necesariamente conectado en tiempo real. El estado administrativo, la conexión y la disponibilidad real para medir son conceptos distintos.</li>
          <li><b>Descomisionado:</b> es definitivo. El dispositivo se conserva como historial y no se puede reactivar ni volver a usar para medir.</li>
        </ul>
      </details>
    </div>
  );
}

/** Eliminación física (solo administrador del sistema): elige a qué dispositivo pasan las mediciones y las cuentas vinculadas. */
function DeleteDeviceModal({ device, api, handleOperationError, onClose, onDeleted }) {
  const [usage, setUsage] = useState(null); // { mediciones, cuentas } del dispositivo que se elimina
  const [options, setOptions] = useState(null); // otros dispositivos posibles como destino
  const [destino, setDestino] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([api.get(device.idDispositivo), api.list({ pagina: 1, tamanioPagina: 100 })])
      .then(([detail, list]) => {
        if (!active) return;
        const others = list.items.filter((item) => item.idDispositivo !== device.idDispositivo && item.estado !== 'BAJA');
        setUsage({ mediciones: detail.medicionesRegistradas ?? 0, cuentas: detail.cantidadUsuarios ?? 0 });
        setOptions(others);
      })
      .catch((loadError) => {
        if (active) setError(handleOperationError(loadError));
      });
    return () => { active = false; };
  }, [api, device.idDispositivo, handleOperationError]);

  const needsDestination = usage !== null && (usage.mediciones > 0 || usage.cuentas > 0);
  const destinoCodigo = options?.find((item) => item.idDispositivo === destino)?.codigoDispositivo ?? '';

  async function remove() {
    setBusy(true);
    setError('');
    try {
      // Sin destino elegido, el servidor pasa cada cuenta a su dispositivo nuevo; si algo queda sin destino, lo informa.
      const result = await api.remove(device.idDispositivo, destino || undefined);
      onDeleted(device, result, destinoCodigo);
    } catch (removeError) {
      setError(handleOperationError(removeError));
      setBusy(false);
    }
  }

  return (
    <Modal title={`Eliminar ${device.codigoDispositivo}`} onClose={busy ? () => {} : onClose}
      actions={(
        <>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>Cancelar</button>
          <button type="button" className="btn btn-danger-outline" disabled={busy || !usage}
            aria-busy={busy || undefined} onClick={remove}>
            {busy && <span className="spinner" aria-hidden="true" />} Eliminar dispositivo
          </button>
        </>
      )}>
      <p>
        Se borra el registro de <b>{device.codigoDispositivo}</b>. Esta acción <b>no se puede deshacer</b>. Si preferís conservarlo como
        historial, usá «Descomisionar» en el detalle del dispositivo.
      </p>
      {usage && needsDestination && (
        <p>
          Tiene <b>{usage.mediciones}</b> {usage.mediciones === 1 ? 'medición' : 'mediciones'} y <b>{usage.cuentas}</b>{' '}
          {usage.cuentas === 1 ? 'cuenta vinculada' : 'cuentas vinculadas'}. Cada cuenta pasa sus mediciones a su dispositivo nuevo, y cada
          medición conserva su firmware y sensor de ese momento.
        </p>
      )}
      {error && <Alert>{error}</Alert>}
      {options && needsDestination && options.length > 0 && (
        <div className="ui-stack device-state-fields">
          <SelectField label="Destino para lo que no tenga dispositivo nuevo" value={destino} onChange={(event) => setDestino(event.target.value)}
            options={[{ value: '', label: 'Ninguno (solo si todo tiene dispositivo nuevo)' },
              ...options.map((item) => ({ value: item.idDispositivo, label: `${item.codigoDispositivo}${item.nombre ? ` · ${item.nombre}` : ''}` }))]} />
          <p className="field-hint">Si queda alguna medición sin destino (por ejemplo de una institución), elegí aquí a qué dispositivo pasa.</p>
        </div>
      )}
    </Modal>
  );
}

/** Cambio de estado administrativo desde la lista: pide confirmación explícita y no ofrece el retiro definitivo. */
function ChangeStateModal({ device, api, handleOperationError, onClose, onChanged }) {
  const [estado, setEstado] = useState(EDITABLE_STATES.find((state) => state !== device.estado) ?? 'OPERATIVO');
  const [motivo, setMotivo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    setBusy(true);
    setError('');
    try {
      await api.setState(device.idDispositivo, estado, motivo.trim());
      onChanged(device, estado);
    } catch (changeError) {
      setError(handleOperationError(changeError));
      setBusy(false);
    }
  }

  return (
    <Modal title={`Cambiar estado de ${device.codigoDispositivo}`} onClose={busy ? () => {} : onClose}
      actions={(
        <>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>Cancelar</button>
          <button type="button" className="btn btn-primary" disabled={busy || estado === device.estado} aria-busy={busy || undefined} onClick={save}>
            {busy && <span className="spinner" aria-hidden="true" />} Confirmar cambio
          </button>
        </>
      )}>
      <p>
        Estado actual: <b>{DEVICE_STATES[device.estado]}</b>. Un dispositivo que no está operativo no puede iniciar ni continuar mediciones.
        Las mediciones ya realizadas no se modifican.
      </p>
      {error && <Alert>{error}</Alert>}
      <div className="ui-stack device-state-fields">
        <SelectField label="Nuevo estado" value={estado} onChange={(event) => setEstado(event.target.value)}
          options={EDITABLE_STATES.map((key) => ({ value: key, label: DEVICE_STATES[key] }))} />
        <TextField label="Motivo (opcional)" maxLength={300} value={motivo} onChange={(event) => setMotivo(event.target.value)} />
      </div>
    </Modal>
  );
}

export function DevicesInventory({
  title, lead, api, institutional, institutionName, showOwner = true, canRegister, canAssign, canChangeState, canDelete, detailPath,
  handleOperationError, embedded,
}) {
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [pagina, setPagina] = useState(1);
  const [page, setPage] = useState(null);
  const [summary, setSummary] = useState(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [changing, setChanging] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(() => new Set()); // dispositivos marcados para exportar (solo de la página visible)
  const [exportFormat, setExportFormat] = useState('csv');
  const [exporting, setExporting] = useState(null); // clave de la exportación en curso: evita pedidos repetidos

  const beginRequest = useLatestRequest(); // una respuesta lenta de un filtro anterior no pisa a la del filtro actual

  const load = useCallback(async () => {
    const isCurrent = beginRequest();
    const params = { pagina, tamanioPagina: PAGE_SIZE };
    for (const [key, value] of Object.entries(filters)) if (value) params[key] = value;
    try {
      const [list, counts] = await Promise.all([api.list(params), api.summary()]);
      if (!isCurrent()) return;
      setPage(list);
      setSummary(counts);
      setLoadFailed(false);
      setError('');
    } catch (loadError) {
      if (!isCurrent()) return;
      // Error de carga: se informa como tal (no como inventario vacío) y se puede reintentar.
      setLoadFailed(true);
      setError(handleOperationError(loadError));
    }
  }, [api, filters, pagina, handleOperationError, beginRequest]);

  useEffect(() => {
    load();
  }, [load]);

  // Cambiar de página o de filtro limpia la selección: solo se exporta lo que se ve marcado.
  useEffect(() => {
    setSelected(new Set());
  }, [filters, pagina]);

  function update(field) {
    return (event) => {
      setFilters((current) => ({ ...current, [field]: event.target.value }));
      setPagina(1);
    };
  }

  const filtered = Object.values(filters).some(Boolean);
  const totalPages = page ? Math.max(1, Math.ceil(page.total / PAGE_SIZE)) : 1;
  // Inventario global: cuántos usuarios tienen o usan el dispositivo (el detalle muestra quiénes).
  const ownerText = (device) => {
    if (!institutional) return String(device.cantidadUsuarios ?? 0);
    if (device.responsable) return personLabel(device.responsable);
    if (device.esMio) return 'Vos';
    return showOwner ? 'Sin asignar' : '—';
  };
  const pageIds = page ? page.items.map((device) => device.idDispositivo) : [];
  const allVisibleSelected = pageIds.length > 0 && pageIds.every((id) => selected.has(id));

  function toggleAll() {
    setSelected(allVisibleSelected ? new Set() : new Set(pageIds));
  }

  function toggleOne(id) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // Filtros del listado, tal como los recibe el backend para exportar «todos».
  const exportFilters = () => ({
    busqueda: filters.busqueda.trim() || undefined,
    estado: filters.estado || undefined,
    asignado: filters.asignado === '' ? undefined : filters.asignado === 'true',
  });

  async function handleExport(key, body) {
    setExporting(key);
    setError('');
    setNotice('');
    try {
      const { blob, filename } = await api.exportList(body, exportFormat);
      saveBlob(blob, filename);
      setNotice(`Exportación lista: ${filename}.`);
    } catch (failure) {
      setError(handleOperationError(failure));
    } finally {
      setExporting(null);
    }
  }

  const register = (
    <button type="button" className="btn btn-primary" onClick={() => { setNotice(''); setRegistering(true); }}>
      <Plus size={18} aria-hidden="true" /> Registrar dispositivo
    </button>
  );

  const rowActions = (device) => {
    // El código ya lleva al detalle; el menú agrupa las operaciones individuales. Un descomisionado no cambia de estado.
    const items = [];
    if (canChangeState && device.estado !== 'BAJA') items.push({ key: 'state', label: 'Cambiar estado', onSelect: () => { setNotice(''); setChanging(device); } });
    if (canDelete) items.push({ key: 'delete', label: 'Eliminar', danger: true, groupStart: items.length > 0, onSelect: () => { setNotice(''); setDeleting(device); } });
    return items;
  };

  const countText = page ? `${page.total}` : '';

  return (
    <div className={embedded ? 'inventory' : 'page inventory'}>
      <PageHeader as={embedded ? 'h2' : 'h1'} title={title} description={lead}
        actions={canRegister && !registering ? register : undefined} />
      {notice && <Alert kind="success">{notice}</Alert>}
      {error && !loadFailed && <Alert>{error}</Alert>}

      <section className="panel device-panel" aria-labelledby="inventario-resumen">
        <h3 id="inventario-resumen" className="sr-only">Resumen del inventario</h3>
        <Summary summary={summary} failed={loadFailed && !summary} institutional={institutional} />
        {institutional && <InventoryNote />}
      </section>

      {registering && (
        <DeviceForm api={api} institutional={institutional} canAssign={canAssign} handleOperationError={handleOperationError}
          onCancel={() => setRegistering(false)}
          onSaved={(saved) => { setRegistering(false); setNotice(`Registramos el dispositivo ${saved.codigoDispositivo}.`); load(); }} />
      )}

      <section className="panel device-panel" aria-labelledby="inventario-listado">
        <div className="device-panel-head">
          <h3 id="inventario-listado">
            Dispositivos registrados
            {countText && <span className="device-count" aria-label={`${countText} dispositivos`}>{countText}</span>}
          </h3>
        </div>
        <form className="form-grid measurement-filters device-filters" aria-label="Filtros del inventario" onSubmit={(event) => event.preventDefault()}>
          <TextField label="Buscar" icon={Search} value={filters.busqueda} maxLength={100} onChange={update('busqueda')} placeholder="Código, nombre, modelo o responsable" />
          <SelectField label="Estado" value={filters.estado} onChange={update('estado')}>
            <option value="">Todos</option>
            {Object.entries(DEVICE_STATES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </SelectField>
          {!institutional && (
            <SelectField label="Asignación" value={filters.asignado} onChange={update('asignado')}>
              <option value="">Todos</option><option value="true">Asignados</option><option value="false">Sin asignar</option>
            </SelectField>
          )}
          {filtered && <button type="button" className="btn btn-ghost" onClick={() => { setFilters(EMPTY_FILTERS); setPagina(1); }}>Limpiar filtros</button>}
        </form>

        {loadFailed && page === null ? (
          <EmptyState variant="framed" icon={AlertCircle} title="No pudimos cargar el inventario."
            description="Revisá la conexión e intentá de nuevo."
            action={<button type="button" className="btn btn-outline" onClick={load}>Reintentar</button>} />
        ) : page === null ? (
          <p className="field-hint" role="status">Cargando dispositivos…</p>
        ) : page.items.length === 0 ? (
          filtered ? (
            <EmptyState variant="framed" icon={Search} title="No hay dispositivos que coincidan con los filtros."
              description="Probá con otro código, nombre o modelo, o limpiá los filtros."
              action={<button type="button" className="btn btn-outline" onClick={() => { setFilters(EMPTY_FILTERS); setPagina(1); }}>Limpiar filtros</button>} />
          ) : (
            <EmptyState variant="framed" icon={PackageOpen} title="Todavía no hay dispositivos en el inventario."
              description={institutional
                ? 'Registrá el primer dispositivo para comenzar a gestionar el inventario de esta institución.'
                : 'Registrá el primer dispositivo para comenzar a gestionar el inventario.'} />
          )
        ) : (
          <>
            <div className="export-toolbar device-export" role="group" aria-label="Exportar dispositivos">
              <select className="field-input field-select" aria-label="Formato de exportación" value={exportFormat}
                onChange={(event) => setExportFormat(event.target.value)}>
                {EXPORT_FORMATS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
              <button type="button" className="btn btn-outline btn-sm" disabled={selected.size === 0 || exporting !== null}
                onClick={() => handleExport('seleccion', { alcance: 'SELECCION', idsDispositivo: [...selected] })}>
                <Download size={16} aria-hidden="true" /> Exportar seleccionados{selected.size > 0 ? ` (${selected.size})` : ''}
              </button>
              <button type="button" className="btn btn-outline btn-sm" disabled={exporting !== null}
                onClick={() => handleExport('todos', { alcance: 'TODOS', ...exportFilters() })}>
                <Download size={16} aria-hidden="true" /> Exportar {filtered ? 'los filtrados' : 'todos'} ({page.total})
              </button>
            </div>
            <div className="table-scroll">
              <table className="data-table device-table" aria-label="Dispositivos">
                <thead>
                  <tr>
                    <th scope="col" className="export-check-cell">
                      <input type="checkbox" className="export-check" aria-label="Seleccionar todos los de esta página"
                        checked={allVisibleSelected} onChange={toggleAll} />
                    </th>
                    <th scope="col">Código</th><th scope="col">Nombre</th><th scope="col">Modelo</th><th scope="col">Estado</th>
                    {institutional && <th scope="col">Institución</th>}
                    <th scope="col">{institutional ? 'Propietario asignado' : 'Usuarios'}</th>
                    <th scope="col"><span className="sr-only">Acciones</span></th>
                  </tr>
                </thead>
                <tbody>
                  {page.items.map((device) => (
                    <tr key={device.idDispositivo}>
                      <td className="export-check-cell" data-label="Exportar">
                        <input type="checkbox" className="export-check" aria-label={`Seleccionar ${device.codigoDispositivo}`}
                          checked={selected.has(device.idDispositivo)} onChange={() => toggleOne(device.idDispositivo)} />
                      </td>
                      <th scope="row" data-label="Código">
                        <Link to={detailPath(device.idDispositivo)} className="patient-link" aria-label={`Ver detalle de ${device.codigoDispositivo}`}>
                          {device.codigoDispositivo}
                        </Link>
                      </th>
                      <td data-label="Nombre">{device.nombre ?? '—'}</td>
                      <td data-label="Modelo">{device.modelo ?? device.modeloSensor}</td>
                      <td data-label="Estado">
                        <Badge tone={toneFromClass(stateBadge(device.estado))}>
                          {device.estado === 'BAJA' && <Archive size={14} aria-hidden="true" />} {DEVICE_STATES[device.estado]}
                        </Badge>
                      </td>
                      {institutional && <td data-label="Institución">{institutionName ?? '—'}</td>}
                      <td data-label={institutional ? 'Propietario asignado' : 'Usuarios'}>{ownerText(device)}</td>
                      <td className="device-actions">
                        {rowActions(device).length > 0 && (
                          <ActionMenu label={`Acciones de ${device.codigoDispositivo}`} align="right" buttonClassName="btn btn-ghost device-menu-button"
                            trigger={<MoreHorizontal size={18} aria-hidden="true" />} items={rowActions(device)} />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {page.total > PAGE_SIZE && (
              <nav className="pagination" aria-label="Páginas del inventario">
                <button type="button" className="btn btn-ghost" disabled={pagina <= 1} onClick={() => setPagina((p) => p - 1)}>
                  <ChevronLeft size={16} aria-hidden="true" /> Anterior
                </button>
                <span>Página {page.pagina} de {totalPages} · {page.total} dispositivos</span>
                <button type="button" className="btn btn-ghost" disabled={pagina >= totalPages} onClick={() => setPagina((p) => p + 1)}>
                  Siguiente <ChevronRight size={16} aria-hidden="true" />
                </button>
              </nav>
            )}
          </>
        )}
      </section>

      {changing && (
        <ChangeStateModal device={changing} api={api} handleOperationError={handleOperationError} onClose={() => setChanging(null)}
          onChanged={(device, estado) => {
            setChanging(null);
            setNotice(`El dispositivo ${device.codigoDispositivo} quedó ${DEVICE_STATES[estado].toLowerCase()}.`);
            load();
          }} />
      )}

      {deleting && (
        <DeleteDeviceModal device={deleting} api={api} handleOperationError={handleOperationError} onClose={() => setDeleting(null)}
          onDeleted={(device, result, destinoCodigo) => {
            setDeleting(null);
            const total = result.medicionesTrasladadas;
            const automatic = result.medicionesAlDispositivoActual ?? 0;
            const rest = total - automatic;
            const parts = [];
            if (automatic > 0) parts.push(`${automatic} al dispositivo nuevo de su cuenta`);
            if (rest > 0) parts.push(`${rest} a ${destinoCodigo || 'otro dispositivo'}`);
            const moved = total > 0 ? ` Trasladamos ${total} ${total === 1 ? 'medición' : 'mediciones'}: ${parts.join(' y ')}.` : '';
            setNotice(`Eliminamos el dispositivo ${device.codigoDispositivo}.${moved}`);
            load();
          }} />
      )}
    </div>
  );
}
