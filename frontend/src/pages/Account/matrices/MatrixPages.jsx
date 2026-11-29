// Pantallas del módulo de matrices:
//   - /app/matrices                       administración de matrices globales (cuentas de plataforma);
//   - /app/instituciones/:id/matrices     matrices de una institución (propietario y moderador);
//   - …/:idMatriz                         detalle de una versión con su editor de reglas.
// Todo sale de FastAPI: el ámbito, la versión activa y las acciones permitidas los decide el backend.

import { ArrowLeft, ExternalLink, Layers, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useOutletContext, useParams } from 'react-router-dom';

import * as matricesApi from '../../../api/matricesApi.js';
import { useAuth } from '../../../auth/AuthContext.jsx';
import { friendlyError } from '../../../auth/errorMessages.js';
import { Badge, toneFromClass } from '../../../components/Badge.jsx';
import { EmptyState } from '../../../components/EmptyState.jsx';
import { Alert, SubmitButton, TextField } from '../../../components/FormControls.jsx';
import { PageHeader } from '../../../components/PageHeader.jsx';
import { MatrixDetail } from './MatrixDetail.jsx';
import { MatrixReference } from './MatrixReference.jsx';
import { MATRIX_STATES, formatDate, stateBadge } from './matrixFormat.js';

const PLATFORM_ACCOUNTS = ['MODERADOR_PLATAFORMA', 'ADMINISTRADOR_PLATAFORMA'];

// Solo se borra una versión que nunca se usó y no está activa (el backend lo vuelve a validar).
const canDelete = (item) => item.estado !== 'ACTIVA' && item.medicionesRegistradas === 0;

/** Estado visible de una versión global: «Vigente» solo si el backend la aplica hoy; una ACTIVA vencida no se presenta como vigente. */
function versionBadge(item) {
  if (item.vigente) return { label: 'Vigente', tone: 'success' };
  if (item.estado === 'ACTIVA') return { label: 'Activa, vencida', tone: 'warn' };
  return { label: MATRIX_STATES[item.estado], tone: toneFromClass(stateBadge(item.estado)) };
}

