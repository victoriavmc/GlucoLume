// Supervisión institucional (propietario y moderador). Tres pestañas, cada una con sus propios filtros y su propia consulta a
// GET /institutions/{id}/dashboard (FastAPI valida permisos, mínimos y reglas en cada llamada):
//   · Actividad operativa: cuatro indicadores, evolución temporal, distribución por estado y actividad por operador.
//   · Análisis de mediciones: modo, origen, frecuencia por paciente y condición de alimentación (solo con el modo de glucosa).
//   · Resultados agregados: experimentales y DEMO por separado, con las reglas de inclusión y el mínimo de pacientes del backend.
// La pestaña activa vive en la URL (?vista=...), así se recarga y se comparte. Solo se renderiza el contenido de la pestaña elegida.

import { Ban, ChartNoAxesColumn, ChartPie, CircleCheck, FileText, Stethoscope, TrendingUp, UserRound, UsersRound } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import * as dashboardApi from '../../../../api/dashboardApi.js';
import { ColumnChart, DonutChart, SeriesChart, StackedColumnChart } from '../../../../components/AnalyticsCharts.jsx';
import { Badge } from '../../../../components/Badge.jsx';
import { Alert, SelectField, TextField } from '../../../../components/FormControls.jsx';
import { Kpi, periodLabel } from '../../../../components/dashboard.jsx';
import { TabPanel, Tabs } from '../../../../components/Tabs.jsx';
import { MEALS, MODES, STATES } from '../../measurements/measurementFormat.js';
import { can } from '../institutionFormat.js';
import {
  ChartBox, GRANULARITIES, HealthResults, STATE_ORDER, bucketOf, personName, requestFilters,
} from './ManagementPanel.jsx';
import './SupervisionPanel.css';

const TABS = [
  { key: 'actividad', label: 'Actividad operativa' },
  { key: 'analisis', label: 'Análisis de mediciones' },
  { key: 'resultados', label: 'Resultados agregados' },
];
const TAB_KEYS = TABS.map((tab) => tab.key);
const option = (value, label) => ({ value, label });
const PERIOD_OPTIONS = [
  option('7', 'Últimos 7 días'), option('30', 'Últimos 30 días'), option('90', 'Últimos 90 días'),
  option('180', 'Últimos 180 días'), option('365', 'Últimos 365 días'), option('todo', 'Todo el historial'), option('personalizado', 'Personalizado'),
];

const DEFAULTS = { periodo: '30', desde: '', hasta: '', operador: '', modo: '', estado: '', origen: 'TODOS' };
// Filtros que aplican a cada pestaña: las demás no los muestran y no los envían.
const APPLIES = {
  actividad: ['periodo', 'operador', 'modo', 'estado', 'origen'],
  analisis: ['periodo', 'operador', 'modo', 'origen'],
  resultados: ['periodo', 'modo', 'origen'],
};

/** Mensaje si el período personalizado no es utilizable; vacío si sí. */
function periodError(f) {
  if (f.periodo !== 'personalizado') return '';
  if (!f.desde && !f.hasta) return 'Elegí al menos una fecha para el período personalizado.';
  if (f.desde && f.hasta && f.hasta < f.desde) return 'La fecha «Hasta» no puede ser anterior a «Desde».';
  return '';
}

/** Fecha local AAAA-MM-DD. */
const isoDay = (date) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');

/** El backend acepta «últimos N días» solo para 7, 30 y 90; 180 y 365 se piden como rango explícito (hoy incluido). */
function periodOf(f) {
  if (f.periodo === 'personalizado') return { ...(f.desde ? { desde: f.desde } : {}), ...(f.hasta ? { hasta: f.hasta } : {}) };
  // Sin “desde”, el backend cuenta desde la primera medición hasta «hasta».
  if (f.periodo === 'todo') return { hasta: isoDay(new Date()) };
  const days = Number(f.periodo);
  if (days <= 90) return { dias: days };
  const start = new Date();
  start.setDate(start.getDate() - (days - 1));
  return { desde: isoDay(start), hasta: isoDay(new Date()) };
}

/** Parámetros de la consulta de una pestaña: solo los filtros que esa pestaña muestra. */
function paramsOf(tab, f) {
  const applied = (field) => (APPLIES[tab].includes(field) ? f[field] : DEFAULTS[field]);
  return requestFilters({ origen: applied('origen'), operador: applied('operador'), modo: applied('modo'), estado: applied('estado') }, null);
}

