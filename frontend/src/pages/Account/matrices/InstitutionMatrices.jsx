// /app/instituciones/:id/matrices — Matrices de estimación de la institución (propietario y moderador).
//   1. Matriz vigente: la que decide el backend para las mediciones (la institucional activa o, si no hay, la global activa y vigente).
//      Si no hay ninguna, lo dice con un aviso y no presenta una matriz inexistente, inactiva o vencida como vigente.
//   2. Matrices institucionales: todas las versiones, con buscador, filtro de estado y las operaciones que el backend permite.
// Todo sale de FastAPI (vigencia, reglas, permisos y estados); nada de la matriz global está escrito en React. Guardar una matriz
// no la activa, y activar o volver a la global nunca borra versiones ni modifica las mediciones ya registradas (cada medición guarda la
// matriz con la que se registró). GlucoLume es un prototipo experimental: las matrices son configuraciones de referencia para
// interpretar estimaciones experimentales, no una herramienta de diagnóstico ni una recomendación clínica.

import { AlertTriangle, ChevronDown, ChevronRight, Download, Globe2, Layers, Pencil, Play, Plus, RotateCcw, Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';

import * as matricesApi from '../../../api/matricesApi.js';
import { Badge } from '../../../components/Badge.jsx';
import { ActionMenu } from '../../../components/ActionMenu.jsx';
import { Alert, SelectField, TextField } from '../../../components/FormControls.jsx';
import { PageHeader } from '../../../components/PageHeader.jsx';
import { saveBlob } from '../../../utils/downloadFile.js';
import { EXPORT_FORMATS } from '../../../utils/exportFormats.js';
import '../institutions/exportControls.css';
import { CreateInstitutionMatrixForm } from './CreateInstitutionMatrixForm.jsx';
import { RulesTable } from './MatrixRules.jsx';
import { MATRIX_SCOPES, MATRIX_STATES, formatDate } from './matrixFormat.js';
import { MatrixReference } from './MatrixReference.jsx';
import './Matrices.css';

const pluralRules = (count) => `${count} regla${count === 1 ? '' : 's'}`;

/**
 * Estado visible de una versión. «Vigente» solo si el backend la aplica hoy. Una ACTIVA con la vigencia vencida no se presenta como
 * vigente: figura como «Activa, vencida» porque no se usa en las mediciones.
 */
function VersionState({ item }) {
  if (item.vigente) return <Badge tone="success">Vigente</Badge>;
  if (item.estado === 'ACTIVA') return <Badge tone="warn">Activa, vencida</Badge>;
  return <Badge tone="neutral">{MATRIX_STATES[item.estado] ?? item.estado}</Badge>;
}

/** Desplegable de reglas: contraído al inicio; al abrirlo muestra todas (cargando, sin reglas y error se distinguen). */
function RulesDisclosure({ idMatriz, detail, label = 'Ver reglas de esta matriz', readOnlyNote, handleOperationError }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState(detail ? { status: 'ok', matrix: detail } : { status: 'idle' });
  const panelId = `reglas-${idMatriz}`;

  useEffect(() => {
    if (detail) setState({ status: 'ok', matrix: detail });
  }, [detail]);

  const fetchRules = useCallback(async () => {
    setState({ status: 'loading' });
    try {
      setState({ status: 'ok', matrix: await matricesApi.getMatrix(idMatriz) });
    } catch (error) {
      setState({ status: 'error', message: handleOperationError(error) });
    }
  }, [idMatriz, handleOperationError]);

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && state.status === 'idle') fetchRules();
  }

  return (
    <div className="rules-disclosure">
      <button type="button" className="btn btn-outline rules-toggle" aria-expanded={open} aria-controls={panelId} onClick={toggle}>
        {open ? <ChevronDown size={18} aria-hidden="true" /> : <ChevronRight size={18} aria-hidden="true" />} {label}
      </button>
      {open && (
        <div id={panelId} className="rules-panel" role="region" aria-label="Reglas de la matriz">
          {readOnlyNote && <p className="field-hint">{readOnlyNote}</p>}
          {state.status === 'loading' || state.status === 'idle' ? (
            <p className="field-hint" role="status">Cargando reglas…</p>
          ) : state.status === 'error' ? (
            <>
              <Alert>No pudimos recuperar las reglas de esta matriz. {state.message}</Alert>
              <button type="button" className="btn btn-outline" onClick={fetchRules}><RotateCcw size={16} aria-hidden="true" /> Reintentar</button>
            </>
          ) : state.matrix.reglas.length === 0 ? (
            <p className="field-hint">Esta matriz todavía no tiene reglas configuradas.</p>
          ) : (
            <>
              <p className="field-hint">
                {pluralRules(state.matrix.reglas.length)}. Cada regla indica a quién se aplica y el intervalo de glucosa de referencia. Son valores de
                referencia de la configuración: no calculan ninguna glucosa ni constituyen un diagnóstico.
              </p>
              <RulesTable rules={state.matrix.reglas} caption={`Reglas de ${state.matrix.nombre}, versión ${state.matrix.version}`} />
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Exportar la matriz con sus reglas: el botón «Exportar» abre el menú de formatos y el formato elegido descarga el archivo. La API audita cada exportación. */
function MatrixDownload({ item, handleOperationError }) {
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  async function download(format) {
    setExporting(true);
    setError('');
    try {
      const { blob, filename } = await matricesApi.exportMatrix(item.idMatriz, format);
      saveBlob(blob, filename);
    } catch (exportFailure) {
      setError(handleOperationError(exportFailure));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="matrix-download">
      <ActionMenu label={`Exportar ${item.nombre} versión ${item.version}`} align="right" buttonClassName="btn btn-primary"
        trigger={<><Download size={16} aria-hidden="true" /> Exportar</>}
        items={EXPORT_FORMATS.map((option) => ({ key: option.value, label: option.label, disabled: exporting, onSelect: () => download(option.value) }))} />
      {exporting && <span className="field-hint" role="status">Preparando el archivo…</span>}
      {error && <Alert>{error}</Alert>}
    </div>
  );
}

/** Matriz vigente: la que se aplica hoy a las mediciones. Sus acciones (ver, utilizar la global) están aquí y no en un contenedor aparte. */
function CurrentMatrix({ summary, detail, institution, own, canUseGlobal, confirming, busy, onAskGlobal, onCancelGlobal, onConfirmGlobal, handleOperationError }) {
  const global = summary.ambito === 'GLOBAL';
  return (
    <section className="panel matrix-current" aria-labelledby="matriz-vigente">
      <div className="matrix-current-head">
        <span className="panel-icon" aria-hidden="true">{global ? <Globe2 size={22} /> : <Layers size={22} />}</span>
        <div className="matrix-current-title">
          <p className="matrix-eyebrow">Matriz vigente</p>
          <h3 id="matriz-vigente">{summary.nombre} · versión {summary.version}</h3>
          <p className="matrix-tags">
            <Badge tone="success">Vigente</Badge>
            <Badge tone="brand">{MATRIX_SCOPES[summary.ambito]}</Badge>
            {global && <span className="chip">Solo lectura</span>}
          </p>
        </div>
        {!confirming && (
          <div className="matrix-current-actions">
            <MatrixDownload item={summary} handleOperationError={handleOperationError} />
            {canUseGlobal && <button type="button" className="btn btn-ghost" onClick={onAskGlobal}><Globe2 size={16} aria-hidden="true" /> Utilizar matriz global</button>}
          </div>
        )}
      </div>

      {confirming === 'global' && (
        <div className="matrix-confirm">
          <p className="field-hint">
            ¿Utilizar la matriz global de GlucoLume? Las próximas mediciones la usarán. Tus matrices institucionales se conservan y podés volver a activarlas.
          </p>
          <div className="form-actions">
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={onCancelGlobal}>Volver</button>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => onConfirmGlobal(own)}>
              {busy && <span className="spinner" aria-hidden="true" />} Confirmar
            </button>
          </div>
        </div>
      )}

      <dl className="data-list matrix-facts">
        <div><dt>Origen</dt><dd>{MATRIX_SCOPES[summary.ambito]}</dd></div>
        <div className="is-wide"><dt>Referencia base</dt><dd><MatrixReference name={summary.referenciaBase} url={summary.urlReferencia} /></dd></div>
        <div><dt>Vigente desde</dt><dd>{detail ? formatDate(detail.fechaVigenciaDesde) : 'No disponible'}</dd></div>
        <div><dt>Vigente hasta</dt><dd>{detail ? (detail.fechaVigenciaHasta ? formatDate(detail.fechaVigenciaHasta) : 'Sin fecha de fin') : 'No disponible'}</dd></div>
        <div><dt>Reglas</dt><dd>{detail ? detail.cantidadReglas : 'No disponible'}</dd></div>
        {detail?.descripcion && <div className="is-wide"><dt>Descripción</dt><dd>{detail.descripcion}</dd></div>}
      </dl>
      <RulesDisclosure idMatriz={summary.idMatriz} detail={detail} handleOperationError={handleOperationError}
        readOnlyNote={global ? 'La matriz global es de solo lectura: ninguna institución puede modificar sus reglas.' : undefined} />
      {global ? (
        <p className="field-hint">Esta matriz la define la plataforma GlucoLume y es la que se aplica a las mediciones de la institución. Si querés modificarla, creá tu propia matriz institucional.</p>
      ) : (
        <p className="field-hint">{institution.nombre} utiliza una matriz propia. Si no tuviera una vigente, se usaría la global de GlucoLume.</p>
      )}
    </section>
  );
}

function VersionRow({ item, busy, confirming, onConfirm, onCancelConfirm, onActivate, handleOperationError }) {
  const canActivate = item.estado === 'BORRADOR' || item.estado === 'INACTIVA';
  return (
    <li className={`matrix-row${item.vigente ? ' is-current' : ''}`}>
      <div className="matrix-row-main">
        <h4><Link to={item.idMatriz} className="patient-link">{item.nombre} · versión {item.version}</Link></h4>
        <p className="field-hint">{item.descripcion || 'Sin descripción.'}</p>
        <p className="matrix-row-meta">
          Referencia: <MatrixReference name={item.referenciaBase} url={item.urlReferencia} /> · {pluralRules(item.cantidadReglas)}
          {' · Vigente desde '}{formatDate(item.fechaVigenciaDesde)}
          {item.fechaVigenciaHasta ? ` hasta ${formatDate(item.fechaVigenciaHasta)}` : ''}
          {' · '}<span>{item.medicionesRegistradas > 0 ? `Usada en ${item.medicionesRegistradas}` : 'Sin usar'}</span>
        </p>
      </div>
      <VersionState item={item} />
      <div className="matrix-row-actions">
        {confirming ? (
          <>
            <span className="field-hint">¿Activar esta versión? Las próximas mediciones la usarán; la activa actual se conserva como versión histórica.</span>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={onCancelConfirm}>Volver</button>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={onActivate}>
              {busy && <span className="spinner" aria-hidden="true" />} Confirmar activación
            </button>
          </>
        ) : (
          <>
            <Link to={item.idMatriz} className="btn btn-outline" aria-label={`Ver matriz ${item.nombre} versión ${item.version}`}>Ver matriz</Link>
            {item.estado === 'BORRADOR' && (
              <Link to={item.idMatriz} className="btn btn-outline" aria-label={`Editar borrador ${item.nombre} versión ${item.version}`}>
                <Pencil size={16} aria-hidden="true" /> Editar borrador
              </Link>
            )}
            {canActivate && (
              <button type="button" className="btn btn-outline" onClick={onConfirm} aria-label={`Activar ${item.nombre} versión ${item.version}`}>
                <Play size={16} aria-hidden="true" /> Activar
              </button>
            )}
          </>
        )}
      </div>
      <div className="matrix-row-extras">
        <RulesDisclosure idMatriz={item.idMatriz} handleOperationError={handleOperationError} />
        <MatrixDownload item={item} handleOperationError={handleOperationError} />
      </div>
    </li>
  );
}

const STATE_FILTERS = [
  { value: '', label: 'Todos los estados' },
  { value: 'vigente', label: 'Vigente' },
  { value: 'ACTIVA', label: 'Activa (incluye vencidas)' },
  { value: 'BORRADOR', label: 'Borrador' },
  { value: 'INACTIVA', label: 'Inactiva' },
  { value: 'ARCHIVADA', label: 'Archivada' },
];

export function InstitutionMatricesPage() {
  const { institution, handleOperationError } = useOutletContext();
  const navigate = useNavigate();
  const [overview, setOverview] = useState(null);
  const [effective, setEffective] = useState(null); // detalle de la matriz vigente (con reglas y fechas)
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [creating, setCreating] = useState(false);
  const [confirming, setConfirming] = useState(null); // 'global' | idMatriz
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState('');

  const load = useCallback(async () => {
    try {
      const result = await matricesApi.getInstitutionMatrices(institution.idInstitucion);
      setOverview(result);
      setError('');
      setEffective(null);
      if (result.efectiva) {
        try {
          setEffective(await matricesApi.getMatrix(result.efectiva.idMatriz));
        } catch {
          setEffective(null); // la tarjeta se muestra con lo que se sabe y las reglas se reintentan al desplegar
        }
      }
    } catch (loadError) {
      setError(handleOperationError(loadError));
      setOverview({ institucionActiva: null, globalActiva: null, efectiva: null, versiones: [] });
    }
  }, [institution.idInstitucion, handleOperationError]);

  useEffect(() => {
    load();
  }, [load]);

  async function run(call, message) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await call();
      setConfirming(null);
      setNotice(message);
      await load();
    } catch (actionError) {
      const text = handleOperationError(actionError);
      setConfirming(null);
      await load();
      setError(text);
    } finally {
      setBusy(false);
    }
  }

  const own = overview?.institucionActiva;
  const canUseGlobal = Boolean(own && effective?.idMatriz === own.idMatriz && effective.permisos.puedeDesactivar);
  const versions = overview?.versiones ?? [];
  const globalRegistrada = overview?.globales?.find((item) => item.estado === 'ACTIVA');
  // La vigente aparece arriba como «Matriz vigente»; el listado de abajo es el historial completo, con sus filtros.
  const visibleVersions = useMemo(() => {
    const text = search.trim().toLowerCase();
    return versions.filter((item) => {
      if (stateFilter === 'vigente' && !item.vigente) return false;
      if (stateFilter && stateFilter !== 'vigente' && item.estado !== stateFilter) return false;
      if (!text) return true;
      return [item.nombre, item.version, item.descripcion, item.referenciaBase].some((value) => value?.toLowerCase().includes(text));
    });
  }, [versions, search, stateFilter]);

  return (
    <>
      <PageHeader as="h2" title="Matrices de estimación"
        description="Configuración de referencia para las mediciones de glucosa experimental de esta institución."
        actions={!creating && (
          <button type="button" className="btn btn-primary" onClick={() => { setNotice(''); setCreating(true); }}>
            <Plus size={18} aria-hidden="true" /> Crear matriz institucional
          </button>
        )} />

      <div className="matrix-scope" role="note">
        <p>
          <b>Prototipo experimental.</b> GlucoLume es un prototipo tecnológico experimental, no un dispositivo médico validado ni una herramienta de diagnóstico.
          Las estimaciones que produce no son resultados clínicamente validados.
        </p>
        <details>
          <summary>Aclaraciones metodológicas</summary>
          <p>
            Una matriz es una configuración de referencia para interpretar las estimaciones. Guardar una matriz no la activa: solo la activa
            una acción explícita. Activar otra versión no borra las anteriores y las mediciones ya registradas conservan la matriz con la que se hicieron.
          </p>
        </details>
      </div>

      {notice && <Alert kind="success">{notice}</Alert>}
      {error && <Alert>{error}</Alert>}

      {creating && (
        <section className="panel" aria-label="Crear matriz institucional">
          <CreateInstitutionMatrixForm idInstitucion={institution.idInstitucion} handleOperationError={handleOperationError}
            onCancel={() => setCreating(false)}
            onCreated={(created) => navigate(created.idMatriz, {
              state: { notice: `Guardamos «${created.nombre}» (versión ${created.version}) con ${pluralRules(created.cantidadReglas)}. Todavía no se usa: activala cuando quieras desde sus versiones.` },
            })} />
        </section>
      )}

      {overview === null ? (
        <p className="field-hint" role="status">Cargando matrices…</p>
      ) : overview.efectiva ? (
        <CurrentMatrix summary={overview.efectiva} detail={effective} institution={institution} own={own} canUseGlobal={canUseGlobal}
          confirming={confirming === 'global' ? 'global' : null} busy={busy}
          onAskGlobal={() => { setNotice(''); setConfirming('global'); }} onCancelGlobal={() => setConfirming(null)}
          onConfirmGlobal={(current) => run(() => matricesApi.deactivateMatrix(current.idMatriz),
            'La institución vuelve a utilizar la matriz global de GlucoLume. Las matrices institucionales se conservan.')}
          handleOperationError={handleOperationError} />
      ) : error ? null : (
        <section className="panel matrix-none" aria-labelledby="matriz-vigente">
          <h3 id="matriz-vigente">Matriz vigente</h3>
          <p className="matrix-warning" role="status">
            <AlertTriangle size={18} aria-hidden="true" />
            <span>
              No hay una matriz activa y vigente para esta institución: no se pueden iniciar mediciones de glucosa experimental hasta que haya una.
              {own ? ` La matriz «${own.nombre} · versión ${own.version}» figura como activa, pero su vigencia ya no aplica.` : ''}
              {' '}Podés activar una versión del historial de abajo o crear una matriz institucional.
            </span>
          </p>
          <div className="matrix-default">
            <h4>Matriz global por defecto de GlucoLume</h4>
            {globalRegistrada ? (
              <>
                <p>
                  <b>{globalRegistrada.nombre} · versión {globalRegistrada.version}</b> <Badge tone="warn">Activa, vencida</Badge>
                </p>
                <p className="field-hint">
                  Referencia: <MatrixReference name={globalRegistrada.referenciaBase} url={globalRegistrada.urlReferencia} />
                </p>
                <p className="field-hint">
                  Vigente desde {formatDate(globalRegistrada.fechaVigenciaDesde)}
                  {globalRegistrada.fechaVigenciaHasta ? ` hasta ${formatDate(globalRegistrada.fechaVigenciaHasta)}` : ''}.
                  Su vigencia ya no aplica, así que no se usa en las mediciones.
                </p>
                <RulesDisclosure idMatriz={globalRegistrada.idMatriz} label="Ver reglas de esta matriz" handleOperationError={handleOperationError}
                  readOnlyNote="La matriz global es de solo lectura." />
              </>
            ) : (
              <p className="field-hint">No hay ninguna matriz global activa en GlucoLume.</p>
            )}
          </div>
        </section>
      )}

      {overview !== null && (
        <section className="panel" aria-labelledby="inst-versiones">
          <div className="panel-head">
            <h3 id="inst-versiones">Historial de matrices institucionales <span className="matrix-count" aria-label={`${versions.length} versiones`}>{versions.length}</span></h3>
          </div>
          {versions.length === 0 ? (
            <p className="field-hint">
              Todavía no se crearon matrices institucionales.
              {overview.efectiva?.ambito === 'GLOBAL' ? ' Actualmente se utiliza la matriz global de GlucoLume.' : ''}
            </p>
          ) : (
            <>
              <form className="form-grid matrix-filters" aria-label="Filtros de matrices institucionales" onSubmit={(event) => event.preventDefault()}>
                <TextField label="Buscar" icon={Search} value={search} maxLength={100} onChange={(event) => setSearch(event.target.value)} placeholder="Nombre, versión o referencia" />
                <SelectField label="Estado" value={stateFilter} onChange={(event) => setStateFilter(event.target.value)}
                  options={STATE_FILTERS.map((option) => ({ value: option.value, label: option.label }))} />
              </form>
              <p className="field-hint" role="status">
                {visibleVersions.length === versions.length ? `${versions.length} versiones.` : `${visibleVersions.length} de ${versions.length} versiones.`}
              </p>
              {visibleVersions.length === 0 ? (
                <p className="field-hint">Ninguna versión coincide con la búsqueda o el filtro.</p>
              ) : (
                <ul className="matrix-rows" aria-label="Matrices institucionales">
                  {visibleVersions.map((item) => (
                    <VersionRow key={item.idMatriz} item={item} busy={busy} confirming={confirming === item.idMatriz}
                      onConfirm={() => setConfirming(item.idMatriz)} onCancelConfirm={() => setConfirming(null)}
                      onActivate={() => run(() => matricesApi.activateMatrix(item.idMatriz),
                        `Activaste «${item.nombre}» (versión ${item.version}). La versión anterior se conservó como historial.`)}
                      handleOperationError={handleOperationError} />
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      )}

      {overview !== null && own && overview.globalActiva && (
        <section className="matrix-backup" aria-labelledby="matriz-global-respaldo">
          <h3 id="matriz-global-respaldo">Matriz global de GlucoLume (respaldo)</h3>
          <p>
            <b>{overview.globalActiva.nombre} · versión {overview.globalActiva.version}</b> <span className="chip">Solo lectura</span>
            {' · '}Referencia: <MatrixReference name={overview.globalActiva.referenciaBase} url={overview.globalActiva.urlReferencia} />
          </p>
          <RulesDisclosure idMatriz={overview.globalActiva.idMatriz} label="Ver reglas de la matriz global" handleOperationError={handleOperationError}
            readOnlyNote="La matriz global es de solo lectura. Se usa solo si la institución no tiene una matriz propia vigente." />
        </section>
      )}
    </>
  );
}