function VersionList({ items, emptyText, onDelete }) {
  const [confirmingId, setConfirmingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  if (items.length === 0) return <EmptyState variant="framed" headingLevel={0} title={emptyText} />;

  async function confirmDelete(item) {
    setDeletingId(item.idMatriz);
    try {
      await onDelete(item);
    } finally {
      setDeletingId(null);
      setConfirmingId(null);
    }
  }

  return (
    <ul className="member-list-items" aria-label="Versiones de matrices">
      {items.map((item) => (
        <li key={item.idMatriz} className="member-row">
          <span>
            <Link to={item.idMatriz} className="patient-link"><b>{item.nombre} · versión {item.version}</b></Link>
            <small> · {item.cantidadReglas} regla{item.cantidadReglas === 1 ? '' : 's'}
              {' '}· referencia: <MatrixReference name={item.referenciaBase} url={item.urlReferencia} />
              {' '}· vigente desde {formatDate(item.fechaVigenciaDesde)}{item.fechaVigenciaHasta ? ` hasta ${formatDate(item.fechaVigenciaHasta)}` : ''}
              {item.medicionesRegistradas > 0 ? ` · usada en ${item.medicionesRegistradas} ${item.medicionesRegistradas === 1 ? 'medición' : 'mediciones'}` : ''}</small>
          </span>
          <Link to={item.idMatriz} className="btn btn-ghost"
            title="Abre las reglas de esta versión">
            <ExternalLink size={16} aria-hidden="true" /> Ver reglas
          </Link>
          <Badge tone={versionBadge(item).tone}>{versionBadge(item).label}</Badge>
          {onDelete && canDelete(item) && (confirmingId === item.idMatriz ? (
            <span className="member-actions">
              <span className="field-hint">¿Borrar esta versión y sus reglas? No se puede deshacer.</span>
              <button type="button" className="btn btn-ghost" disabled={deletingId !== null} onClick={() => setConfirmingId(null)}>Volver</button>
              <button type="button" className="btn btn-primary" disabled={deletingId !== null} onClick={() => confirmDelete(item)}>
                {deletingId === item.idMatriz && <span className="spinner" aria-hidden="true" />} Confirmar
              </button>
            </span>
          ) : (
            <button type="button" className="btn btn-ghost" disabled={deletingId !== null} onClick={() => setConfirmingId(item.idMatriz)}
              aria-label={`Borrar versión ${item.version} de ${item.nombre}`} title="Borrar esta versión">
              <Trash2 size={16} aria-hidden="true" />
            </button>
          ))}
        </li>
      ))}
    </ul>
  );
}

const URL_REFERENCIA = /^https?:\/\/\S+$/i; // igual que el backend: http(s) y sin espacios

function CreateMatrixForm({ ambito, idInstitucion, onCreated, onCancel, handleOperationError }) {
  const [form, setForm] = useState({ nombre: '', descripcion: '', referenciaBase: '', urlReferencia: '', desde: '', hasta: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function update(field) {
    return (event) => {
      setForm((current) => ({ ...current, [field]: event.target.value }));
      if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }));
    };
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving) return;
    const found = {};
    if (form.nombre.trim().length < 2) found.nombre = 'Ingresá el nombre de la matriz.';
    if (form.referenciaBase.trim().length < 2) found.referenciaBase = 'Indicá de dónde se tomaron los criterios: es obligatorio.';
    if (form.urlReferencia.trim() && !URL_REFERENCIA.test(form.urlReferencia.trim())) {
      found.urlReferencia = 'El enlace tiene que empezar con http:// o https:// y no llevar espacios.';
    }
    if (form.hasta && form.desde && form.hasta < form.desde) found.hasta = 'La vigencia no puede terminar antes de empezar.';
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    setError('');
    try {
      onCreated(await matricesApi.createMatrix({
        ambito, idInstitucion, nombre: form.nombre.trim(), descripcion: form.descripcion.trim(),
        referenciaBase: form.referenciaBase.trim(), urlReferencia: form.urlReferencia.trim(),
        fechaVigenciaDesde: form.desde, fechaVigenciaHasta: form.hasta,
      }));
    } catch (createError) {
      setError(handleOperationError(createError));
      setSaving(false);
    }
  }

  return (
    <form className="member-add" onSubmit={handleSubmit} noValidate aria-label="Crear matriz">
      <h3><Plus size={18} aria-hidden="true" /> {ambito === 'GLOBAL' ? 'Crear matriz global' : 'Crear matriz institucional'}</h3>
      <p className="field-hint">Se crea como borrador. Después cargás sus reglas, la validás y la activás.</p>
      {error && <Alert>{error}</Alert>}
      <div className="form-grid">
        <TextField label="Nombre" maxLength={100} value={form.nombre} onChange={update('nombre')} error={errors.nombre} />
        <TextField label="Descripción (opcional)" maxLength={500} value={form.descripcion} onChange={update('descripcion')} />
        <TextField label="Referencia base (obligatoria)" maxLength={200} value={form.referenciaBase} onChange={update('referenciaBase')} error={errors.referenciaBase} />
        <TextField label="Enlace de la referencia (opcional)" maxLength={500} value={form.urlReferencia} onChange={update('urlReferencia')} error={errors.urlReferencia} />
        <TextField label="Vigente desde (opcional, por defecto hoy)" type="date" value={form.desde} onChange={update('desde')} />
        <TextField label="Vigente hasta (opcional)" type="date" value={form.hasta} onChange={update('hasta')} error={errors.hasta} />
      </div>
      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={saving}>Cancelar</button>
        <SubmitButton loading={saving} loadingLabel="Creando…" className="btn btn-primary">Crear matriz</SubmitButton>
      </div>
    </form>
  );
}

// --- Matrices globales ----------------------------------------------------------------------------------

