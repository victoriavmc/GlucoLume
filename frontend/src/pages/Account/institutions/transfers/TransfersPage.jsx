// /app/instituciones/:id/pacientes/transferencias — Transferencias (RF32).
// «Todas» es el historial completo de la institución, con filtros por operador, estado, orden y búsqueda (identificador, nombre o apellido).
// Un operador ve las suyas («Recibidas» y «Enviadas») y responde las que recibe. Todo sale de FastAPI; las acciones disponibles las
// informa el backend en cada transferencia (puedeAceptar, puedeCancelar). Nunca se muestra el documento del paciente.

import { ArrowRightLeft, Check, ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';

import * as institutionsApi from '../../../../api/institutionsApi.js';
import { Alert, SelectField, TextField } from '../../../../components/FormControls.jsx';
import { Badge } from '../../../../components/Badge.jsx';
import { EmptyState } from '../../../../components/EmptyState.jsx';
import { TabPanel, Tabs } from '../../../../components/Tabs.jsx';
import { PatientIdentity, fullName as personName } from '../../../../components/PatientIdentity.jsx';
import { useLatestRequest } from '../../../../utils/useLatestRequest.js';
import { SEXO_LABELS, formatDateTime } from '../institutionFormat.js';
import '../exportControls.css';

const PAGE_SIZE = 10;
const COLLECT_SIZE = 50; // tamaño de página al reunir todas las pendientes (máximo del backend)
const STATES = { PENDIENTE: 'Pendiente', ACEPTADA: 'Aceptada', RECHAZADA: 'Rechazada', CANCELADA: 'Cancelada' };
const TABS = {
  todas: { label: 'Todas', title: 'Todas las transferencias', operatorOnly: false },
  recibidas: { label: 'Recibidas', title: 'Transferencias recibidas', operatorOnly: true },
  enviadas: { label: 'Enviadas', title: 'Transferencias enviadas', operatorOnly: true },
};
const STATE_OPTIONS = [
  { value: '', label: 'Todos los estados' },
  { value: 'PENDIENTE', label: 'Pendientes' },
  { value: 'ACEPTADA', label: 'Aceptadas' },
  { value: 'RECHAZADA', label: 'Rechazadas' },
  { value: 'CANCELADA', label: 'Canceladas' },
];
const ORDER_OPTIONS = [{ value: 'recientes', label: 'Más recientes' }, { value: 'antiguas', label: 'Más antiguas' }];
const BULK = {
  accept: { label: 'Aceptar', done: 'aceptadas', call: institutionsApi.acceptTransfer, allowed: (t) => t.puedeAceptar },
  reject: { label: 'Rechazar', done: 'rechazadas', call: institutionsApi.rejectTransfer, allowed: (t) => t.puedeAceptar },
  cancel: { label: 'Cancelar solicitud', done: 'canceladas', call: institutionsApi.cancelTransfer, allowed: (t) => t.puedeCancelar },
};

const fullName = (party) => (party ? [party.nombre, party.apellido].filter(Boolean).join(' ') || 'Operador' : 'No registrado');

function TransferRow({ transfer, busyId, confirming, selected, onToggle, onAsk, onAct, onBack }) {
  const { paciente } = transfer;
  const busy = busyId === transfer.idTransferenciaPerfil;
  const asking = confirming?.id === transfer.idTransferenciaPerfil ? confirming.action : null;
  const selectable = transfer.estado === 'PENDIENTE';
  const messages = {
    accept: '¿Aceptar? El paciente y sus mediciones pasan a tu cargo.',
    reject: '¿Rechazar la transferencia? El paciente sigue con quien lo transfería.',
    cancel: '¿Cancelar la solicitud?',
  };
  return (
    <li className="member-row">
      <span className="export-check-slot">
        {selectable && (
          <input type="checkbox" className="export-check" checked={selected} onChange={() => onToggle(transfer.idTransferenciaPerfil)}
            aria-label={`Seleccionar transferencia de ${paciente.identificadorPseudonimo}`} />
        )}
      </span>
      <span>
        <PatientIdentity name={personName(paciente)} code={paciente.identificadorPseudonimo} available={paciente.datosIdentificativos} />
        <small>{paciente.edad !== null ? `${paciente.edad} años` : 'Edad sin informar'} · {SEXO_LABELS?.[paciente.sexoModelo] ?? paciente.sexoModelo}</small>
        <br />
        <small>Operador de origen: {fullName(transfer.origen)} → Operador destinatario: {fullName(transfer.destino)}</small>
        <br />
        <small>
          Solicitada: {formatDateTime(transfer.fechaPeticion)}
          {transfer.fechaTransferencia && ` · Efectiva: ${formatDateTime(transfer.fechaTransferencia)}`}
        </small>
        {transfer.observacion && (<><br /><small>Observación: {transfer.observacion}</small></>)}
        <br />
        <Badge tone={transfer.estado === 'ACEPTADA' ? 'success' : 'neutral'}>{STATES[transfer.estado]}</Badge>
        {transfer.tipo === 'REASIGNACION' && <> <Badge tone="neutral">Reasignación directa</Badge></>}
        {' '}
        <Link to={transfer.idTransferenciaPerfil} className="btn btn-ghost"
          aria-label={`Ver detalle de la transferencia de ${paciente.identificadorPseudonimo}`}>Ver detalle</Link>
      </span>
      {(transfer.puedeAceptar || transfer.puedeCancelar) && (
        <span className="member-actions">
          {asking ? (
            <>
              <span className="field-hint">{messages[asking]}</span>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => onAct(transfer, asking)}>
                {busy && <span className="spinner" aria-hidden="true" />} Confirmar
              </button>
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={onBack}>Volver</button>
            </>
          ) : (
            <>
              {transfer.puedeAceptar && (
                <>
                  <button type="button" className="btn btn-primary" onClick={() => onAsk(transfer, 'accept')}
                    aria-label={`Aceptar transferencia de ${paciente.identificadorPseudonimo}`}>
                    <Check size={16} aria-hidden="true" /> Aceptar
                  </button>
                  <button type="button" className="btn btn-outline" onClick={() => onAsk(transfer, 'reject')}
                    aria-label={`Rechazar transferencia de ${paciente.identificadorPseudonimo}`}>
                    <X size={16} aria-hidden="true" /> Rechazar
                  </button>
                </>
              )}
              {transfer.puedeCancelar && (
                <button type="button" className="btn btn-outline" onClick={() => onAsk(transfer, 'cancel')}
                  aria-label={`Cancelar transferencia de ${paciente.identificadorPseudonimo}`}>
                  <X size={16} aria-hidden="true" /> Cancelar solicitud
                </button>
              )}
            </>
          )}
        </span>
      )}
    </li>
  );
}

