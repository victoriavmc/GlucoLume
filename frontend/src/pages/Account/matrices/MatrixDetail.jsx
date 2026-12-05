// Detalle de una matriz: datos, reglas y acciones. Las acciones disponibles las informa el backend en `permisos`
// (según el ámbito, el rol y el estado de la versión); cada operación se vuelve a validar en FastAPI. Solo un BORRADOR
// se edita; una versión activada es inmutable y para cambiarla se crea una versión nueva (las mediciones ya hechas
// conservan la versión con la que se calcularon).
//
// Aviso: los límites de glucosa de referencia no son un algoritmo de estimación. Elegir una regla no calcula glucosa.

import { Archive, Bell, BellOff, CheckCircle2, CopyPlus, Download, History, Pencil, Play, PowerOff, ShieldCheck, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import * as matricesApi from '../../../api/matricesApi.js';
import { ActionMenu } from '../../../components/ActionMenu.jsx';
import { Badge, toneFromClass } from '../../../components/Badge.jsx';
import { Alert, SubmitButton, TextField } from '../../../components/FormControls.jsx';
import { saveBlob } from '../../../utils/downloadFile.js';
import { EXPORT_FORMATS } from '../../../utils/exportFormats.js';
import '../institutions/exportControls.css';
import './Matrices.css';
import { RuleEditor } from './RuleEditor.jsx';
import { RulesTable } from './MatrixRules.jsx';
import {
  AUDIT_ACTIONS, MATRIX_SCOPES, MATRIX_STATES, formatDate, formatDateTime, stateBadge,
} from './matrixFormat.js';

const URL_REFERENCIA = /^https?:\/\/\S+$/i; // igual que el backend: http(s) y sin espacios

function DraftForm({ matrix, onSaved, handleOperationError }) {
  const [form, setForm] = useState({
    nombre: matrix.nombre, descripcion: matrix.descripcion ?? '', referenciaBase: matrix.referenciaBase ?? '',
    urlReferencia: matrix.urlReferencia ?? '', desde: matrix.fechaVigenciaDesde, hasta: matrix.fechaVigenciaHasta ?? '',
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function update(field) {
    return (event) => setForm((current) => ({ ...current, [field]: event.target.value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving) return;
    if (form.nombre.trim().length < 2) {
      setError('Ingresá el nombre de la matriz.');
      return;
    }
    if (form.referenciaBase.trim().length < 2) {
      setError('Indicá de dónde se tomaron los criterios: es obligatorio.');
      return;
    }
    if (form.urlReferencia.trim() && !URL_REFERENCIA.test(form.urlReferencia.trim())) {
      setError('El enlace tiene que empezar con http:// o https:// y no llevar espacios.');
      return;
    }
    if (form.hasta && form.desde && form.hasta < form.desde) {
      setError('La vigencia no puede terminar antes de empezar.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      onSaved(await matricesApi.updateDraft(matrix.idMatriz, {
        nombre: form.nombre.trim(), descripcion: form.descripcion.trim() || null, referenciaBase: form.referenciaBase.trim(),
        urlReferencia: form.urlReferencia.trim() || null, fechaVigenciaDesde: form.desde || null,
        fechaVigenciaHasta: form.hasta || null,
      }));
    } catch (saveError) {
      setError(handleOperationError(saveError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="member-add" onSubmit={handleSubmit} noValidate aria-label="Datos del borrador">
      <h3>Datos del borrador</h3>
      {error && <Alert>{error}</Alert>}
      <div className="form-grid">
        <TextField label="Nombre" maxLength={100} value={form.nombre} onChange={update('nombre')} />
        <TextField label="Descripción (opcional)" maxLength={500} value={form.descripcion} onChange={update('descripcion')} />
        <TextField label="Referencia base (obligatoria)" maxLength={200} value={form.referenciaBase} onChange={update('referenciaBase')} />
        <TextField label="Enlace de la referencia (opcional)" maxLength={500} value={form.urlReferencia} onChange={update('urlReferencia')} />
        <TextField label="Vigente desde" type="date" value={form.desde} onChange={update('desde')} />
        <TextField label="Vigente hasta (opcional)" type="date" value={form.hasta} onChange={update('hasta')} />
      </div>
      <div className="form-actions">
        <SubmitButton loading={saving} loadingLabel="Guardando…" className="btn btn-outline">Guardar datos</SubmitButton>
      </div>
    </form>
  );
}

/** `titleAs`: «h1» cuando la pantalla no tiene otro título principal (matrices globales); «h2» dentro de una institución. */
export function MatrixDetail({ idMatriz, onOpenMatrix, onDeleted, handleOperationError, onChanged, titleAs: Title = 'h2' }) {
  const [matrix, setMatrix] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirming, setConfirming] = useState(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [editingRule, setEditingRule] = useState(null); // null: cerrado · 'new' · regla
  const [validation, setValidation] = useState(null);
  const [audit, setAudit] = useState(null);

  const load = useCallback(async () => {
    try {
      setMatrix(await matricesApi.getMatrix(idMatriz));
      setError('');
    } catch (loadError) {
      setError(handleOperationError(loadError));
    }
  }, [idMatriz, handleOperationError]);

  useEffect(() => {
    setMatrix(null);
    setAudit(null);
    setValidation(null);
    setEditingRule(null);
    load();
  }, [load]);

  function adopt(updated, message) {
    setMatrix(updated);
    setValidation(null);
    if (message) setNotice(message);
    onChanged?.(updated);
  }

  async function run(name, call, message) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await call();
      setConfirming(null);
      if (name === 'version') {
        onOpenMatrix?.(result.idMatriz);
        return;
      }
      if (name === 'delete') {
        onDeleted?.();
        return;
      }
      adopt(result, message);
    } catch (actionError) {
      const message = handleOperationError(actionError);
      setConfirming(null);
      await load(); // refresca el estado real; el mensaje del rechazo se muestra después para que no se borre
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  // Exportar: la API decide quién puede ver la matriz (la plataforma, para las globales; propietario y moderador, para las suyas)
  // y audita cada exportación. Acá solo se descarga lo que devuelve.
  async function exportRules(formato) {
    setExporting(true);
    setError('');
    setNotice('');
    try {
      const { blob, filename } = await matricesApi.exportMatrix(idMatriz, formato);
      saveBlob(blob, filename);
      setNotice(`Exportación lista: ${filename}.`);
    } catch (exportFailure) {
      setError(handleOperationError(exportFailure));
    } finally {
      setExporting(false);
    }
  }

  async function validate() {
    setBusy(true);
    setError('');
    try {
      setValidation(await matricesApi.validateMatrix(idMatriz));
    } catch (validateError) {
      setError(handleOperationError(validateError));
    } finally {
      setBusy(false);
    }
  }

  async function toggleAudit() {
    if (audit) {
      setAudit(null);
      return;
    }
    try {
      setAudit(await matricesApi.getMatrixAudit(idMatriz));
    } catch (auditError) {
      setError(handleOperationError(auditError));
    }
  }

  async function saveRule(payload) {
    const updated = editingRule === 'new'
      ? await matricesApi.addRule(idMatriz, payload)
      : await matricesApi.updateRule(idMatriz, editingRule.idReglaMatriz, payload);
    adopt(updated, editingRule === 'new' ? 'Agregamos la regla.' : 'Guardamos la regla.');
    setEditingRule(null);
  }

  if (error && !matrix) return <Alert>{error}</Alert>;
  if (!matrix) return <p className="field-hint" role="status">Cargando matriz…</p>;

  const { permisos } = matrix;
  // Los avisos de vencimiento se activan o desactivan en cualquier momento; no cambian la matriz, así que no piden confirmación.
  function toggleExpiryAlert() {
    const recibir = Boolean(matrix.avisoVencimientoSilenciado);
    return run('expiryAlert', () => matricesApi.setExpiryAlert(idMatriz, recibir),
      recibir ? 'Vas a volver a recibir los avisos de vencimiento de esta matriz.' : 'Dejaste de recibir los avisos de vencimiento de esta matriz.');
  }

  const CONFIRMS = {
    activate: { text: matrix.estado === 'BORRADOR' ? '¿Activar esta versión? La activa actual dejará de usarse para nuevas mediciones.' : '¿Volver a activar esta versión?', run: () => run('activate', () => matricesApi.activateMatrix(idMatriz), 'La versión quedó activa.') },
    deactivate: { text: '¿Desactivar esta versión? Las nuevas mediciones usarán la matriz de respaldo.', run: () => run('deactivate', () => matricesApi.deactivateMatrix(idMatriz), 'La versión quedó inactiva.') },
    archive: { text: '¿Archivar esta versión? Se conserva en el historial pero no se puede volver a usar.', run: () => run('archive', () => matricesApi.archiveMatrix(idMatriz), 'La versión quedó archivada.') },
    version: { text: '¿Crear una versión nueva en borrador con las mismas reglas?', run: () => run('version', () => matricesApi.createVersion(idMatriz)) },
    delete: { text: '¿Borrar esta versión y sus reglas? No se puede deshacer.', run: () => run('delete', () => matricesApi.deleteMatrix(idMatriz)) },
  };

  return (
    <>
      <section className="panel matrix-hero" aria-labelledby="matriz-titulo">
        <div className="panel-head">
          <div className="panel-title">
            <span className="panel-icon"><ShieldCheck size={22} aria-hidden="true" /></span>
            <div>
              <Title id="matriz-titulo">{matrix.nombre} · versión {matrix.version}</Title>
              <p>
                <Badge tone={toneFromClass(stateBadge(matrix.estado))}>{MATRIX_STATES[matrix.estado]}</Badge>{' '}
                {MATRIX_SCOPES[matrix.ambito]}{matrix.nombreInstitucion ? ` · ${matrix.nombreInstitucion}` : ''}
              </p>
            </div>
          </div>
        </div>
        {notice && <Alert kind="success">{notice}</Alert>}
        {error && <Alert>{error}</Alert>}
        <dl className="matrix-tiles">
          <div><dt>Referencia base</dt><dd>{matrix.referenciaBase || 'Sin registrar'}</dd></div>
          <div><dt>Descripción</dt><dd className={matrix.descripcion ? undefined : 'is-empty'}>{matrix.descripcion || 'Sin descripción'}</dd></div>
          <div><dt>Enlace de la referencia</dt><dd className={matrix.urlReferencia ? undefined : 'is-empty'}>
            {matrix.urlReferencia ? <a href={matrix.urlReferencia} target="_blank" rel="noopener noreferrer">{matrix.urlReferencia}</a> : 'Sin enlace'}
          </dd></div>
          <div><dt>Reglas</dt><dd>{matrix.cantidadReglas}</dd></div>
          <div><dt>Inicio de vigencia</dt><dd>{formatDate(matrix.fechaVigenciaDesde)}</dd></div>
          <div><dt>Fin de vigencia</dt><dd className={matrix.fechaVigenciaHasta ? undefined : 'is-empty'}>{matrix.fechaVigenciaHasta ? formatDate(matrix.fechaVigenciaHasta) : 'Sin fecha de fin'}</dd></div>
          <div><dt>Creada</dt><dd>{formatDateTime(matrix.fechaCreacion)}{matrix.creadaPor?.por ? ` · ${matrix.creadaPor.por}` : ''}</dd></div>
          {matrix.ultimaModificacion && (
            <div><dt>Última modificación</dt><dd>{formatDateTime(matrix.ultimaModificacion.fecha)}{matrix.ultimaModificacion.por ? ` · ${matrix.ultimaModificacion.por}` : ''}</dd></div>
          )}
        </dl>
        {matrix.medicionesRegistradas > 0 && (
          <Alert kind="info">
            Esta versión se usó en {matrix.medicionesRegistradas} {matrix.medicionesRegistradas === 1 ? 'medición' : 'mediciones'}: forma parte del historial y no se modifica.
          </Alert>
        )}
        {matrix.estado !== 'BORRADOR' && (
          <p className="field-hint">Una versión activada no se edita. Para cambiarla, creá una versión nueva.</p>
        )}
      </section>

      <section className="panel matrix-admin" aria-labelledby="matriz-admin">
        <div className="panel-head">
          <h2 id="matriz-admin">Administración de la versión</h2>
        </div>
        {confirming ? (
          <div className="matrix-confirm">
            <span className="field-hint">{CONFIRMS[confirming].text}</span>
            <div className="matrix-compact-actions">
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setConfirming(null)}>Volver</button>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={CONFIRMS[confirming].run}>
                {busy && <span className="spinner" aria-hidden="true" />} Confirmar
              </button>
            </div>
          </div>
        ) : (
          <div className="matrix-compact-actions" aria-label="Acciones de la versión">
            {permisos.puedeActivar && (
              <button type="button" className="btn btn-primary" onClick={() => setConfirming('activate')}>
                <Play size={16} aria-hidden="true" /> Activar
              </button>
            )}
            {permisos.puedeCrearVersion && (
              <button type="button" className="btn btn-outline" onClick={() => setConfirming('version')}>
                <CopyPlus size={16} aria-hidden="true" /> Crear nueva versión
              </button>
            )}
            {permisos.puedeDesactivar && (
              <button type="button" className="btn btn-outline" onClick={() => setConfirming('deactivate')}>
                <PowerOff size={16} aria-hidden="true" /> Desactivar
              </button>
            )}
            {permisos.puedeArchivar && (
              <button type="button" className="btn btn-ghost" onClick={() => setConfirming('archive')}>
                <Archive size={16} aria-hidden="true" /> Archivar
              </button>
            )}
            {permisos.puedeVerAuditoria && (
              <button type="button" className="btn btn-ghost" onClick={toggleAudit}>
                <History size={16} aria-hidden="true" /> {audit ? 'Ocultar auditoría' : 'Ver auditoría'}
              </button>
            )}
            {permisos.puedeEliminar && (
              <button type="button" className="btn btn-danger-outline" onClick={() => setConfirming('delete')}>
                <Trash2 size={16} aria-hidden="true" /> Borrar versión
              </button>
            )}
          </div>
        )}

        {permisos.puedeCambiarAvisoVencimiento && (
          <div className="matrix-subblock">
            <div className="matrix-subblock-text">
              <b>Avisos de vencimiento</b>
              <span className="field-hint" role="status">
                {matrix.avisoVencimientoSilenciado
                  ? 'Desactivados: no te llega ningún aviso de esta matriz.'
                  : 'Activados: avisos a 10, 5, 3, 2 y 1 día antes, el día del vencimiento y, si ya venció, cada 24 horas.'}
              </span>
            </div>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={toggleExpiryAlert}>
              {matrix.avisoVencimientoSilenciado ? <Bell size={16} aria-hidden="true" /> : <BellOff size={16} aria-hidden="true" />}
              {matrix.avisoVencimientoSilenciado ? ' Recibir avisos' : ' Dejar de recibir avisos'}
            </button>
          </div>
        )}

        <div className="matrix-subblock">
          <div className="matrix-subblock-text">
            <b>Exportar</b>
            <span className="field-hint">Descarga la matriz y sus reglas en el formato elegido.</span>
          </div>
          <div className="export-toolbar matrix-export">
            <div className="matrix-download">
              <ActionMenu label="Exportar matriz y reglas" align="left" buttonClassName="btn btn-primary"
                trigger={<><Download size={16} aria-hidden="true" /> Exportar</>}
                items={EXPORT_FORMATS.map((option) => ({ key: option.value, label: option.label, disabled: exporting, onSelect: () => exportRules(option.value) }))} />
            </div>
          </div>
        </div>
      </section>

      {permisos.puedeEditar && <DraftForm key={matrix.idMatriz} matrix={matrix} onSaved={(updated) => adopt(updated, 'Guardamos los datos del borrador.')} handleOperationError={handleOperationError} />}

      <section className="panel" aria-labelledby="matriz-reglas">
        <div className="panel-head">
          <h2 id="matriz-reglas">Reglas <span className="matrix-count">{matrix.reglas.length}</span></h2>
          <div className="matrix-compact-actions">
            {(permisos.puedeEditar || permisos.puedeActivar || permisos.puedeDesactivar) && (
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={validate}>
                <CheckCircle2 size={16} aria-hidden="true" /> Validar reglas
              </button>
            )}
            {permisos.puedeEditar && editingRule === null && (
              <button type="button" className="btn btn-primary" onClick={() => setEditingRule('new')}>Agregar regla</button>
            )}
          </div>
        </div>
        {validation?.advertencias?.length > 0 && (
          <Alert kind="info">
            <b>Para tener en cuenta (no impide activar):</b>
            <ul>{validation.advertencias.map((warning, index) => <li key={`${warning.codigo}-${index}`}>{warning.mensaje}</li>)}</ul>
          </Alert>
        )}
        {validation && (
          validation.valida ? (
            <Alert kind="success">La matriz es válida y se puede activar.</Alert>
          ) : (
            <Alert>
              <b>La matriz no es válida:</b>
              <ul>{validation.problemas.map((problem, index) => <li key={`${problem.codigo}-${index}`}>{problem.mensaje}</li>)}</ul>
            </Alert>
          )
        )}
        <p className="field-hint">
          Los límites de glucosa son valores de referencia de la configuración, no un algoritmo: seleccionar una regla no
          calcula ninguna glucosa.
        </p>
        {editingRule !== null && (
          <RuleEditor key={editingRule === 'new' ? 'new' : editingRule.idReglaMatriz} rule={editingRule === 'new' ? null : editingRule}
            onSave={saveRule} onCancel={() => setEditingRule(null)} handleOperationError={handleOperationError} />
        )}
        {matrix.reglas.length === 0 ? (
          <p className="field-hint">Esta matriz todavía no tiene reglas.</p>
        ) : (
          <RulesTable rules={matrix.reglas} caption="Reglas de la matriz"
            renderActions={permisos.puedeEditar ? (rule) => (
              <span className="member-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setEditingRule(rule)}
                  aria-label={`Editar regla ${rule.codigoRegla}`}><Pencil size={16} aria-hidden="true" /></button>
                <button type="button" className="btn btn-ghost" disabled={busy}
                  onClick={() => run('rule', () => matricesApi.deleteRule(idMatriz, rule.idReglaMatriz), `Eliminamos la regla ${rule.codigoRegla}.`)}
                  aria-label={`Eliminar regla ${rule.codigoRegla}`}><Trash2 size={16} aria-hidden="true" /></button>
              </span>
            ) : undefined} />
        )}
      </section>

      {audit && (
        <section className="panel" aria-labelledby="matriz-auditoria">
          <h2 id="matriz-auditoria">Auditoría</h2>
          <ul className="member-list-items" aria-label="Auditoría de la matriz">
            {audit.map((entry, index) => (
              <li key={`${entry.fechaHora}-${index}`} className="member-row">
                <span>
                  <b>{AUDIT_ACTIONS[entry.accion] ?? entry.accion}</b>
                  <small> · {formatDateTime(entry.fechaHora)}{entry.usuario ? ` · ${entry.usuario}` : ''}</small>
                </span>
                <Badge tone={entry.resultado === 'EXITO' ? 'success' : 'neutral'}>{entry.resultado === 'EXITO' ? 'Correcto' : 'Rechazado'}</Badge>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