export function GlobalMatricesPage() {
  const { account } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState('');
  const platform = PLATFORM_ACCOUNTS.includes(account.usuario.tipoCuenta);

  const load = useCallback(async () => {
    try {
      setItems(await matricesApi.listGlobalMatrices());
    } catch (loadError) {
      setError(friendlyError(loadError));
      setItems([]);
    }
  }, []);

  async function removeVersion(item) {
    setError('');
    setNotice('');
    try {
      await matricesApi.deleteMatrix(item.idMatriz);
      setItems((current) => current.filter((existing) => existing.idMatriz !== item.idMatriz));
      setNotice(`Borramos la versión ${item.version} de ${item.nombre}.`);
    } catch (deleteError) {
      setError(friendlyError(deleteError));
      await load();
    }
  }

  useEffect(() => {
    if (platform) load();
  }, [platform, load]);

  if (!platform) return <Navigate to="/app/inicio" replace />;
  // Vigente = la que el backend aplica hoy. Una ACTIVA con la vigencia vencida no se muestra como vigente.
  const active = items?.find((item) => item.vigente);
  const expired = items?.find((item) => item.estado === 'ACTIVA' && !item.vigente);

  return (
    <div className="page">
      <PageHeader title="Administración de matrices globales" description="Referencia de GlucoLume para usuarios individuales y para instituciones sin matriz propia activa." />
      {error && <Alert>{error}</Alert>}
      {notice && <Alert kind="success">{notice}</Alert>}
      <section className="panel" aria-labelledby="globales-activa">
        <div className="panel-head">
          <div className="panel-title">
            <span className="panel-icon"><Layers size={22} aria-hidden="true" /></span>
            <div>
              <h2 id="globales-activa">Matriz global vigente</h2>
              <p>Solo una versión global puede estar activa a la vez.</p>
            </div>
          </div>
          {!creating && <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>Crear matriz global</button>}
        </div>
        {items === null ? (
          <p className="field-hint" role="status">Cargando matrices…</p>
        ) : active ? (
          <>
            <p><b>{active.nombre} · versión {active.version}</b> · {active.cantidadReglas} regla{active.cantidadReglas === 1 ? '' : 's'}
              {' '}· referencia: <MatrixReference name={active.referenciaBase} url={active.urlReferencia} /></p>
            <Link to={active.idMatriz} className="btn btn-ghost"
              title="Abre las reglas de la matriz activa">
              <ExternalLink size={16} aria-hidden="true" /> Ver reglas
            </Link>
          </>
        ) : expired ? (
          <>
            <Alert kind="info">
              «{expired.nombre} · versión {expired.version}» figura como activa, pero su vigencia venció el {formatDate(expired.fechaVigenciaHasta)} y no se aplica.
              No hay una matriz global vigente: las mediciones de glucosa no se pueden iniciar hasta activar una.
            </Alert>
            <p>
              <b>{expired.nombre} · versión {expired.version}</b> <Badge tone="warn">Activa, vencida</Badge>
              {' · '}{expired.cantidadReglas} regla{expired.cantidadReglas === 1 ? '' : 's'}
              {' · '}referencia: <MatrixReference name={expired.referenciaBase} url={expired.urlReferencia} />
              {' · '}vigente desde {formatDate(expired.fechaVigenciaDesde)} hasta {formatDate(expired.fechaVigenciaHasta)}
            </p>
            <Link to={expired.idMatriz} className="btn btn-ghost" title="Abre las reglas de esta versión">
              <ExternalLink size={16} aria-hidden="true" /> Ver reglas
            </Link>
            <p className="field-hint">
              Mientras siga activa y vencida, la administración recibe un aviso por día, salvo que lo haya silenciado desde el detalle de la matriz.
            </p>
          </>
        ) : (
          <Alert kind="info">No hay una matriz global vigente: las mediciones de glucosa no se pueden iniciar hasta activar una.</Alert>
        )}
        {creating && (
          <CreateMatrixForm ambito="GLOBAL" handleOperationError={friendlyError} onCancel={() => setCreating(false)}
            onCreated={(created) => navigate(created.idMatriz)} />
        )}
      </section>
      <section className="panel" aria-labelledby="globales-versiones">
        <h2 id="globales-versiones">Versiones</h2>
        {items !== null && <VersionList items={items} onDelete={removeVersion} emptyText="Todavía no hay matrices globales. Creá la primera." />}
      </section>
    </div>
  );
}

export function GlobalMatrixDetailPage() {
  const { account } = useAuth();
  const { idMatriz } = useParams();
  const navigate = useNavigate();
  if (!PLATFORM_ACCOUNTS.includes(account.usuario.tipoCuenta)) return <Navigate to="/app/inicio" replace />;
  return (
    <div className="page">
      <Link to=".." relative="path" className="back-link"><ArrowLeft size={16} aria-hidden="true" /> Matrices globales</Link>
      <MatrixDetail idMatriz={idMatriz} handleOperationError={friendlyError} titleAs="h1"
        onOpenMatrix={(id) => navigate(`../${id}`, { relative: 'path' })}
        onDeleted={() => navigate('..', { relative: 'path' })} />
    </div>
  );
}

// --- Matrices de una institución -----------------------------------------------------------------------

export { InstitutionMatricesPage } from './InstitutionMatrices.jsx';

export function InstitutionMatrixDetailPage() {
  const { handleOperationError } = useOutletContext();
  const { idMatriz } = useParams();
  const navigate = useNavigate();
  return (
    <>
      <Link to=".." relative="path" className="back-link"><ArrowLeft size={16} aria-hidden="true" /> Matrices de estimación</Link>
      <MatrixDetail idMatriz={idMatriz} handleOperationError={handleOperationError}
        onOpenMatrix={(id) => navigate(`../${id}`, { relative: 'path' })} />
    </>
  );
}
