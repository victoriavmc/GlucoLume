// Estado y resultado de una medición. Muestra siempre el estado REAL que informa el backend (se consulta cada pocos
// segundos mientras la medición está en curso) y nunca presenta como resultado una medición inválida o cancelada.
//
// La adquisición real (Arduino → USB / Bluetooth HC-06 → pySerial → FastAPI) se opera desde LiveAcquisition. Esta
// pantalla no genera ni simula datos del sensor: muestra lo que el backend recibió y calculó.

import {
  Ban, CalendarDays, ChartColumn, Download, Droplet, FlaskConical, HeartPulse, BookOpen, Info, Mail, Settings, Smartphone, Sparkles,
  Trash2, User, Utensils, Wind,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useNavigate } from 'react-router-dom';
import { enSegundoPlano } from '../../../api/client.js';
import * as measurementsApi from '../../../api/measurementsApi.js';
import { ExperimentalNotice } from '../../../components/ExperimentalNotice.jsx';
import { Alert, CheckField, SelectField, SubmitButton, TextField } from '../../../components/FormControls.jsx';
import { formatDate, sexoLabel } from '../accountFormat.js';
import { useAuth } from '../../../auth/AuthContext.jsx';
import { saveBlob } from '../../../utils/downloadFile.js';
import { EXPORT_FORMATS } from '../../../utils/exportFormats.js';
import '../institutions/exportControls.css';
import { LiveAcquisition } from '../acquisition/LiveAcquisition.jsx';
import { Badge } from '../../../components/Badge.jsx';
import { Modal } from '../../../components/Modal.jsx';
import { DemoBadge, DeviceReadout } from './DeviceReadout.jsx';
import { GlucoseReferencePanel } from './GlucoseReferencePanel.jsx';
import { DeviceSession } from './DeviceSession.jsx';
import {
  ACTIVE_STATES, DEMO_NOTICE, MEALS, MODES, STATES, dateTimeForApi, formatDateTime, formatNumber,
} from './measurementFormat.js';
import { Semaforo } from './Semaforo.jsx';
import { useDeviceStatus } from './useDeviceStatus.js';

const POLL_MS = 3000;
const SEND_WAIT_MS = 2 * 60 * 1000;

function Row({ label, children }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className={children || children === 0 ? undefined : 'is-empty'}>{children || children === 0 ? children : 'No informado'}</dd>
    </div>
  );
}