/** Hay algún filtro (distinto del período) que reduce la población: así se distingue «sin registros» de «sin coincidencias». */
const narrowed = (tab, f) => APPLIES[tab].some((field) => field !== 'periodo' && f[field] !== DEFAULTS[field]);
const changed = (tab, f) => f.periodo !== DEFAULTS.periodo || Boolean(f.desde || f.hasta) || narrowed(tab, f);

/** Consulta la pestaña activa. Cada cambio de filtros vuelve a pedir al backend; mientras carga no se muestran datos de la consulta anterior. */
function useSupervisionData(id, tab, filters, onError) {
  const f = filters[tab];
  const invalid = periodError(f);
  const key = invalid ? '' : JSON.stringify([id, periodOf(f), paramsOf(tab, f)]);
  const [result, setResult] = useState({ key: '', data: null, error: '' });
  useEffect(() => {
    if (!key) return undefined;
    let active = true;
    const [, period, params] = JSON.parse(key);
    dashboardApi.getInstitutionDashboard(id, period, params).then(
      (data) => active && setResult({ key, data, error: '' }),
      (failure) => active && setResult({ key, data: null, error: onError(failure) }),
    );
    return () => { active = false; };
  }, [id, key, onError]);
  const current = result.key === key;
  return { invalid, data: current ? result.data : null, error: current ? result.error : '', loading: Boolean(key) && !current };
}

const share = (part, total) => (total > 0 ? `${Math.round((part / total) * 100)} % de las iniciadas` : 'sin mediciones en el período');

/** Un único estado vacío por pestaña (no se repite en cada gráfico). Distingue «sin registros» de «sin coincidencias con los filtros». */
function EmptyState({ filtered, period, onReset }) {
  return (
    <div className="sv-empty" role="status">
      <p>{filtered ? 'Ninguna medición coincide con los filtros elegidos.' : `Todavía no hay mediciones en el período elegido (${period}).`}</p>
      {filtered && <button type="button" className="btn btn-outline" onClick={onReset}>Restablecer filtros</button>}
    </div>
  );
}

function SupervisionFilters({ tab, f, onChange, onReset, operators }) {
  const applies = (field) => APPLIES[tab].includes(field);
  return (
    <div className="sv-filters" role="group" aria-label="Filtros de la pestaña">
      {applies('periodo') && (
        <SelectField label="Período" value={f.periodo} onChange={(event) => onChange('periodo', event.target.value)} options={PERIOD_OPTIONS} />
      )}
      {applies('periodo') && f.periodo === 'personalizado' && (
        <>
          <TextField label="Desde" type="date" value={f.desde} max={f.hasta || undefined} onChange={(event) => onChange('desde', event.target.value)} />
          <TextField label="Hasta" type="date" value={f.hasta} min={f.desde || undefined} onChange={(event) => onChange('hasta', event.target.value)} />
        </>
      )}
      {applies('operador') && (
        <SelectField label="Operador" value={f.operador} onChange={(event) => onChange('operador', event.target.value)}
          options={[option('', 'Todos los operadores'), ...operators.map((op) => option(op.idInstitucionUsuario, `${personName(op)}${op.activo ? '' : ' (desvinculado/a)'}`))]} />
      )}
      {applies('modo') && (
        <SelectField label="Modo de medición" value={f.modo} onChange={(event) => onChange('modo', event.target.value)}
          options={[option('', 'Todos los modos'), ...Object.entries(MODES).map(([value, label]) => option(value, label))]} />
      )}
      {applies('estado') && (
        <SelectField label="Estado" value={f.estado} onChange={(event) => onChange('estado', event.target.value)}
          options={[option('', 'Todos los estados'), ...STATE_ORDER.map((value) => option(value, STATES[value] ?? value))]} />
      )}
      {applies('origen') && (
        <SelectField label="Origen de los datos" value={f.origen} onChange={(event) => onChange('origen', event.target.value)}
          options={[option('TODOS', 'Todas las fuentes'), option('EXPERIMENTAL', 'Solo experimental'), option('DEMO', 'Solo DEMO (sintéticos)')]} />
      )}
      <button type="button" className="btn btn-outline sv-reset" onClick={onReset} disabled={!changed(tab, f)}>Restablecer filtros</button>
    </div>
  );
}