export function TransfersPage() {
  const { institution, handleOperationError } = useOutletContext();
  const isOperator = institution.rolInstitucion === 'OPERADOR';
  const tabs = Object.entries(TABS).filter(([, tab]) => isOperator || !tab.operatorOnly);
  const [searchParams] = useSearchParams();
  const requested = searchParams.get('direccion');
  const [direccion, setDireccion] = useState(
    tabs.some(([key]) => key === requested) ? requested : isOperator ? 'recibidas' : 'todas',
  );
  const [pagina, setPagina] = useState(1);
  const [filters, setFilters] = useState({ busqueda: '', operador: '', estado: '', orden: 'recientes' });
  const [searchText, setSearchText] = useState('');
  const [operators, setOperators] = useState([]);
  const [page, setPage] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirming, setConfirming] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [selected, setSelected] = useState(() => new Set());
  const [bulk, setBulk] = useState(null); // { action, ids } pendiente de confirmar
  const [bulkBusy, setBulkBusy] = useState(false);

  const beginRequest = useLatestRequest(); // una respuesta lenta de un filtro anterior no pisa a la del filtro actual

  // Filtros que viajan al backend (los vacíos no se envían).
  const baseFilters = useCallback(() => ({
    direccion,
    orden: filters.orden,
    estado: filters.estado || undefined,
    operador: filters.operador || undefined,
    busqueda: filters.busqueda || undefined,
  }), [direccion, filters]);

  const load = useCallback(async () => {
    const isCurrent = beginRequest();
    try {
      const result = await institutionsApi.listTransfers(institution.idInstitucion, { ...baseFilters(), pagina, tamanioPagina: PAGE_SIZE });
      if (isCurrent()) setPage(result);
    } catch (loadError) {
      if (!isCurrent()) return;
      setError(handleOperationError(loadError));
      setPage({ items: [], total: 0, pagina: 1, tamanioPagina: PAGE_SIZE });
    }
  }, [institution.idInstitucion, baseFilters, pagina, handleOperationError, beginRequest]);

  useEffect(() => {
    load();
  }, [load]);

  // Operadores de la institución (también los dados de baja: sus transferencias figuran en el historial).
  useEffect(() => {
    if (isOperator) return undefined;
    let active = true;
    institutionsApi.listMembers(institution.idInstitucion, 'OPERADOR', { incluirBajas: true }).then(
      (list) => { if (active) setOperators(list.filter((member) => member.estadoRelacion !== 'PENDIENTE')); },
      () => { if (active) setOperators([]); },
    );
    return () => { active = false; };
  }, [institution.idInstitucion, isOperator]);

  // Cambiar cualquier filtro vuelve a la primera página y descarta la selección.
  function changeFilter(patch) {
    setFilters((current) => ({ ...current, ...patch }));
    setPagina(1);
    setSelected(new Set());
    setBulk(null);
  }

  function applySearch(event) {
    event.preventDefault();
    changeFilter({ busqueda: searchText.trim() });
  }

  function clearFilters() {
    setSearchText('');
    changeFilter({ busqueda: '', operador: '', estado: '', orden: 'recientes' });
  }

  function toggleSelected(id) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // Reúne TODAS las pendientes que cumplen los filtros actuales (no solo las de la página visible).
  async function selectAllPending() {
    setError('');
    setNotice('');
    try {
      const ids = [];
      let current = 1;
      let total = 1;
      while (ids.length < total) {
        // eslint-disable-next-line no-await-in-loop
        const result = await institutionsApi.listTransfers(institution.idInstitucion,
          { ...baseFilters(), estado: 'PENDIENTE', pagina: current, tamanioPagina: COLLECT_SIZE });
        total = result.total;
        ids.push(...result.items.map((item) => item.idTransferenciaPerfil));
        if (result.items.length === 0) break;
        current += 1;
      }
      setSelected(new Set(ids));
      setBulk(null);
      if (ids.length === 0) setNotice('No hay transferencias pendientes con estos filtros.');
    } catch (selectError) {
      setError(handleOperationError(selectError));
    }
  }

  async function act(transfer, action) {
    setBusyId(transfer.idTransferenciaPerfil);
    setError('');
    setNotice('');
    const calls = { accept: institutionsApi.acceptTransfer, reject: institutionsApi.rejectTransfer, cancel: institutionsApi.cancelTransfer };
    const done = {
      accept: 'Aceptaste la transferencia: el paciente ya está a tu cargo.',
      reject: 'Rechazaste la transferencia. El paciente sigue con quien lo transfería.',
      cancel: 'Cancelaste la solicitud de transferencia.',
    };
    try {
      await calls[action](institution.idInstitucion, transfer.idTransferenciaPerfil);
      setNotice(done[action]);
      setConfirming(null);
    } catch (actionError) {
      setError(handleOperationError(actionError));
      setConfirming(null);
    } finally {
      setBusyId(null);
      await load();
    }
  }

  // Acción masiva sobre las seleccionadas. Las que están en la página visible se omiten si el backend no permite la acción para este
  // usuario (puedeAceptar / puedeCancelar). Las de otras páginas no se conocen acá: se intentan y el backend rechaza las que no correspondan.
  async function runBulk() {
    if (!bulk) return;
    const definition = BULK[bulk.action];
    const visible = new Map((page?.items ?? []).map((item) => [item.idTransferenciaPerfil, item]));
    const idsToRun = bulk.ids.filter((id) => !visible.has(id) || definition.allowed(visible.get(id)));
    setBulkBusy(true);
    setError('');
    setNotice('');
    let done = 0;
    let failed = 0;
    for (const id of idsToRun) {
      try {
        // eslint-disable-next-line no-await-in-loop
        await definition.call(institution.idInstitucion, id);
        done += 1;
      } catch {
        failed += 1;
      }
    }
    setBulkBusy(false);
    setBulk(null);
    setSelected(new Set());
    const skipped = bulk.ids.length - idsToRun.length;
    setNotice(`${done} ${definition.done}${failed ? ` · ${failed} con error` : ''}${skipped ? ` · ${skipped} omitidas (no podés hacer esta acción en ellas)` : ''}.`);
    if (failed) setError('Algunas transferencias no se pudieron procesar: revisá el estado de cada una.');
    await load();
  }

  const totalPages = page ? Math.max(1, Math.ceil(page.total / PAGE_SIZE)) : 1;
  const pending = page ? page.items.filter((item) => item.estado === 'PENDIENTE') : [];
  const answered = page ? page.items.filter((item) => item.estado !== 'PENDIENTE') : [];
  const selectedActionable = (key) => (page?.items ?? []).some((item) => selected.has(item.idTransferenciaPerfil) && BULK[key].allowed(item));
  const rowProps = {
    busyId, confirming, selected: false,
    onAsk: (transfer, action) => { setNotice(''); setConfirming({ id: transfer.idTransferenciaPerfil, action }); },
    onAct: act, onBack: () => setConfirming(null), onToggle: toggleSelected,
  };
  const rowFor = (item) => (
    <TransferRow key={item.idTransferenciaPerfil} transfer={item} {...rowProps} selected={selected.has(item.idTransferenciaPerfil)} />
  );
  const filtersActive = Boolean(filters.busqueda || filters.operador || filters.estado || filters.orden !== 'recientes');

  return (
    <section className="panel" aria-labelledby="transferencias-titulo">
      <div className="panel-title">
        <span className="panel-icon"><ArrowRightLeft size={22} aria-hidden="true" /></span>
        <div>
          <h2 id="transferencias-titulo">{TABS[direccion].title}</h2>
          <p>El responsable de un paciente cambia solo cuando el operador destinatario acepta.</p>
        </div>
      </div>
      {tabs.length > 1 && (
        <Tabs label="Tipo de transferencias" idBase="transfers" variant="pill" value={direccion}
          items={tabs.map(([key, tab]) => ({ key, label: tab.label }))}
          onChange={(key) => { setDireccion(key); setPagina(1); setPage(null); setConfirming(null); setNotice(''); setSelected(new Set()); setBulk(null); }} />
      )}
      {notice && <Alert kind="success">{notice}</Alert>}
      {error && <Alert>{error}</Alert>}

      <form className="export-toolbar transfers-filters" role="search" aria-label="Buscar y filtrar transferencias" onSubmit={applySearch} noValidate>
        <TextField label="Buscar por identificador, nombre o apellido" icon={Search} maxLength={100} value={searchText}
          onChange={(event) => setSearchText(event.target.value)} />
        <button type="submit" className="btn btn-outline">Buscar</button>
        {!isOperator && (
          <SelectField label="Operador" value={filters.operador} onChange={(event) => changeFilter({ operador: event.target.value })}>
            <option value="">Todos los operadores</option>
            {operators.map((operator) => (
              <option key={operator.idInstitucionUsuario} value={operator.idInstitucionUsuario}>
                {[operator.nombre, operator.apellido].filter(Boolean).join(' ') || 'Operador'}
              </option>
            ))}
          </SelectField>
        )}
        <SelectField label="Estado" value={filters.estado} options={STATE_OPTIONS}
          onChange={(event) => changeFilter({ estado: event.target.value })} />
        <SelectField label="Orden" value={filters.orden} options={ORDER_OPTIONS}
          onChange={(event) => changeFilter({ orden: event.target.value })} />
        {filtersActive && <button type="button" className="btn btn-ghost" onClick={clearFilters}>Limpiar filtros</button>}
      </form>

      <div className="export-toolbar">
        <button type="button" className="btn btn-outline" onClick={selectAllPending}>Seleccionar todas las pendientes</button>
        {selected.size > 0 && (
          <>
            <span className="field-hint" role="status">{selected.size} seleccionada{selected.size === 1 ? '' : 's'}</span>
            <button type="button" className="btn btn-ghost" onClick={() => { setSelected(new Set()); setBulk(null); }}>Quitar selección</button>
            {['accept', 'reject', 'cancel'].filter(selectedActionable).map((key) => (
              <button key={key} type="button" className="btn btn-primary" disabled={bulkBusy}
                onClick={() => setBulk({ action: key, ids: [...selected] })}>
                {BULK[key].label} seleccionadas
              </button>
            ))}
          </>
        )}
      </div>
      {bulk && (
        <Alert kind="warning">
          ¿{BULK[bulk.action].label.toLowerCase()} las transferencias seleccionadas que te correspondan? Se omiten las que no podés responder.{' '}
          <button type="button" className="btn btn-primary" disabled={bulkBusy} onClick={runBulk}>
            {bulkBusy && <span className="spinner" aria-hidden="true" />} Confirmar
          </button>{' '}
          <button type="button" className="btn btn-ghost" disabled={bulkBusy} onClick={() => setBulk(null)}>Volver</button>
        </Alert>
      )}

      <TabPanel idBase="transfers" value={direccion} className="ui-stack">
      {page === null ? (
        <p className="field-hint" role="status">Cargando transferencias…</p>
      ) : page.items.length === 0 ? (
        <EmptyState variant="framed" headingLevel={0}
          title={filtersActive ? 'No hay transferencias con estos filtros.' : 'No hay transferencias en esta sección.'} />
      ) : direccion === 'todas' ? (
        <ul className="member-list-items" aria-label={TABS[direccion].title}>
          {page.items.map(rowFor)}
        </ul>
      ) : (
        <>
          {pending.length > 0 && (
            <>
              <h3 className="member-list-title">Pendientes</h3>
              <ul className="member-list-items" aria-label="Transferencias pendientes">
                {pending.map(rowFor)}
              </ul>
            </>
          )}
          {answered.length > 0 && (
            <>
              <h3 className="member-list-title">{direccion === 'recibidas' ? 'Historial de respuestas' : 'Respondidas y canceladas'}</h3>
              <ul className="member-list-items" aria-label="Transferencias respondidas">
                {answered.map(rowFor)}
              </ul>
            </>
          )}
        </>
      )}
      </TabPanel>
      {page && page.total > PAGE_SIZE && (
        <nav className="pagination" aria-label="Páginas de transferencias">
          <button type="button" className="btn btn-ghost" disabled={pagina <= 1} onClick={() => setPagina((p) => p - 1)}>
            <ChevronLeft size={16} aria-hidden="true" /> Anterior
          </button>
          <span>Página {page.pagina} de {totalPages} · {page.total} transferencias</span>
          <button type="button" className="btn btn-ghost" disabled={pagina >= totalPages} onClick={() => setPagina((p) => p + 1)}>
            Siguiente <ChevronRight size={16} aria-hidden="true" />
          </button>
        </nav>
      )}
    </section>
  );
}