/** Calidad de señal de la medición (0 a 1, dos decimales). */
function formatQuality(value) {
  return Number(value).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Un dato de la lista de datos personales. Sin valor se muestra «No informado». */
function PersonalItem({ icon: Icon, label, value }) {
  return (
    <div>
      <span className="fact-icon"><Icon size={20} aria-hidden="true" /></span>
      <dt>{label}</dt>
      <dd className={value ? undefined : 'is-empty'}>{value || 'No informado'}</dd>
    </div>
  );
}

/** Datos personales del perfil propio, junto con el correo de la cuenta. Fecha de nacimiento, comida y género solo se muestran si están informados. */
function PersonalData({ personal, email, comida }) {
  const nacimiento = formatDate(personal.fechaNacimiento);
  const genero = sexoLabel(personal.sexoModelo);
  return (
    <dl className="detail-overview" aria-label="Datos personales">
      <PersonalItem icon={User} label="Nombre" value={personal.nombre} />
      <PersonalItem icon={User} label="Apellido" value={personal.apellido} />
      <PersonalItem icon={Mail} label="Correo electrónico" value={email} />
      {nacimiento && <PersonalItem icon={CalendarDays} label="Fecha de nacimiento" value={nacimiento} />}
      {comida && <PersonalItem icon={Utensils} label="Comida" value={comida} />}
      {genero && <PersonalItem icon={User} label="Género" value={genero} />}
    </dl>
  );
}

/** Resultado grande del detalle, con su ícono. Un dato ausente se muestra «Sin dato», nunca como cero. `quality` muestra la calidad
 *  de señal dentro de la tarjeta solo si la medición la informa (sin dato, no se muestra). */
function ResultCard({ label, value, unit, format, empty = 'Sin dato', badge = null, note = null, quality, icon: Icon, tone = 'rose' }) {
  const missing = value === null || value === undefined;
  const text = missing ? null : format ? format(value) : typeof value === 'number' || /^[\d.]+$/.test(String(value)) ? formatNumber(value, unit) : String(value);
  const showQuality = quality !== undefined && quality !== null;
  return (
    <li className="result-card">
      {Icon && <span className={`result-icon is-${tone}`}><Icon size={26} aria-hidden="true" /></span>}
      <small>{label}</small>
      <b className={missing ? 'is-empty' : undefined}>{missing ? empty : text} {badge}</b>
      {(note || showQuality) && (
        <span className="field-hint">
          {note}
          {note && showQuality && <br />}
          {showQuality && <>Calidad de señal: {formatQuality(quality)}</>}
        </span>
      )}
    </li>
  );
}

function CapillaryReference({ measurement, onSaved, handleOperationError }) {
  const [form, setForm] = useState({ valor: '', fecha: '', marca: '', modelo: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const reference = measurement.referenciaCapilar;

  if (reference) {
    return (
      <dl className="data-list" aria-label="Referencia capilar">
        <Row label="Referencia capilar (glucómetro)">{formatNumber(reference.glucosaReferencia, 'mg/dL')}</Row>
        <Row label="Fecha de la referencia">{formatDateTime(reference.fechaHoraReferencia)}</Row>
        <Row label="Glucómetro">{[reference.marcaGlucometro, reference.modeloGlucometro].filter(Boolean).join(' ')}</Row>
      </dl>
    );
  }
  if (!measurement.puedeOperar) return null;

  function update(field) {
    return (event) => setForm((current) => ({ ...current, [field]: event.target.value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving) return;
    if (!form.valor || Number(form.valor) < 0 || !form.fecha) {
      setError('Ingresá el valor medido con el glucómetro y cuándo lo mediste.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      onSaved(await measurementsApi.registerCapillaryReference(measurement.idMedicion, {
        glucosaReferencia: form.valor, fechaHoraReferencia: dateTimeForApi(form.fecha),
        marcaGlucometro: form.marca.trim() || undefined, modeloGlucometro: form.modelo.trim() || undefined,
      }));
    } catch (saveError) {
      setError(handleOperationError(saveError));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate aria-label="Registrar referencia capilar">
      <p className="field-hint">
        Si mediste la glucosa con un glucómetro capilar real, podés registrarla como referencia. Queda separada de la
        estimación y nunca la reemplaza.
      </p>
      {error && <Alert>{error}</Alert>}
      <div className="form-grid">
        <TextField label="Glucosa capilar (mg/dL)" type="number" min="0" step="0.01" value={form.valor} onChange={update('valor')} />
        <TextField label="Fecha y hora de la referencia" type="datetime-local" value={form.fecha} onChange={update('fecha')} />
        <TextField label="Marca del glucómetro (opcional)" maxLength={100} value={form.marca} onChange={update('marca')} />
        <TextField label="Modelo del glucómetro (opcional)" maxLength={100} value={form.modelo} onChange={update('modelo')} />
      </div>
      <div className="form-actions">
        <SubmitButton loading={saving} loadingLabel="Guardando…" className="btn btn-outline">Registrar referencia</SubmitButton>
      </div>
    </form>
  );
}

/** Descarga esta medición (CSV, Excel o PDF). La API valida el permiso y audita la exportación; acá solo se descarga lo que devuelve. */
function MeasurementExport({ idMedicion, handleOperationError }) {
  const [format, setFormat] = useState('csv');
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => { if (event.key === 'Escape') setOpen(false); };
    const onPointer = (event) => { if (ref.current && !ref.current.contains(event.target)) setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  async function download() {
    setOpen(false);
    setExporting(true);
    setError('');
    try {
      const { blob, filename } = await measurementsApi.exportOwnMeasurements({ alcance: 'SELECCION', idsMedicion: [idMedicion] }, format);
      saveBlob(blob, filename);
    } catch (exportFailure) {
      setError(handleOperationError(exportFailure));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="export-toolbar">
      <div className="export-menu" ref={ref}>
        <button type="button" className="btn btn-primary" aria-haspopup="dialog" aria-expanded={open} disabled={exporting} onClick={() => setOpen((value) => !value)}>
          {exporting && <span className="spinner" aria-hidden="true" />} <Download size={18} aria-hidden="true" /> Exportar
        </button>
        {open && (
          <div className="export-menu-panel" role="dialog" aria-label="Exportar medición">
            <fieldset className="export-menu-formats">
              <legend>Formato</legend>
              {EXPORT_FORMATS.map((item) => (
                <label key={item.value} className="export-menu-option">
                  <input type="radio" name="formato-medicion" value={item.value} checked={format === item.value} onChange={() => setFormat(item.value)} />
                  {item.label}
                </label>
              ))}
            </fieldset>
            <div className="export-menu-scopes">
              <button type="button" className="btn btn-primary" onClick={download}>Descargar esta medición</button>
            </div>
          </div>
        )}
      </div>
      {error && <Alert>{error}</Alert>}
    </div>
  );
}

// Envío del resultado por correo: lo usan el botón directo (cuenta individual) y el formulario del paciente.
function useResultSend({ idMedicion, sendState, handleOperationError, onSent }) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  // El envío sale en segundo plano: cuando la medición deja de estar PENDIENTE se avisa aquí, aunque la página ya haya cargado.
  const previousSendState = useRef(sendState);
  useEffect(() => {
    const before = previousSendState.current;
    previousSendState.current = sendState;
    if (before !== 'PENDIENTE' || !sendState || sendState === 'PENDIENTE') return;
    if (sendState === 'ENVIADO') {
      setDone('Salió el resultado por correo electrónico. No podemos confirmar que llegó.');
    } else {
      setError('No pudimos enviar el resultado por correo. Probá de nuevo en unos minutos.');
    }
  }, [sendState]);

  // Devuelve true si el servidor aceptó el envío.
  async function send(data = {}) {
    if (sending) return false;
    setSending(true);
    setError('');
    setDone('');
    try {
      const answer = await measurementsApi.sendResult(idMedicion, data);
      // Un envío en cola se muestra como «enviando» (lo informa la medición); el resto trae su mensaje final.
      if (answer.estadoEnvio !== 'PENDIENTE') setDone(`${answer.mensaje} (${answer.correoEnmascarado})`);
      await onSent?.();
      return true;
    } catch (sendError) {
      setError(handleOperationError(sendError));
      return false;
    } finally {
      setSending(false);
    }
  }

  return { sending, error, done, pending: sendState === 'PENDIENTE', send };
}

function SendResult({ resultSend }) {
  const [email, setEmail] = useState('');
  const [authorized, setAuthorized] = useState(false);
  const [formError, setFormError] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    if (resultSend.sending) return;
    if (!email.trim() || !authorized) {
      setFormError('Ingresá el correo que informó el paciente y confirmá que autorizó el envío.');
      return;
    }
    setFormError('');
    if (await resultSend.send({ correoDestino: email.trim(), pacienteAutoriza: true })) {
      setEmail('');
      setAuthorized(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate aria-label="Enviar resultado por correo">
      <p className="field-hint">
        Si el paciente quiere recibir su resultado, ingresá el correo que te informó. Este envío puntual no lo guarda; para que reciba todos sus resultados, cargá su correo antes de medir.
      </p>
      {formError && <Alert>{formError}</Alert>}
      <TextField label="Correo del paciente" type="email" maxLength={254} autoComplete="off" value={email}
        onChange={(event) => setEmail(event.target.value)} />
      <CheckField label="El paciente autorizó el envío de su resultado por correo." checked={authorized} onChange={(event) => setAuthorized(event.target.checked)} />
      <div className="form-actions">
        <SubmitButton loading={resultSend.sending} loadingLabel="Enviando…" className="btn btn-outline">
          <Mail size={16} aria-hidden="true" /> Enviar resultado al paciente
        </SubmitButton>
      </div>
    </form>
  );
}

export function MeasurementPanel({ idMedicion, handleOperationError, onChanged, profileLabel = 'Mi perfil' }) {
  const [measurement, setMeasurement] = useState(null);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const navigate = useNavigate();
  const [sendOpen, setSendOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [liveActive, setLiveActive] = useState(false);
  const { account } = useAuth();
  const [personal, setPersonal] = useState(null); // perfil propio: nombre, apellido, fecha de nacimiento y género (solo en el detalle propio)
  const inProgress = Boolean(measurement && measurement.puedeOperar
    && (measurement.estadoMedicion === 'PENDIENTE' || measurement.estadoMedicion === 'ADQUIRIENDO'));
  // Sesión de medición con el dispositivo (puente serie) asociada a ESTA medición, si la hay.
  const device = useDeviceStatus({ enabled: inProgress });
  const deviceSession = Boolean(device.status && !device.status.ocupado && device.status.sesion?.idMedicion === idMedicion);

  const load = useCallback(async () => {
    try {
      const loaded = await measurementsApi.getMeasurement(idMedicion);
      setMeasurement(loaded);
      setError('');
      return loaded;
    } catch (loadError) {
      setError(handleOperationError(loadError));
      return null;
    }
  }, [idMedicion, handleOperationError]);

  useEffect(() => {
    load();
  }, [load]);

  const individual = profileLabel === 'Mi perfil';
  useEffect(() => {
    if (!individual) return undefined;
    let active = true;
    measurementsApi.getOwnProfile().then((value) => active && setPersonal(value), () => {}); // sin el perfil, el bloque de datos personales no se muestra
    return () => { active = false; };
  }, [individual]);

  const active = measurement && ACTIVE_STATES.includes(measurement.estadoMedicion);
  useEffect(() => {
    if (!active) return undefined;
    const timer = setInterval(() => { enSegundoPlano(load).then((loaded) => loaded && onChanged?.(loaded)); }, POLL_MS);
    return () => clearInterval(timer);
  }, [active, load, onChanged]);

  // Mientras el resultado sale por correo se consulta el estado; se deja de consultar tras SEND_WAIT_MS (si el envío quedó colgado, se ve al recargar).
  const sendingResult = measurement?.envioResultadoEstado === 'PENDIENTE';
  useEffect(() => {
    if (!sendingResult) return undefined;
    const timer = setInterval(() => { enSegundoPlano(load); }, POLL_MS);
    const stop = setTimeout(() => clearInterval(timer), SEND_WAIT_MS);
    return () => { clearInterval(timer); clearTimeout(stop); };
  }, [sendingResult, load]);

  const resultSend = useResultSend({
    idMedicion, sendState: measurement?.envioResultadoEstado, handleOperationError, onSent: load,
  });

  async function cancel() {
    setBusy(true);
    setError('');
    try {
      const cancelled = await measurementsApi.cancelMeasurement(idMedicion);
      setMeasurement(cancelled);
      setConfirming(false);
      onChanged?.(cancelled);
    } catch (cancelError) {
      setError(handleOperationError(cancelError));
    } finally {
      setBusy(false);
    }
  }

  async function removeDemo() {
    setBusy(true);
    setError('');
    try {
      await measurementsApi.deleteDemoMeasurement(idMedicion);
      // Al eliminar, vuelve al historial y muestra el aviso allí.
      navigate('/app/mediciones/historial', { state: { aviso: 'La medición se eliminó de tu historial.' } });
      onChanged?.(null);
    } catch (deleteError) {
      setError(handleOperationError(deleteError));
      setConfirmingDelete(false);
    } finally {
      setBusy(false);
    }
  }

  if (error && !measurement) return <Alert>{error}</Alert>;
  if (!measurement) return <p className="field-hint" role="status">Cargando medición…</p>;

  const state = measurement.estadoMedicion;
  const glucose = measurement.modoMedicion === 'GLUCOSA_EXPERIMENTAL';
  const canCancel = measurement.puedeOperar && !liveActive && (state === 'PENDIENTE' || state === 'ADQUIRIENDO');

  const showNotice = state === 'COMPLETADA' && (glucose || measurement.origenGlucosa);
  // Exportar es del historial propio (cuenta individual): una medición de paciente se exporta desde la institución.
  const canExport = state === 'COMPLETADA' && profileLabel === 'Mi perfil';
  // Glucosa que muestra el detalle (la estimada o, si el firmware informó su origen, la del dispositivo). Se muestra en el aviso de eliminación.
  const deleteGlucose = measurement.glucosaEstimada ?? (measurement.origenGlucosa ? measurement.glucosaDispositivo : null);

  return (
    <section className="panel measurement-detail" aria-labelledby="medicion-estado">
      <header className="md-hero">
        <span className="md-hero-icon">{glucose ? <Droplet size={30} aria-hidden="true" /> : <HeartPulse size={30} aria-hidden="true" />}</span>
        <div className="md-hero-body">
          <h2 id="medicion-estado">{MODES[measurement.modoMedicion]} · {formatDateTime(measurement.fechaHoraInicio)}</h2>
          <p>
            Estado: <Badge tone={state === 'COMPLETADA' ? 'success' : 'neutral'}>{STATES[state]}</Badge>{' '}
            {measurement.esDemo && <DemoBadge />}
          </p>
        </div>
        <div className="md-hero-side">
          {showNotice && <span className="md-experimental"><Droplet size={16} aria-hidden="true" /> Uso experimental</span>}
          {glucose && measurement.matriz && (
            <p className="md-hero-matrix"><BookOpen size={16} aria-hidden="true" /> Matriz aplicada: {`${measurement.matriz.nombre}, versión ${measurement.matriz.version} · ${measurement.matriz.ambito === 'INSTITUCION' ? 'Institucional' : 'Global'}`}</p>
          )}
        </div>
      </header>
      {error && <Alert>{error}</Alert>}

      {measurement.esDemo && <Alert kind="info"><b>Medición de prueba (DEMO).</b> {DEMO_NOTICE}</Alert>}

      <div className="md-body">
      <dl className="detail-overview" aria-label="Datos generales de la medición">
        <div><span className="fact-icon"><CalendarDays size={20} aria-hidden="true" /></span><dt>Fecha y hora</dt><dd>{formatDateTime(measurement.fechaHoraInicio)}</dd></div>
        <div><span className="fact-icon"><Settings size={20} aria-hidden="true" /></span><dt>Modo</dt><dd>{MODES[measurement.modoMedicion]}</dd></div>
        <div><span className="fact-icon"><User size={20} aria-hidden="true" /></span><dt>Perfil asociado</dt><dd>{[sexoLabel(measurement.sexoModelo), measurement.edadAlMomento != null ? `${measurement.edadAlMomento} años` : null].filter(Boolean).join(' · ') || 'Sin género ni edad'}</dd></div>
        <div><span className="fact-icon"><Utensils size={20} aria-hidden="true" /></span><dt>Alimentación</dt><dd>{measurement.condicionComida === 'NO_INFORMADA' ? 'Sin informar' : (MEALS[measurement.condicionComida] ?? measurement.condicionComida)}</dd></div>
        {glucose && measurement.fechaHoraUltimaComida && ( // opcional: «Alimentación» ya dice si fue después de comer
          <div><span className="fact-icon"><Utensils size={20} aria-hidden="true" /></span><dt>Última comida</dt><dd>{formatDateTime(measurement.fechaHoraUltimaComida)}</dd></div>
        )}
      </dl>

      {individual && personal && (
        <PersonalData personal={personal} email={account?.usuario?.correoElectronico ?? null}
          comida={measurement.condicionComida !== 'NO_INFORMADA' ? (MEALS[measurement.condicionComida] ?? measurement.condicionComida) : null} />
      )}

      {deviceSession && (
        <DeviceSession status={device.status} profileLabel={profileLabel} handleOperationError={handleOperationError}
          onSaved={(saved) => { setMeasurement(saved); device.refresh(); onChanged?.(saved); }}
          onCancelled={(cancelled) => { setMeasurement(cancelled); device.refresh(); onChanged?.(cancelled); }} />
      )}
      {!deviceSession && (state === 'PENDIENTE' || state === 'ADQUIRIENDO') && measurement.puedeOperar && (
        <LiveAcquisition measurement={measurement} onLiveChange={setLiveActive}
          onUpdated={(updated) => { setMeasurement(updated); onChanged?.(updated); }} />
      )}
      {(state === 'PENDIENTE' || state === 'ADQUIRIENDO') && !measurement.puedeOperar && (
        <Alert kind="info">
          <Info size={16} aria-hidden="true" /> {state === 'PENDIENTE' ? 'Esperando datos del dispositivo.' : 'Recibiendo datos del dispositivo.'}{' '}
          Muestras recibidas: {measurement.cantidadMuestras}.
        </Alert>
      )}
      {state === 'PROCESANDO' && <Alert kind="info">Estamos procesando la medición. El resultado aparecerá en esta pantalla.</Alert>}
      {state === 'INVALIDA' && (
        <Alert>La medición no es válida y no se usa como resultado.{measurement.observacion ? ` ${measurement.observacion}` : ''}</Alert>
      )}
      {state === 'CANCELADA' && <Alert kind="info">La medición se canceló: no tiene resultados.</Alert>}
      {measurement.visibleHasta && (
        <Alert kind="info">
          Las mediciones canceladas o inválidas son temporales: esta se oculta de tu historial a las {measurement.visibleHasta.slice(11, 16)}.
        </Alert>
      )}

      {state === 'COMPLETADA' && (
        <section className="md-card" aria-labelledby="md-resultados">
          <div className="md-section-head">
            <h3 id="md-resultados" className="md-section-title"><ChartColumn size={22} aria-hidden="true" /> Resultados principales</h3>
            {(glucose || measurement.origenGlucosa) && <span className="md-pill"><Info size={15} aria-hidden="true" /> Valores estimados</span>}
          </div>
          <ul className="result-grid" aria-label="Resultados">
            {(measurement.glucosaEstimada !== null || (glucose && !measurement.origenGlucosa)) && (
              <ResultCard label="Glucosa estimada (experimental)" value={measurement.glucosaEstimada} unit="mg/dL" icon={Droplet} tone="rose"
                badge={<Semaforo color={measurement.referenciaGlucosa?.semaforo} />} quality={measurement.calidadSenal} />
            )}
            {measurement.origenGlucosa && (
              <ResultCard label={measurement.esDemo ? 'Glucosa (valor DEMO, sintético)' : 'Glucosa experimental del dispositivo'}
                value={measurement.glucosaDispositivo} unit={measurement.unidadGlucosa ?? 'mg/dL'}
                empty="Sin dato (dispositivo sin calibrar)" icon={Droplet} tone="rose"
                badge={<>{measurement.glucosaEstimada === null && <Semaforo color={measurement.referenciaGlucosa?.semaforo} />}{measurement.esDemo && <DemoBadge />}</>}
                note={measurement.esDemo ? 'Simulación para verificar la comunicación: no es una glucemia real.' : null}
                quality={measurement.calidadSenal} />
            )}
            {/* Oximetría sin glucosa guardada: el apartado de glucosa igual aparece (sin matriz ni semáforo, que son de la medición de glucosa). */}
            {!glucose && !measurement.origenGlucosa && (
              <ResultCard label="Glucosa del dispositivo" value={null} empty="Sin dato (esta oximetría no informó glucosa)" icon={Droplet} tone="rose" />
            )}
            <ResultCard label="Frecuencia cardíaca" value={measurement.frecuenciaCardiaca} unit="lpm" icon={HeartPulse} tone="rose" />
            <ResultCard label="SpO₂" value={measurement.spo2} unit="%" icon={Wind} tone="blue" quality={measurement.calidadSenal} />
          </ul>
        </section>
      )}
      </div>
      {showNotice && <ExperimentalNotice variant="inline" />}
      {measurement.referenciaGlucosa && <GlucoseReferencePanel reference={measurement.referenciaGlucosa} />}

      {glucose && state === 'COMPLETADA' && (
        <details className="md-details">
          <summary>
            <span className="md-details-title"><FlaskConical size={22} aria-hidden="true" /> Referencia capilar</span>
            <span className="md-details-hint">{measurement.referenciaCapilar ? 'Registrada' : 'Opcional'}</span>
          </summary>
          <div className="md-details-body">
            <CapillaryReference measurement={measurement} handleOperationError={handleOperationError}
              onSaved={(updated) => { setMeasurement(updated); onChanged?.(updated); }} />
          </div>
        </details>
      )}

      {(measurement.puedeEliminar || (state === 'COMPLETADA' && (measurement.envioResultado || canExport))) && (
        <div className="form-actions md-actions">
          {canExport && <MeasurementExport idMedicion={idMedicion} handleOperationError={handleOperationError} />}
          {state === 'COMPLETADA' && measurement.envioResultado === 'PACIENTE' && (
            <button type="button" className="btn btn-outline" aria-expanded={sendOpen} onClick={() => setSendOpen((open) => !open)}>
              <Mail size={16} aria-hidden="true" /> Enviar resultado por correo
            </button>
          )}
          {state === 'COMPLETADA' && measurement.envioResultado && measurement.envioResultado !== 'PACIENTE' && (
            <button type="button" className="btn btn-outline" disabled={resultSend.sending} onClick={() => resultSend.send()}>
              {resultSend.sending && <span className="spinner" aria-hidden="true" />} <Mail size={16} aria-hidden="true" /> Enviar resultado por correo
            </button>
          )}
            {measurement.puedeEliminar && (
              <button type="button" className="btn btn-outline" onClick={() => setConfirmingDelete(true)}>
                <Trash2 size={16} aria-hidden="true" /> Eliminar medición
              </button>
            )}
            {measurement.puedeEliminar && confirmingDelete && (
              <Modal
                title={measurement.esDemo ? 'Eliminar esta medición de prueba' : 'Eliminar esta medición'}
                onClose={() => { if (!busy) setConfirmingDelete(false); }}
                actions={(
                  <>
                    <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setConfirmingDelete(false)}>Cancelar</button>
                    <button type="button" className="btn btn-primary" disabled={busy} onClick={removeDemo}>
                      {busy && <span className="spinner" aria-hidden="true" />} Confirmar eliminación
                    </button>
                  </>
                )}
              >
                <p>Se borra de tu historial y no se puede recuperar.{measurement.esDemo ? ' Tus mediciones reales no se tocan.' : ''}</p>
                <dl className="data-list" aria-label="Datos de la medición a eliminar">
                  <Row label="Fecha y hora">{formatDateTime(measurement.fechaHoraInicio)}</Row>
                  <Row label="Modo">{MODES[measurement.modoMedicion] ?? measurement.modoMedicion}</Row>
                  <Row label="Glucosa">{deleteGlucose != null ? formatNumber(deleteGlucose, measurement.unidadGlucosa ?? 'mg/dL') : null}</Row>
                  <Row label="Frecuencia cardíaca">{measurement.frecuenciaCardiaca != null ? formatNumber(measurement.frecuenciaCardiaca, 'lpm') : null}</Row>
                  <Row label="SpO₂">{measurement.spo2 != null ? formatNumber(measurement.spo2, '%') : null}</Row>
                </dl>
              </Modal>
            )}
        </div>
      )}
      {resultSend.pending && <Alert kind="info">Enviando el resultado por correo electrónico. Podés seguir usando GlucoLume: te avisamos acá cuando salga.</Alert>}
      {resultSend.done && <Alert kind="info">{resultSend.done}</Alert>}
      {resultSend.error && <Alert>{resultSend.error}</Alert>}
      {state === 'COMPLETADA' && measurement.envioResultado === 'PACIENTE' && sendOpen && (
        <div className="md-details">
          <div className="md-details-body">
            <SendResult resultSend={resultSend} />
          </div>
        </div>
      )}

      {canCancel && (
        <div className="form-actions">
          {confirming ? (
            <>
              <span className="field-hint">¿Cancelar esta medición? No tendrá resultados.</span>
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setConfirming(false)}>Volver</button>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={cancel}>
                {busy && <span className="spinner" aria-hidden="true" />} Confirmar cancelación
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-outline" onClick={() => setConfirming(true)}>
              <Ban size={16} aria-hidden="true" /> Cancelar medición
            </button>
          )}
        </div>
      )}
    </section>
  );
}