function ActivityTab({ institution, data, filtered, onReset }) {
  const stats = data.administrativo;
  const k = stats.kpis;
  const [granularity, setGranularity] = useState('dia');
  const series = useMemo(() => {
    const grouped = new Map();
    for (const day of stats.serie) {
      const bucket = bucketOf(day.fecha, granularity);
      const current = grouped.get(bucket) ?? { completadas: 0, canceladas: 0, invalidas: 0, enCurso: 0 };
      for (const field of Object.keys(current)) current[field] += day[field];
      grouped.set(bucket, current);
    }
    const keys = [...grouped.keys()].sort();
    const line = (name, tone, field, dashed) => ({ name, tone, dashed, points: keys.map((bucket) => ({ x: bucket, y: grouped.get(bucket)[field], n: grouped.get(bucket)[field] })) });
    const all = [line('Completadas', 'experimental', 'completadas'), line('Canceladas', 'unknown', 'canceladas', true), line('Inválidas', 'info', 'invalidas', true), line('En curso', 'male', 'enCurso', true)];
    return all.filter((item) => item.name === 'Completadas' || item.points.some((point) => point.y > 0));
  }, [stats, granularity]);

  return (
    <>
      <ul className="sv-kpis" aria-label="Indicadores de actividad operativa">
        <Kpi icon={Stethoscope} label="Mediciones iniciadas" value={k.total} hint={periodLabel(data.periodo)} />
        <Kpi icon={CircleCheck} tone="ok" label="Completadas" value={k.completadas} hint={share(k.completadas, k.total)} />
        <Kpi icon={Ban} label="Canceladas o inválidas" value={k.canceladas + k.invalidas} hint={`${k.canceladas} canceladas · ${k.invalidas} inválidas`} />
        <Kpi icon={UserRound} label="Pacientes distintos con mediciones" value={k.pacientesConMediciones} hint="al menos una medición en el período" />
      </ul>
      {stats.truncado && <p className="field-hint">Hay muchas mediciones en el período: los indicadores y gráficos usan las más recientes.</p>}
      {k.total === 0 ? (
        <EmptyState filtered={filtered} period={periodLabel(data.periodo)} onReset={onReset} />
      ) : (
        <div className="mg-charts">
          <ChartBox icon={TrendingUp} title="Evolución temporal de las mediciones" subtitle="Toda la actividad: las canceladas e inválidas también cuentan."
            action={(
              <label className="mg-select">
                <span className="sr-only">Agrupar mediciones</span>
                <select className="field-input field-select" value={granularity} onChange={(event) => setGranularity(event.target.value)}>
                  {Object.entries(GRANULARITIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
            )}>
            <SeriesChart title="Mediciones por fecha" unit="" series={series} granularity={granularity === 'mes' ? 'mes' : 'dia'} decimals={0} width={460} height={250} />
          </ChartBox>

          <ChartBox icon={FileText} title="Distribución por estado" subtitle="Cada estado, separado por experimentales, DEMO y sin resultado.">
            <StackedColumnChart title="Mediciones por estado" width={460} height={250}
              categories={stats.porEstado.filter((item) => item.total > 0 || STATE_ORDER.slice(0, 3).includes(item.estado)).map((item) => ({
                label: STATES[item.estado] ?? item.estado,
                parts: [{ label: 'Experimentales', value: item.experimentales, tone: 'experimental' }, { label: 'DEMO (sintéticas)', value: item.demo, tone: 'demo' }, { label: 'Sin origen', value: item.sinResultado, tone: 'unknown' }],
              }))}
              legend={[{ label: 'Experimentales', tone: 'experimental' }, { label: 'DEMO (sintéticas)', tone: 'demo' }, { label: 'Sin origen (no completadas)', tone: 'unknown' }]} />
            <p className="field-hint">«Sin origen» son las canceladas, inválidas o en curso: no tienen resultado, así que no son experimentales ni DEMO.</p>
          </ChartBox>

          {stats.porOperador.length > 0 && (
            <ChartBox icon={UsersRound} title="Actividad por operador" wide subtitle="Cantidades de trabajo de cada operador (quien inició la medición). Sin valores ni pacientes.">
              <div className="an-table-wrap">
                <table className="an-table mg-operators">
                  <caption className="sr-only">Distribución de trabajo por operador</caption>
                  <thead>
                    <tr><th scope="col">Operador</th><th scope="col">Pacientes asignados</th><th scope="col">Mediciones</th><th scope="col">Completadas</th><th scope="col">Canceladas / inválidas</th>
                      <th scope="col">Experimentales</th><th scope="col">DEMO</th><th scope="col"><span className="sr-only">Carga</span></th></tr>
                  </thead>
                  <tbody>
                    {stats.porOperador.map((op) => {
                      const max = Math.max(1, ...stats.porOperador.map((item) => item.total));
                      return (
                        <tr key={op.idInstitucionUsuario}>
                          <th scope="row">
                            {can(institution, 'ADMINISTRAR_OPERADORES')
                              ? <Link to={`/app/instituciones/${institution.idInstitucion}/personal/operadores/${op.idInstitucionUsuario}`}><b>{personName(op)}</b></Link>
                              : <b>{personName(op)}</b>}
                            {!op.activo && <> <Badge tone="neutral">Desvinculado/a</Badge></>}
                          </th>
                          <td>{op.pacientesAsignados}</td><td><b>{op.total}</b></td><td>{op.completadas}</td><td>{op.canceladas + op.invalidas}</td><td>{op.experimentales}</td><td>{op.demo}</td>
                          <td className="mg-bar" aria-hidden="true"><span style={{ width: `${(op.total / max) * 100}%` }} /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {stats.porOperador.some((op) => !op.activo) && (
                <p className="field-hint">Los operadores desvinculados se muestran solo si tuvieron actividad en el período elegido.</p>
              )}
            </ChartBox>
          )}
        </div>
      )}
    </>
  );
}

function AnalysisTab({ data, f, filtered, onReset }) {
  const stats = data.administrativo;
  const k = stats.kpis;
  const food = stats.porAlimentacion.filter((item) => item.total > 0).map((item) => ({ label: item.condicion === 'NO_INFORMADA' ? 'Sin informar' : (MEALS[item.condicion] ?? item.condicion), value: item.total }));
  const bands = stats.pacientesPorCantidad.filter((band) => band.pacientes > 0).map((band) => ({
    label: band.hasta === 0 ? 'Sin mediciones' : band.hasta === null ? `${band.desde} o más` : band.desde === band.hasta ? `${band.desde}` : `${band.desde}–${band.hasta}`,
    value: band.pacientes,
  }));
  const idle = stats.pacientesPorCantidad[0]?.pacientes ?? 0; // pacientes activos sin ninguna medición con estos filtros: dato relevante, no un vacío

  if (k.total === 0) {
    return (
      <>
        <EmptyState filtered={filtered} period={periodLabel(data.periodo)} onReset={onReset} />
        {idle > 0 && <p className="sv-note">{idle} {idle === 1 ? 'paciente activo' : 'pacientes activos'} sin mediciones {filtered ? 'con estos filtros' : 'en el período'}.</p>}
      </>
    );
  }

  const origins = [
    { label: 'Experimentales', value: k.experimentales, tone: 'experimental' },
    { label: 'DEMO (sintéticas)', value: k.demo, tone: 'demo' },
    { label: 'Sin resultado', value: k.sinResultado, tone: 'unknown', hint: 'canceladas, inválidas o en curso' },
  ].filter((item) => item.value > 0);

  return (
    <>
      <div className="mg-charts">
        <ChartBox icon={ChartPie} title="Distribución por modo" subtitle="Cada modo con su estado y su origen.">
          <DonutChart title="Mediciones por modo" centerLabel="mediciones"
            items={stats.porModo.filter((mode) => mode.total > 0).map((mode, index) => ({ label: MODES[mode.modo] ?? mode.modo, value: mode.total, tone: index === 0 ? 'experimental' : 'soft', hint: mode.demo > 0 ? `${mode.demo} DEMO` : undefined }))} />
          <div className="an-table-wrap">
            <table className="an-table">
              <caption className="sr-only">Estado y origen por modo de medición</caption>
              <thead><tr><th scope="col">Modo</th><th scope="col"><abbr title="Completadas">Compl.</abbr></th><th scope="col"><abbr title="Canceladas">Canc.</abbr></th><th scope="col"><abbr title="Inválidas">Inv.</abbr></th><th scope="col"><abbr title="Experimentales">Exp.</abbr></th><th scope="col">DEMO</th></tr></thead>
              <tbody>
                {stats.porModo.filter((mode) => mode.total > 0).map((mode) => (
                  <tr key={mode.modo}><th scope="row">{MODES[mode.modo] ?? mode.modo}</th><td>{mode.completadas}</td><td>{mode.canceladas}</td><td>{mode.invalidas}</td><td>{mode.experimentales}</td><td>{mode.demo}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </ChartBox>

        <ChartBox icon={ChartPie} title="Distribución por origen" subtitle="Experimentales, DEMO (sintéticas) y sin resultado; cada medición cuenta una vez.">
          <DonutChart title="Mediciones por origen" centerLabel="mediciones" items={origins} />
        </ChartBox>

        <ChartBox icon={UsersRound} title="Frecuencia de mediciones por paciente" subtitle="Cuántos pacientes tienen cada cantidad de mediciones. Un paciente puede medirse varias veces el mismo día.">
          <ColumnChart title="Pacientes según su cantidad de mediciones" unit="pacientes" items={bands} />
        </ChartBox>

        {f.modo === 'GLUCOSA_EXPERIMENTAL' && food.length > 0 && (
          <ChartBox icon={FileText} title="Condición de alimentación" subtitle="Solo mediciones de glucosa experimental; «Sin informar» cuando no se indicó.">
            <ColumnChart title="Mediciones por condición de alimentación" items={food} />
          </ChartBox>
        )}
      </div>
      {f.modo !== 'GLUCOSA_EXPERIMENTAL' && (
        <p className="sv-note">La condición de alimentación corresponde a la glucosa experimental: elegí ese modo para verla.</p>
      )}
    </>
  );
}

function ResultsTab({ data, filtered, onReset }) {
  const stats = data.administrativo;
  const k = stats.kpis;
  if (k.total === 0) return <EmptyState filtered={filtered} period={periodLabel(data.periodo)} onReset={onReset} />;
  return (
    <>
      <p className="sv-note">
        Solo mediciones completadas, de toda la institución. Mediciones con resultado en el período: <b>{k.experimentales}</b> experimentales
        y <b>{k.demo}</b> DEMO (sintéticas). Se muestran por separado: nunca se promedian juntas.
      </p>
      {data.saludAgregada ? <HealthResults health={data.saludAgregada} /> : <p className="field-hint">No hay resultados para mostrar.</p>}
    </>
  );
}

export function SupervisionPanel({ institution, handleOperationError }) {
  const id = institution.idInstitucion;
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get('vista');
  const tab = TAB_KEYS.includes(requested) ? requested : 'actividad';
  const [filters, setFilters] = useState({ actividad: DEFAULTS, analisis: DEFAULTS, resultados: DEFAULTS });
  const [operators, setOperators] = useState([]);
  const view = useSupervisionData(id, tab, filters, handleOperationError);

  useEffect(() => {
    if (view.data?.administrativo) setOperators(view.data.administrativo.operadores);
  }, [view.data]);

  const f = filters[tab];
  const onChange = (field, value) => setFilters((current) => {
    const next = { ...current[tab], [field]: value };
    if (field === 'periodo' && value !== 'personalizado') { next.desde = ''; next.hasta = ''; }
    return { ...current, [tab]: next };
  });
  const onReset = () => setFilters((current) => ({ ...current, [tab]: DEFAULTS }));
  const selectTab = (key) => setSearchParams(key === 'actividad' ? {} : { vista: key }, { replace: true });
  const filtered = narrowed(tab, f);

  let body = null;
  if (view.invalid) body = <p className="field-hint">{view.invalid}</p>;
  else if (view.error) body = <Alert>{view.error}</Alert>;
  else if (view.loading) body = <p className="field-hint" role="status">Cargando…</p>;
  else if (view.data) {
    if (tab === 'actividad') body = <ActivityTab institution={institution} data={view.data} filtered={filtered} onReset={onReset} />;
    if (tab === 'analisis') body = <AnalysisTab data={view.data} f={f} filtered={filtered} onReset={onReset} />;
    if (tab === 'resultados') body = <ResultsTab data={view.data} filtered={filtered} onReset={onReset} />;
  }

  return (
    <section className="sv" aria-labelledby="sv-titulo">
      <header className="sv-head">
        <span className="sv-icon" aria-hidden="true"><ChartNoAxesColumn size={20} /></span>
        <div>
          <h2 id="sv-titulo">Supervisión</h2>
          <p>Actividad administrativa desde el primer registro. Son cantidades, no resultados de salud; los datos DEMO (sintéticos) se muestran aparte.</p>
        </div>
      </header>
      <Tabs label="Secciones de supervisión" idBase="sv-tabs" variant="underline" items={TABS} value={tab} onChange={selectTab} />
      <TabPanel idBase="sv-tabs" value={tab} className="sv-panel">
        <SupervisionFilters tab={tab} f={f} onChange={onChange} onReset={onReset} operators={operators} />
        {body}
      </TabPanel>
    </section>
  );
}
