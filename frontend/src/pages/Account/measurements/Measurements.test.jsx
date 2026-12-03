import { act, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { clearTokens, saveTokens } from '../../../auth/tokenStore.js';
import { ACCOUNT, CONSENTS_ACCEPTED, CONSENTS_PENDING, TOKENS, jsonResponse, mockApi } from '../../../test/helpers.js';
import { renderAt } from '../../../test/renderApp.jsx';
import { ageText } from './GlucoseReferencePanel.jsx';

const PROFILE_ID = 'p-own';
const MEASUREMENT_ID = 'm-1';
const DEVICE = {
  idDispositivo: 'd-1', codigoDispositivo: 'OXI-001', nombre: 'Oxímetro', modelo: 'HC-06', modeloSensor: 'MAX30102',
  versionFirmware: '1.0.0',
};
const OWN_PROFILE = {
  perfilDisponible: true, datosFaltantes: [], idPerfilMedicion: PROFILE_ID, nombre: 'Victoria', apellido: 'Cortés',
  fechaNacimiento: '1990-05-17', edad: 36, sexoModelo: 'FEMENINO', fechaCreacion: '2026-10-01T10:00:00',
  fechaUltimaMedicion: null,
};
const EMPTY = { items: [], total: 0, pagina: 1, tamanioPagina: 10 };
const NO_STATS = { dias: 30, cantidadMediciones: 0 };
const metric = (cantidad = 0, promedio = null, minimo = null, maximo = null) => ({ cantidad, promedio, minimo, maximo });
const DASHBOARD_EMPTY = {
  perfilDisponible: true, datosFaltantes: [], periodo: { dias: 30, desde: null, hasta: null },
  resumen: { total: 0, completadas: 0, enPeriodo: 0, ultimaMedicion: null, ultimaGlucosa: null, ultimaSpo2: null, ultimaFrecuencia: null },
  estadisticas: { dias: 30, cantidadMediciones: 0, glucosa: metric(), spo2: metric(), frecuenciaCardiaca: metric(), serieDiaria: [] },
  recientes: [],
};
const stat = (cantidad = 0, ultimo = null, promedio = null, minimo = null, maximo = null) => ({ cantidad, ultimo, promedio, minimo, maximo });
const STATS_EMPTY = { mediciones: 0, frecuenciaCardiaca: stat(), spo2: stat(), glucosa: stat(), indiceOptico: stat() };
const EVOLUTION_EMPTY = {
  origen: 'TODOS', desde: null, hasta: null, puntos: [], truncado: false, estadisticas: { experimental: STATS_EMPTY, demo: null },
};
const point = (id, fecha, extra = {}) => ({
  idMedicion: id, fecha, modoMedicion: 'OXIMETRIA', origen: null, esDemo: false, frecuenciaCardiaca: null, spo2: null, glucosa: null,
  indiceOptico: null, ...extra,
});
const LINK_DOWN = {
  conectado: false, ocupado: false, puerto: null, medio: null, baudios: null, estadoDispositivo: null, ultimoError: null,
  lineasInvalidas: 0, dispositivo: null, adquisicion: null,
};

function detail(overrides = {}) {
  return {
    idMedicion: MEASUREMENT_ID, idPerfilMedicion: PROFILE_ID, modoMedicion: 'OXIMETRIA', estadoMedicion: 'PENDIENTE',
    fechaHoraInicio: '2026-10-08T09:00:00', fechaHoraFin: null, fechaHoraUltimaComida: null, condicionComida: 'NO_INFORMADA',
    minutosDesdeUltimaComida: null, duracionMs: null, edadAlMomento: 36, sexoModelo: 'FEMENINO',
    versionFirmwareAlMomento: '1.0.0', modeloSensorAlMomento: 'MAX30102', versionAlgoritmo: null, calidadSenal: null,
    spo2: null, frecuenciaCardiaca: null, glucosaEstimada: null, observacion: null, dispositivo: DEVICE, matriz: null,
    cantidadMuestras: 0, referenciaCapilar: null, puedeOperar: true,
    aviso: 'Resultado experimental de GlucoLume: no es un diagnóstico ni reemplaza una medición clínica certificada.',
    ...overrides,
  };
}

// Con todos los archivos en paralelo, 1 s por defecto no siempre alcanza para que las pantallas carguen.
configure({ asyncUtilTimeout: 5000 });

beforeEach(() => {
  clearTokens();
  saveTokens(TOKENS, false);
});

function routes(extra = {}, account = ACCOUNT) {
  return mockApi({
    'GET /auth/me': jsonResponse(200, account), 'GET /measurements/dashboard': jsonResponse(200, DASHBOARD_EMPTY),
    'GET /acquisition/status': jsonResponse(200, LINK_DOWN),
    'GET /measurements/evolution': jsonResponse(200, EVOLUTION_EMPTY), ...extra,
  });
}

describe('Mediciones: dashboard', () => {
  it('"Mediciones" aparece solo para cuentas individuales', async () => {
    const institutional = { ...ACCOUNT, usuario: { ...ACCOUNT.usuario, tipoCuenta: 'USUARIO_INSTITUCIONAL' } };
    const { calls } = routes({ 'GET /institutions/mine': jsonResponse(200, []), 'GET /institutions/invitations': jsonResponse(200, []) }, institutional);
    renderAt('/app/mediciones');
    await waitFor(() => expect(calls.some((call) => call.key === 'GET /auth/me')).toBe(true));
    expect(calls.some((call) => call.key.startsWith('GET /measurements'))).toBe(false);
  });

  it('«Nueva medición» sin autorización de almacenamiento pide la autorización ahí mismo', async () => {
    const { calls } = routes({ 'GET /measurements/profile': jsonResponse(200, OWN_PROFILE), 'GET /auth/consents': jsonResponse(200, CONSENTS_PENDING) });
    renderAt('/app/mediciones');
    const dashboard = (await screen.findByRole('heading', { name: 'Mis mediciones' })).closest('section');
    await waitFor(() => expect(calls.some((call) => call.key === 'GET /auth/consents')).toBe(true));
    await act(async () => {}); // deja que llegue la respuesta de la autorización antes de pulsar
    fireEvent.click(within(dashboard).getByRole('button', { name: /Nueva medición/ }));
    const dialog = await screen.findByRole('dialog', { name: /Necesitamos tu autorización/ });
    expect(within(dialog).getByRole('button', { name: 'Autorizo el almacenamiento' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('link', { name: 'Ir a Mi perfil' })).not.toBeInTheDocument();
  });

  it('al autorizar desde ese aviso pasa directo a Nueva medición', async () => {
    const { calls } = routes({
      'GET /measurements/profile': jsonResponse(200, OWN_PROFILE),
      'GET /auth/consents': jsonResponse(200, CONSENTS_PENDING),
      'PUT /auth/consents/datos-experimentales': jsonResponse(200, CONSENTS_ACCEPTED),
    });
    renderAt('/app/mediciones');
    const dashboard = (await screen.findByRole('heading', { name: 'Mis mediciones' })).closest('section');
    await waitFor(() => expect(calls.some((call) => call.key === 'GET /auth/consents')).toBe(true));
    await act(async () => {});
    fireEvent.click(within(dashboard).getByRole('button', { name: /Nueva medición/ }));
    const dialog = await screen.findByRole('dialog', { name: /Necesitamos tu autorización/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Autorizo el almacenamiento' }));
    await waitFor(() => expect(calls.some((call) => call.key === 'PUT /auth/consents/datos-experimentales')).toBe(true));
    expect(await screen.findByRole('heading', { name: 'Nueva medición', level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: /Necesitamos tu autorización/ })).not.toBeInTheDocument();
  });

  it('abre directamente el dashboard, con los tres botones principales y sin las demás secciones', async () => {
    routes({ 'GET /measurements/profile': jsonResponse(200, OWN_PROFILE) });
    renderAt('/app/mediciones');
    const dashboard = (await screen.findByRole('heading', { name: 'Mis mediciones' })).closest('section');
    expect(within(dashboard).getByRole('button', { name: /Nueva medición/ })).toBeInTheDocument();
    expect(within(dashboard).queryByRole('link', { name: /Conectar dispositivo/ })).not.toBeInTheDocument(); // se conecta desde Nueva medición
    // Sin accesos rápidos: «Mi perfil» e «Historial de mediciones» ya no aparecen como tarjetas en el dashboard.
    expect(within(dashboard).queryByRole('list', { name: 'Accesos rápidos' })).not.toBeInTheDocument();
    // Nada de lo demás queda permanentemente en la pantalla principal.
    expect(screen.queryByRole('heading', { name: 'Mi perfil de medición' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Autorización para almacenar tus mediciones' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Revocar autorización' })).not.toBeInTheDocument();
    expect(screen.queryByRole('form', { name: /Iniciar sesión de medición/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Estado')).not.toBeInTheDocument(); // sin los filtros del historial completo
  });

  it('sin ninguna medición guardada no muestra el aviso de pruebas', async () => {
    routes({ 'GET /measurements/profile': jsonResponse(200, OWN_PROFILE) });
    renderAt('/app/mediciones');
    expect(await screen.findByText('Todavía no guardaste ninguna medición.')).toBeInTheDocument();
    expect(screen.queryByText(/Todavía no hay mediciones experimentales/)).not.toBeInTheDocument();
    expect(screen.queryByText(/mediciones de prueba disponibles/)).not.toBeInTheDocument();
  });

  it('muestra las pruebas DEMO entre las mediciones guardadas sin hacer pensar que nunca se midió', async () => {
    const demoItem = { idMedicion: 'm-demo', fechaHoraInicio: '2026-10-08T09:00:00', fechaHoraFin: '2026-10-08T09:00:12', modoMedicion: 'OXIMETRIA',
      estadoMedicion: 'COMPLETADA', condicionComida: 'AYUNO', edadAlMomento: null, glucosaEstimada: null, spo2: '99.65', frecuenciaCardiaca: 76,
      calidadSenal: null, observacion: null, dispositivo: 'ARD-001', origenGlucosa: 'DEMO', glucosaDispositivo: '114.00', indiceOptico: '2.41', esDemo: true };
    routes({
      'GET /measurements/profile': jsonResponse(200, OWN_PROFILE),
      'GET /measurements/dashboard': jsonResponse(200, { ...DASHBOARD_EMPTY, ultimaGuardada: demoItem, recientes: [demoItem], pruebasDemo: 1 }),
    });
    renderAt('/app/mediciones');
    const last = within(await screen.findByRole('region', { name: 'Última medición registrada' }));
    expect(last.getByText('DEMO')).toBeInTheDocument(); // la identificación DEMO queda en el distintivo de la tarjeta
    expect(last.getByText('Glucosa DEMO (simulada)')).toBeInTheDocument(); // la línea de valores ya no se repite en la tarjeta
    expect(last.getByText(/no se cuentan como indicadores experimentales/)).toBeInTheDocument();
    expect(last.getByRole('link', { name: /Ver detalle/ })).toHaveAttribute('href', '/app/mediciones/m-demo');
    expect(screen.queryByText(/Todavía no hay mediciones experimentales/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Tenés mediciones de prueba disponibles/)).not.toBeInTheDocument();
    const recent = within(screen.getByRole('table', { name: 'Mediciones recientes' }));
    expect(recent.getByText('DEMO')).toBeInTheDocument();
    expect(recent.getByText('114 mg/dL')).toBeInTheDocument();
    // Sin valores experimentales, los últimos valores salen de la última prueba y quedan identificados como DEMO.
    expect(within(screen.getByRole('list', { name: 'Resumen personal' })).getByText('Última frecuencia cardíaca').closest('li'))
      .toHaveTextContent(/76 lpm.*DEMO/);
    expect(screen.queryByText('Todavía no hay mediciones recientes.')).not.toBeInTheDocument();
  });

  it('sin ninguna medición guardada no muestra el aviso de pruebas', async () => {
    routes({ 'GET /measurements/profile': jsonResponse(200, OWN_PROFILE) });
    renderAt('/app/mediciones');
    expect(await screen.findByText('Todavía no guardaste ninguna medición.')).toBeInTheDocument();
    expect(screen.queryByText(/Todavía no hay mediciones experimentales/)).not.toBeInTheDocument();
    expect(screen.queryByText(/mediciones de prueba disponibles/)).not.toBeInTheDocument();
  });
});

describe('Mediciones: historial completo', () => {
  it('exporta las mediciones seleccionadas o todas (con los filtros) en el formato elegido', async () => {
    const item = {
      idMedicion: 'm-exp', fechaHoraInicio: '2026-10-08T09:00:00', fechaHoraFin: '2026-10-08T09:00:12', modoMedicion: 'OXIMETRIA',
      estadoMedicion: 'COMPLETADA', condicionComida: 'AYUNO', edadAlMomento: 36, glucosaEstimada: null, spo2: '98.00', frecuenciaCardiaca: 70,
      calidadSenal: null, observacion: null, dispositivo: 'ARD-001', origenGlucosa: null, glucosaDispositivo: null, indiceOptico: null, esDemo: false,
    };
    URL.createObjectURL = vi.fn(() => 'blob:mediciones');
    URL.revokeObjectURL = vi.fn();
    const downloadClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {}); // no navega: solo se pide la descarga
    const { calls } = routes({
      'GET /measurements/profile': jsonResponse(200, OWN_PROFILE),
      'GET /measurements': () => jsonResponse(200, { items: [item], total: 1, pagina: 1, tamanioPagina: 10 }),
      'GET /measurements/statistics': () => jsonResponse(200, NO_STATS),
      'POST /measurements/export': () => new Response('contenido', {
        status: 200, headers: { 'Content-Disposition': 'attachment; filename="mis-mediciones-test.csv"' },
      }),
    });
    const user = userEvent.setup();
    renderAt('/app/mediciones/historial');
    await screen.findByRole('table', { name: 'Mediciones' });
    await user.click(screen.getByRole('button', { name: 'Exportar' }));
    expect(screen.getByRole('button', { name: /Exportar seleccionadas \(0\)/ })).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: /Seleccionar la medición del/ })); // cierra el menú
    await user.click(screen.getByRole('button', { name: 'Exportar' }));
    await user.click(screen.getByRole('radio', { name: 'CSV (.csv)' }));
    await user.click(screen.getByRole('button', { name: /Exportar seleccionadas \(1\)/ }));
    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalled());
    const exports = () => calls.filter((call) => call.key === 'POST /measurements/export');
    expect(exports()[0].body).toEqual({ alcance: 'SELECCION', idsMedicion: ['m-exp'] });
    expect(new URL(exports()[0].url).searchParams.get('formato')).toBe('csv');
    await user.click(screen.getByRole('button', { name: 'Exportar' }));
    await user.click(screen.getByRole('radio', { name: 'PDF (.pdf)' }));
    await user.click(screen.getByRole('button', { name: /Exportar todas \(1\)/ }));
    await waitFor(() => expect(exports()).toHaveLength(2));
    expect(exports()[1].body).toEqual({ alcance: 'TODOS', orden: 'desc' });
    expect(new URL(exports()[1].url).searchParams.get('formato')).toBe('pdf');
    expect(downloadClick).toHaveBeenCalledTimes(2);
    downloadClick.mockRestore();
  });

  it('pide al backend los filtros elegidos', async () => {
    const { calls } = routes({
      'GET /measurements/profile': jsonResponse(200, OWN_PROFILE),
      'GET /measurements': () => jsonResponse(200, EMPTY),
      'GET /measurements/statistics': () => jsonResponse(200, NO_STATS),
    });
    const user = userEvent.setup();
    renderAt('/app/mediciones/historial');
    await screen.findByText('Todavía no hiciste ninguna medición.');
    expect(screen.getByRole('link', { name: /Mis mediciones/ })).toHaveAttribute('href', '/app/mediciones'); // regreso claro
    expect(screen.queryByLabelText('Estado')).not.toBeInTheDocument(); // sólo Desde, Hasta, Modo y Orden
    expect(screen.queryByLabelText('Origen de los datos')).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Modo'), 'GLUCOSA_EXPERIMENTAL');
    await user.selectOptions(screen.getByLabelText('Condición de comida'), 'AYUNO');
    await user.selectOptions(screen.getByLabelText('Orden'), 'asc');
    await user.type(screen.getByLabelText('Desde'), '2026-10-01');
    await waitFor(() => {
      const last = new URL(calls.filter((call) => call.key === 'GET /measurements').at(-1).url);
      expect(Object.fromEntries(last.searchParams)).toMatchObject({
        modo: 'GLUCOSA_EXPERIMENTAL', condicion: 'AYUNO', orden: 'asc', desde: '2026-10-01', pagina: '1',
      });
    }, { timeout: 5000 });
    expect(await screen.findByText('No hay mediciones que coincidan con los filtros.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Limpiar filtros/ }));
    expect(screen.getByLabelText('Modo')).toHaveValue('');
    expect(screen.getByLabelText('Condición de comida')).toHaveValue('');
  });

  it('una respuesta lenta de un filtro anterior no pisa la del filtro actual (condición de carrera)', async () => {
    const base = { idMedicion: 'm-x', fechaHoraInicio: '2026-10-08T09:00:00', fechaHoraFin: '2026-10-08T09:00:12', modoMedicion: 'OXIMETRIA',
      condicionComida: 'AYUNO', edadAlMomento: 36, glucosaEstimada: null, spo2: '98.00', frecuenciaCardiaca: 70, calidadSenal: null, observacion: null,
      dispositivo: 'ARD-001', origenGlucosa: null, glucosaDispositivo: null, indiceOptico: null, esDemo: false };
    const all = { items: [{ ...base, idMedicion: 'm-todas', estadoMedicion: 'COMPLETADA', frecuenciaCardiaca: 71 }], total: 1, pagina: 1, tamanioPagina: 10 };
    const cancelled = { items: [{ ...base, idMedicion: 'm-cancelada', estadoMedicion: 'CANCELADA', frecuenciaCardiaca: 72 }], total: 1, pagina: 1, tamanioPagina: 10 };
    let release;
    const slow = new Promise((resolve) => { release = resolve; });
    let history = 0;
    routes({
      'GET /measurements/profile': jsonResponse(200, OWN_PROFILE),
      'GET /measurements': (options, url) => {
        history += 1;
        const modo = new URL(url).searchParams.get('modo');
        if (modo === 'OXIMETRIA') return slow.then(() => jsonResponse(200, all)); // la consulta ANTERIOR llega tarde
        return jsonResponse(200, modo === 'GLUCOSA_EXPERIMENTAL' ? cancelled : all);
      },
      'GET /measurements/statistics': () => jsonResponse(200, NO_STATS),
    });
    const user = userEvent.setup();
    renderAt('/app/mediciones/historial');
    await screen.findByRole('table', { name: 'Mediciones' });
    await user.selectOptions(screen.getByLabelText('Modo'), 'OXIMETRIA');             // consulta lenta
    await user.selectOptions(screen.getByLabelText('Modo'), 'GLUCOSA_EXPERIMENTAL');  // consulta nueva, rápida
    await waitFor(() => expect(screen.getByRole('link', { name: /Ver detalle/ })).toHaveAttribute('href', '/app/mediciones/m-cancelada'));
    release();                                                                  // llega tarde la respuesta de COMPLETADA
    await new Promise((resolve) => { setTimeout(resolve, 100); });
    expect(screen.getByRole('link', { name: /Ver detalle/ })).toHaveAttribute('href', '/app/mediciones/m-cancelada'); // no la pisa
    expect(history).toBeGreaterThanOrEqual(3);
  });

  it('cada medición es una fila de la tabla con su estado, valores y un «Ver detalle» separado de la eliminación de pruebas', async () => {
    const item = { idMedicion: 'm-5', fechaHoraInicio: '2026-10-08T09:00:00', fechaHoraFin: '2026-10-08T09:00:12', modoMedicion: 'OXIMETRIA',
      estadoMedicion: 'COMPLETADA', condicionComida: 'AYUNO', edadAlMomento: 36, glucosaEstimada: null, spo2: '98.00', frecuenciaCardiaca: 70,
      calidadSenal: null, observacion: null, dispositivo: 'ARD-001', origenGlucosa: 'EXPERIMENTAL', glucosaDispositivo: '101.00', indiceOptico: '2.1', esDemo: false };
    const demo = { ...item, idMedicion: 'm-6', origenGlucosa: 'DEMO', glucosaDispositivo: '114.00', esDemo: true };
    routes({
      'GET /measurements/profile': jsonResponse(200, OWN_PROFILE),
      'GET /measurements': jsonResponse(200, { items: [item, demo], total: 2, pagina: 1, tamanioPagina: 10 }),
      'GET /measurements/statistics': jsonResponse(200, NO_STATS),
    });
    renderAt('/app/mediciones/historial');
    const rows = within(await screen.findByRole('table', { name: 'Mediciones' })).getAllByRole('row').slice(1); // sin el encabezado
    expect(within(rows[0]).getByText('101 mg/dL')).toBeInTheDocument();
    expect(rows[0]).toHaveTextContent('Completada');
    expect(within(rows[0]).getByRole('link', { name: /Ver detalle/ })).toHaveAttribute('href', '/app/mediciones/m-5');
    expect(within(rows[1]).getByRole('link', { name: /Ver detalle/ })).toHaveAttribute('href', '/app/mediciones/m-6');
    expect(within(rows[1]).getByText('DEMO')).toBeInTheDocument();
    // La eliminación de pruebas es otra acción, fuera de las tarjetas.
    expect(within(rows[1]).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Eliminar mis datos de prueba/ })).toBeInTheDocument();
  });

});

describe('Detalle y estados de una medición', () => {
  function open(measurement, extra = {}) {
    return routes({ [`GET /measurements/${MEASUREMENT_ID}`]: jsonResponse(200, measurement), ...extra });
  }

  it('una medición completada muestra datos generales y resultados, sin sección de contexto', async () => {
    open(detail({
      estadoMedicion: 'COMPLETADA', fechaHoraFin: '2026-10-08T09:01:00', duracionMs: 60000, spo2: '97.50',
      frecuenciaCardiaca: 72, calidadSenal: '0.900', versionAlgoritmo: 'oxi-1', cantidadMuestras: 120, puedeOperar: false,
    }));
    renderAt(`/app/mediciones/${MEASUREMENT_ID}`);
    const results = within(await screen.findByLabelText('Resultados'));
    expect(results.getByText('97,5 %')).toBeInTheDocument();
    expect(results.getByText('72 lpm')).toBeInTheDocument();
    expect(results.queryByText('Glucosa estimada (experimental)')).not.toBeInTheDocument();
    expect(within(screen.getByLabelText('Datos generales de la medición')).queryByText(/OXI-001/)).not.toBeInTheDocument(); // el dispositivo no se muestra al cliente
    expect(screen.queryByRole('heading', { name: 'Contexto de la medición' })).not.toBeInTheDocument(); // sin sección de contexto
    expect(screen.queryByRole('button', { name: /Cancelar medición/ })).not.toBeInTheDocument();
  });

  it('el detalle propio muestra nombre, apellido, correo, fecha de nacimiento, comida y género informados', async () => {
    open(detail({ estadoMedicion: 'COMPLETADA', condicionComida: 'AYUNO', spo2: '97.50', frecuenciaCardiaca: 72, puedeOperar: false }), {
      'GET /measurements/profile': jsonResponse(200, OWN_PROFILE),
    });
    renderAt(`/app/mediciones/${MEASUREMENT_ID}`);
    const personal = within(await screen.findByLabelText('Datos personales'));
    expect(personal.getByText('Victoria')).toBeInTheDocument();
    expect(personal.getByText('Cortés')).toBeInTheDocument();
    expect(personal.getByText('victoria@example.com')).toBeInTheDocument();
    expect(personal.getByText('17/05/1990')).toBeInTheDocument();
    expect(personal.getByText('En ayunas')).toBeInTheDocument();
    expect(personal.getByText('Femenino')).toBeInTheDocument();
  });

  it('el detalle propio omite fecha de nacimiento, comida y género cuando no están informados', async () => {
    open(detail({ estadoMedicion: 'COMPLETADA', condicionComida: 'NO_INFORMADA', spo2: '97.50', frecuenciaCardiaca: 72, puedeOperar: false }), {
      'GET /measurements/profile': jsonResponse(200, { ...OWN_PROFILE, apellido: null, fechaNacimiento: null, sexoModelo: null }),
    });
    renderAt(`/app/mediciones/${MEASUREMENT_ID}`);
    const personal = within(await screen.findByLabelText('Datos personales'));
    expect(personal.getByText('No informado')).toBeInTheDocument(); // el apellido
    expect(personal.queryByText('Fecha de nacimiento')).not.toBeInTheDocument();
    expect(personal.queryByText('Comida')).not.toBeInTheDocument();
    expect(personal.queryByText('Género')).not.toBeInTheDocument();
  });

  it('el detalle ocupa la pantalla con tarjetas grandes, identifica la glucosa DEMO como sintética y permite volver', async () => {
    open(detail({
      estadoMedicion: 'COMPLETADA', fechaHoraFin: '2026-10-08T09:00:12', duracionMs: 12000, spo2: '99.65', frecuenciaCardiaca: 76,
      versionAlgoritmo: 'firmware-v1', origenGlucosa: 'DEMO', glucosaDispositivo: '114.00', unidadGlucosa: 'mg/dL', indiceOptico: '2.41492',
      lecturasEstabilizadas: 8, esDemo: true, puedeEliminar: false, puedeOperar: false, edadAlMomento: null, sexoModelo: null,
      minutosDesdeUltimaComida: 95, fechaHoraUltimaComida: '2026-10-08T07:25:00', observacion: 'Después del desayuno',
    }));
    renderAt(`/app/mediciones/${MEASUREMENT_ID}`);
    expect(await screen.findByRole('heading', { name: 'Detalle de medición' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Volver al historial/ })).toHaveAttribute('href', '/app/mediciones/historial');
    expect(screen.getByRole('link', { name: 'Volver a mi dashboard' })).toHaveAttribute('href', '/app/mediciones');
    const overview = within(await screen.findByLabelText('Datos generales de la medición'));
    expect(overview.getByText('Sin género ni edad')).toBeInTheDocument(); // el perfil muestra género y edad, no «Mi perfil»
    expect(overview.queryByText(/OXI-001/)).not.toBeInTheDocument(); // el dispositivo no se muestra al cliente
    const results = within(screen.getByLabelText('Resultados'));
    expect(results.getByText('76 lpm')).toBeInTheDocument();
    expect(results.getByText('99,7 %')).toBeInTheDocument();
    expect(results.getByText(/Glucosa \(valor DEMO, sintético\)/)).toBeInTheDocument();
    expect(results.getByText(/no es una glucemia real/)).toBeInTheDocument();
    expect(screen.queryByText(/evolución temporal/)).not.toBeInTheDocument(); // el texto de la mediana ya no se muestra
    expect(screen.queryByLabelText('Contexto de la medición')).not.toBeInTheDocument();
  });

  it('la cuenta individual puede enviarse el resultado por correo con un botón', async () => {
    const { calls } = open(detail({ estadoMedicion: 'COMPLETADA', spo2: '97.50', puedeOperar: false, envioResultado: 'CUENTA_PROPIA' }), {
      [`POST /measurements/${MEASUREMENT_ID}/send-result`]: jsonResponse(200, { estadoEnvio: 'ENVIADO', correoEnmascarado: 'v***@example.com', mensaje: 'Salió el resultado por correo electrónico.' }),
    });
    renderAt(`/app/mediciones/${MEASUREMENT_ID}`);
    await userEvent.click(await screen.findByRole('button', { name: /Enviar resultado por correo/ })); // un solo toque: envía directo
    expect(await screen.findByText(/Salió el resultado por correo electrónico/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Enviarme el resultado por correo/ })).not.toBeInTheDocument();
    expect(calls.find((call) => call.key.endsWith('/send-result')).body).toEqual({});
  });

  it('la cuenta individual exporta una medición específica en el formato elegido', async () => {
    const { calls } = open(detail({ estadoMedicion: 'COMPLETADA', spo2: '97.50', puedeOperar: false, envioResultado: null }), {
      'POST /measurements/export': () => new Response('contenido', {
        status: 200, headers: { 'Content-Disposition': 'attachment; filename="mis-mediciones-test.pdf"' },
      }),
    });
    renderAt(`/app/mediciones/${MEASUREMENT_ID}`);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Exportar medición' }));
    await user.click(screen.getByRole('radio', { name: 'PDF (.pdf)' })); // elegir el formato descarga directamente
    await waitFor(() => expect(calls.filter((call) => call.key === 'POST /measurements/export')).toHaveLength(1));
    const exported = calls.find((call) => call.key === 'POST /measurements/export');
    expect(exported.body).toEqual({ alcance: 'SELECCION', idsMedicion: [MEASUREMENT_ID] });
    expect(new URL(exported.url).searchParams.get('formato')).toBe('pdf');
  });

  it('para un paciente se pide el correo y la autorización antes de enviar', async () => {
    const { calls } = open(detail({ estadoMedicion: 'COMPLETADA', spo2: '97.50', puedeOperar: false, envioResultado: 'PACIENTE' }), {
      [`POST /measurements/${MEASUREMENT_ID}/send-result`]: jsonResponse(200, { estadoEnvio: 'ENVIADO', correoEnmascarado: 'r***@example.com', mensaje: 'Salió el resultado por correo electrónico.' }),
    });
    renderAt(`/app/mediciones/${MEASUREMENT_ID}`);
    await userEvent.click(await screen.findByRole('button', { name: /Enviar resultado por correo/ }));
    const send = await screen.findByRole('button', { name: /Enviar resultado al paciente/ });
    await userEvent.click(send);
    expect(await screen.findByText(/confirmá que autorizó/)).toBeInTheDocument();
    expect(calls.some((call) => call.key.endsWith('/send-result'))).toBe(false);
    await userEvent.type(screen.getByLabelText('Correo del paciente'), 'rosa@example.com');
    await userEvent.click(screen.getByLabelText(/El paciente autorizó/));
    await userEvent.click(send);
    expect(await screen.findByText(/Salió el resultado/)).toBeInTheDocument();
    expect(calls.find((call) => call.key.endsWith('/send-result')).body).toEqual({ correoDestino: 'rosa@example.com', pacienteAutoriza: true });
  });

  it('el envío del resultado sale en segundo plano: la página sigue disponible y avisa cuando termina', async () => {
    const completed = detail({ estadoMedicion: 'COMPLETADA', spo2: '97.50', puedeOperar: false, envioResultado: 'CUENTA_PROPIA' });
    let estado = null;
    routes({
      [`GET /measurements/${MEASUREMENT_ID}`]: () => jsonResponse(200, { ...completed, envioResultadoEstado: estado }),
      [`POST /measurements/${MEASUREMENT_ID}/send-result`]: () => {
        estado = 'PENDIENTE';
        setTimeout(() => { estado = 'ENVIADO'; }, 2000); // el correo sale después: la respuesta ya volvió
        return jsonResponse(200, { estadoEnvio: 'PENDIENTE', correoEnmascarado: 'v***@example.com', mensaje: 'Enviando el resultado.' });
      },
    });
    renderAt(`/app/mediciones/${MEASUREMENT_ID}`);
    await userEvent.click(await screen.findByRole('button', { name: /Enviar resultado por correo/ }));
    expect(await screen.findByText(/Enviando el resultado por correo electrónico/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Enviar resultado por correo/ })).toBeEnabled(); // no bloquea la pantalla
    expect(await screen.findByText(/Salió el resultado por correo electrónico/, {}, { timeout: 6000 })).toBeInTheDocument();
    expect(screen.queryByText(/Enviando el resultado por correo electrónico/)).not.toBeInTheDocument();
  }, 15000);

  it('sin permiso de envío no se ofrece el botón', async () => {
    open(detail({ estadoMedicion: 'COMPLETADA', spo2: '97.50', puedeOperar: false, envioResultado: null }));
    renderAt(`/app/mediciones/${MEASUREMENT_ID}`);
    await screen.findByLabelText('Resultados');
    expect(screen.queryByRole('button', { name: /resultado/i })).not.toBeInTheDocument();
  });

  it('una medición inválida no se presenta como resultado', async () => {
    open(detail({ estadoMedicion: 'INVALIDA', fechaHoraFin: '2026-10-08T09:01:00', observacion: 'El procesamiento no entregó SpO₂ y frecuencia cardíaca.', puedeOperar: false }));
    renderAt(`/app/mediciones/${MEASUREMENT_ID}`);
    expect(await screen.findByText(/La medición no es válida y no se usa como resultado/)).toBeInTheDocument();
    expect(screen.getByText(/no entregó SpO₂/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Resultados')).not.toBeInTheDocument();
  });

  it('el detalle omite «Última comida» cuando no se informó: «Después de comer» ya alcanza', async () => {
    open(detail({ modoMedicion: 'GLUCOSA_EXPERIMENTAL', estadoMedicion: 'INVALIDA', fechaHoraFin: '2026-10-08T09:00:12', condicionComida: 'POSTPRANDIAL', fechaHoraUltimaComida: null,
      observacion: 'Estimación de glucosa no disponible por falta de información: no se indicó la hora de la última comida.', puedeOperar: false }));
    renderAt(`/app/mediciones/${MEASUREMENT_ID}`);
    const overview = within(await screen.findByLabelText('Datos generales de la medición'));
    expect(overview.queryByText('Última comida')).not.toBeInTheDocument();
    expect(overview.getByText('Alimentación').closest('div')).toHaveTextContent('Después de comer');
  });

  it('glucosa inválida por falta de algoritmo no muestra ningún valor estimado', async () => {
    open(detail({
      modoMedicion: 'GLUCOSA_EXPERIMENTAL', estadoMedicion: 'INVALIDA', puedeOperar: false,
      observacion: 'El algoritmo de estimación de glucosa todavía no está disponible: no se generó ningún valor.',
      matriz: { idMatriz: 'mx', nombre: 'Matriz experimental', version: 'v1' },
    }));
    renderAt(`/app/mediciones/${MEASUREMENT_ID}`);
    expect(await screen.findByText(/no se generó ningún valor/)).toBeInTheDocument();
    expect(screen.queryByText(/Glucosa estimada \(experimental\)/)).not.toBeInTheDocument();
    expect(screen.getByText(/Matriz experimental, versión v1/)).toBeInTheDocument();
  });

  it('cancela una medición en curso con confirmación', async () => {
    const { calls } = open(detail(), {
      [`POST /measurements/${MEASUREMENT_ID}/cancel`]: jsonResponse(200, detail({ estadoMedicion: 'CANCELADA', fechaHoraFin: '2026-10-08T09:00:30' })),
    });
    const user = userEvent.setup();
    renderAt(`/app/mediciones/${MEASUREMENT_ID}`);
    await user.click(await screen.findByRole('button', { name: /Cancelar medición/ }));
    expect(calls.some((call) => call.key.endsWith('/cancel'))).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Confirmar cancelación' }));
    expect(await screen.findByText(/La medición se canceló: no tiene resultados/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Cancelar medición/ })).not.toBeInTheDocument();
  });

  it('una medición que no es de la cuenta se informa sin datos', async () => {
    routes({ [`GET /measurements/${MEASUREMENT_ID}`]: jsonResponse(404, { codigo: 'MEDICION_NO_ENCONTRADA', detail: 'No encontramos esa medición.' }) });
    renderAt(`/app/mediciones/${MEASUREMENT_ID}`);
    expect(await screen.findByText('No encontramos esa medición.')).toBeInTheDocument();
  });

  it('registra la referencia capilar solo sobre una glucosa completada y la muestra separada', async () => {
    const completed = detail({
      modoMedicion: 'GLUCOSA_EXPERIMENTAL', estadoMedicion: 'COMPLETADA', glucosaEstimada: '92.40', versionAlgoritmo: 'g-1',
      fechaHoraFin: '2026-10-08T09:01:00', puedeOperar: true,
    });
    const reference = {
      idMedicionReferencia: 'r-1', idMedicion: MEASUREMENT_ID, glucosaReferencia: '101.00',
      fechaHoraReferencia: '2026-10-08T09:05:00', marcaGlucometro: 'OneTouch', modeloGlucometro: null, observacion: null,
    };
    const { calls } = open(completed, {
      [`POST /measurements/${MEASUREMENT_ID}/capillary-reference`]: jsonResponse(201, { ...completed, referenciaCapilar: reference }),
    });
    const user = userEvent.setup();
    renderAt(`/app/mediciones/${MEASUREMENT_ID}`);
    const form = await screen.findByRole('form', { name: 'Registrar referencia capilar' });
    expect(screen.getByText('92,4 mg/dL')).toBeInTheDocument(); // estimada, aparte de la referencia
    await user.click(within(form).getByRole('button', { name: 'Registrar referencia' }));
    expect(screen.getByText(/Ingresá el valor medido con el glucómetro/)).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Entendido' }).at(-1)); // el error se muestra en una ventana: se cierra antes de seguir
    await user.type(within(form).getByLabelText('Glucosa capilar (mg/dL)'), '101');
    await user.type(within(form).getByLabelText('Fecha y hora de la referencia'), '2026-10-08T09:05');
    await user.type(within(form).getByLabelText('Marca del glucómetro (opcional)'), 'OneTouch');
    await user.click(within(form).getByRole('button', { name: 'Registrar referencia' }));
    expect(await screen.findByLabelText('Referencia capilar')).toHaveTextContent('101 mg/dL');
    expect(calls.find((call) => call.key.endsWith('/capillary-reference')).body).toEqual({
      glucosaReferencia: '101', fechaHoraReferencia: '2026-10-08T09:05:00', marcaGlucometro: 'OneTouch',
    });
    expect(screen.getByText('92,4 mg/dL')).toBeInTheDocument(); // la estimación no cambió
  });
});

describe('Pacientes institucionales', () => {
  const INSTITUTIONAL = { ...ACCOUNT, usuario: { ...ACCOUNT.usuario, tipoCuenta: 'USUARIO_INSTITUCIONAL' } };
  const ID = '9a000000-0000-4000-8000-000000000001';
  const BASE = `/institutions/${ID}`;
  const OPERADOR = ['CONSULTAR_INSTITUCION', 'CONSULTAR_PACIENTES', 'GESTIONAR_PACIENTES'];
  const institution = (rol = 'OPERADOR') => ({
    idInstitucion: ID, nombre: 'Centro Médico San José', tipoInstitucion: 'CLINICA', estado: 'ACTIVA', rolInstitucion: rol,
    estadoRelacion: 'ACTIVO', permisos: OPERADOR, tipoIdentificadorLegal: 'CUIT', identificadorLegal: '30712345671',
    descripcion: null, fechaCreacion: '2026-10-01T10:00:00', fechaActualizacion: '2026-10-01T10:00:00',
    propietario: { nombre: 'Victoria', apellido: 'Cortés' }, cantidadModeradores: 0, cantidadOperadores: 1, cantidadPacientes: 1,
  });
  const patient = (overrides = {}) => ({
    idPerfilMedicion: 'p-1', identificadorPseudonimo: 'PAC-ABC123', nombre: 'Juan', apellido: 'Pérez', dni: null,
    fechaNacimiento: '1980-01-02', edad: 46, sexoModelo: 'MASCULINO', estado: 'ACTIVO', fechaCreacion: '2026-10-03T09:00:00',
    fechaUltimaMedicion: null, fechaExpiracionDatosPersonales: null,
    responsable: { idInstitucionUsuario: 'op-1', nombre: 'Ana', apellido: 'Paz', activo: true }, puedeModificar: true, esMio: true, medicionesAutorizadas: true,
    ...overrides,
  });

  // El flujo de medición institucional (datos del paciente, configuración, señal y guardado) se prueba en institutions/patients/PatientMeasure.test.jsx.

  it('quien no es el responsable no puede iniciar mediciones', async () => {
    const { calls } = mockApi({
      'GET /auth/me': jsonResponse(200, INSTITUTIONAL),
      [`GET ${BASE}`]: jsonResponse(200, institution()),
      [`GET ${BASE}/patients/p-1`]: jsonResponse(200, patient({ puedeModificar: false })),
    });
    renderAt(`/app/instituciones/${ID}/pacientes/p-1/medir`);
    expect(await screen.findByText(/Solo el operador responsable del paciente puede iniciar mediciones/)).toBeInTheDocument();
    expect(calls.some((call) => call.key.startsWith('GET /measurements'))).toBe(false);
  });

  it('el detalle del paciente ofrece «Nueva medición» al responsable y el historial enlaza al detalle', async () => {
    mockApi({
      'GET /auth/me': jsonResponse(200, INSTITUTIONAL),
      [`GET ${BASE}`]: jsonResponse(200, institution()),
      [`GET ${BASE}/patients/p-1`]: jsonResponse(200, patient()),
      [`GET ${BASE}/patients/assignable-operators`]: jsonResponse(200, []),
      [`GET ${BASE}/patients/p-1/measurements`]: jsonResponse(200, {
        items: [{ idMedicion: 'm-7', fechaHoraInicio: '2026-10-07T08:30:00', fechaHoraFin: null, modoMedicion: 'OXIMETRIA',
          estadoMedicion: 'CANCELADA', condicionComida: 'AYUNO', edadAlMomento: 46, glucosaEstimada: null, spo2: null,
          frecuenciaCardiaca: null, calidadSenal: null, observacion: null, dispositivo: 'OXI-001' }],
        total: 1, pagina: 1, tamanioPagina: 10,
      }),
      [`GET ${BASE}/patients/p-1/measurements/evolution`]: jsonResponse(200, { puntos: [], truncado: false, desde: null, hasta: null, estadisticas: { experimental: null, demo: null }, resumen: null }),
    });
    renderAt(`/app/instituciones/${ID}/pacientes/p-1`);
    expect(await screen.findByRole('link', { name: /Nueva medición/ })).toHaveAttribute('href', `/app/instituciones/${ID}/pacientes/p-1/medir`);
    const row = within(await screen.findByRole('table', { name: 'Mediciones' })).getAllByRole('row')[1];
    expect(row).toHaveTextContent('Sin resultado válido.'); // una cancelada no se muestra como resultado
    expect(within(row).getByRole('link')).toHaveAttribute('href', `/app/instituciones/${ID}/pacientes/p-1/mediciones/m-7`);
  });
});


describe('Autorización para almacenar mediciones experimentales', () => {
  function pending(extra = {}) {
    return routes({
      'GET /measurements/profile': jsonResponse(200, OWN_PROFILE),
      'GET /measurements': jsonResponse(200, EMPTY),
      'GET /measurements/devices': jsonResponse(200, []),
      'GET /auth/consents': jsonResponse(200, CONSENTS_PENDING),
      ...extra,
    });
  }

  it('vive en Mi perfil: explica la finalidad y permite rechazar', async () => {
    const { calls } = pending();
    const user = userEvent.setup();
    renderAt('/app/perfil');
    expect(await screen.findByRole('heading', { name: 'Autorización para almacenar tus mediciones' })).toBeInTheDocument();
    expect(screen.getByText(/exclusivamente académica y experimental/)).toBeInTheDocument();
    expect(screen.getByText(/No forman parte de\s+una historia clínica/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'No autorizo' }));
    expect(screen.getByText(/No autorizaste el almacenamiento: no se recolectará ninguna medición/)).toBeInTheDocument();
    expect(calls.some((call) => call.key === 'PUT /auth/consents/datos-experimentales')).toBe(false);
  });

  it('sin autorización «Nueva medición» no ofrece medir y remite a Mi perfil', async () => {
    pending();
    renderAt('/app/mediciones/nueva');
    expect(await screen.findByText(/necesitamos tu autorización para almacenar mediciones experimentales/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mi perfil' })).toHaveAttribute('href', '/app/perfil');
    expect(screen.queryByRole('button', { name: 'Iniciar medición' })).not.toBeInTheDocument();
    expect(screen.getByRole('note', { name: 'Aviso de uso experimental' })).toBeInTheDocument();
  });

  it('autorizar la registra en el backend; revocar vuelve a pedirla y explica qué pasa con lo medido', async () => {
    const accepted = { ...CONSENTS_PENDING, DATOS_EXPERIMENTALES: { ...CONSENTS_PENDING.DATOS_EXPERIMENTALES, aceptado: true, estado: 'ACEPTADO' } };
    const { calls } = pending({
      'PUT /auth/consents/datos-experimentales': [jsonResponse(200, accepted), jsonResponse(200, CONSENTS_PENDING)],
    });
    const user = userEvent.setup();
    renderAt('/app/perfil');
    await user.click(await screen.findByRole('button', { name: 'Autorizo el almacenamiento' }));
    expect(calls.find((call) => call.key === 'PUT /auth/consents/datos-experimentales').body).toEqual({ acepta: true });
    expect(await screen.findByText(/no se iniciarán nuevas mediciones/)).toBeInTheDocument();
    expect(screen.getByText(/lo ya medido se conserva/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Revocar autorización' }));
    expect(await screen.findByRole('button', { name: 'Autorizo el almacenamiento' })).toBeInTheDocument();
    expect(calls.filter((call) => call.key === 'PUT /auth/consents/datos-experimentales').map((call) => call.body)).toEqual([
      { acepta: true }, { acepta: false },
    ]);
  });
});


describe('Información sobre tus mediciones y conservación', () => {
  it('es un apartado plegado que explica los seis estados, la conservación y mantiene el aviso experimental', async () => {
    routes({ 'GET /measurements/profile': jsonResponse(200, OWN_PROFILE) });
    const user = userEvent.setup();
    renderAt('/app/mediciones');
    const summary = await screen.findByText('Información sobre tus mediciones');
    const details = summary.closest('details');
    expect(details).not.toHaveAttribute('open'); // discreto: no sobrecarga el dashboard
    await user.click(summary);
    expect(details).toHaveAttribute('open');
    const table = within(details).getByRole('table');
    for (const [state, rule] of [['Pendiente', 'Temporal'], ['Adquiriendo', 'Temporal'], ['Procesando', 'Temporal'],
      ['Completada', 'Permanece en el historial'], ['Cancelada', 'Se oculta después de 30 minutos'], ['Inválida', 'Se oculta después de 30 minutos']]) {
      expect(within(table).getByRole('rowheader', { name: state }).closest('tr')).toHaveTextContent(rule);
    }
    expect(within(details).getByText(/Las mediciones completadas permanecen disponibles en tu historial\. Las mediciones canceladas, inválidas o interrumpidas se ocultan automáticamente después de 30 minutos\. El sistema conserva únicamente la información técnica necesaria para auditoría, sin identificar personalmente al usuario\./)).toBeInTheDocument();
    expect(within(details).getByRole('note', { name: 'Aviso de uso experimental' })).toBeInTheDocument();
  });

  it('una medición cancelada recién cerrada avisa hasta cuándo se ve y se vuelve a consultar sola', async () => {
    const cancelled = { idMedicion: 'm-c', fechaHoraInicio: '2026-10-08T09:00:00', fechaHoraFin: '2026-10-08T09:01:00', modoMedicion: 'OXIMETRIA',
      estadoMedicion: 'CANCELADA', condicionComida: 'AYUNO', edadAlMomento: null, glucosaEstimada: null, spo2: null, frecuenciaCardiaca: null,
      calidadSenal: null, observacion: null, dispositivo: 'ARD-001', visibleHasta: '2026-10-08T09:31:00' };
    routes({
      'GET /measurements/profile': jsonResponse(200, OWN_PROFILE),
      'GET /measurements': jsonResponse(200, { items: [cancelled], total: 1, pagina: 1, tamanioPagina: 10 }),
      'GET /measurements/statistics': jsonResponse(200, NO_STATS),
    });
    renderAt('/app/mediciones/historial');
    const row = within(await screen.findByRole('table', { name: 'Mediciones' })).getAllByRole('row')[1];
    expect(row).toHaveTextContent('Cancelada');
    expect(row).toHaveTextContent('Temporal: se oculta a las 09:31');
    expect(within(row).getByRole('link', { name: /Ver detalle/ })).toBeInTheDocument();
  });

  it('el detalle de una medición cancelada explica que es temporal', async () => {
    routes({
      [`GET /measurements/${MEASUREMENT_ID}`]: jsonResponse(200, detail({ estadoMedicion: 'CANCELADA', puedeOperar: false, visibleHasta: '2026-10-08T09:31:00' })),
    });
    renderAt(`/app/mediciones/${MEASUREMENT_ID}`);
    expect(await screen.findByText(/son temporales: esta se oculta de tu historial a las 09:31/)).toBeInTheDocument();
  });

  it('una medición oculta responde como inexistente (no se recupera por URL)', async () => {
    routes({ [`GET /measurements/${MEASUREMENT_ID}`]: jsonResponse(404, { codigo: 'MEDICION_NO_ENCONTRADA', detail: 'No se encontró la medición.' }) });
    renderAt(`/app/mediciones/${MEASUREMENT_ID}`);
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    expect(screen.queryByLabelText('Resultados')).not.toBeInTheDocument();
  });
});


describe('Detalle de glucosa experimental: matriz de referencia', () => {
  const rule = (extra) => ({ idRegla: `r-${extra.sexoModelo}`, codigo: extra.sexoModelo === 'FEMENINO' ? 'F1' : 'M1', edadDesde: 18, edadHasta: 80,
    condicionComida: 'AYUNO', minutosComidaMin: null, minutosComidaMax: null, ...extra });
  const female = rule({ sexoModelo: 'FEMENINO', glucosaMinReferencia: 70, glucosaMaxReferencia: 105 });
  const male = rule({ sexoModelo: 'MASCULINO', glucosaMinReferencia: 75, glucosaMaxReferencia: 115 });
  const reference = (extra = {}) => ({
    estado: 'REFERENCIA', matriz: { idMatriz: 'mx', nombre: 'Matriz experimental', version: '1', ambito: 'GLOBAL' }, valor: 108, unidad: 'mg/dL',
    origen: 'EXPERIMENTAL', esDemo: false, sexoInformado: false, edadInformada: true, sexoModelo: null, edad: 40, condicionComida: 'AYUNO',
    minutosDesdeUltimaComida: null, avisoSexo: 'El sexo no fue informado. Se muestran ambas referencias únicamente para consulta. Ninguna se asigna automáticamente a tu perfil ni se utiliza como resultado personalizado.',
    grupos: [
      { sexoModelo: 'FEMENINO', titulo: 'Referencia femenina', reglas: [female], reglaSeleccionada: female, posicion: 'POR_ENCIMA', aplicada: false, motivoSinSeleccion: null },
      { sexoModelo: 'MASCULINO', titulo: 'Referencia masculina', reglas: [male], reglaSeleccionada: male, posicion: 'DENTRO', aplicada: false, motivoSinSeleccion: null },
    ], ...extra,
  });
  const glucoseDetail = (ref, extra = {}) => detail({
    modoMedicion: 'GLUCOSA_EXPERIMENTAL', estadoMedicion: 'COMPLETADA', fechaHoraFin: '2026-10-08T09:01:00', duracionMs: 60000, spo2: '97.50',
    frecuenciaCardiaca: 72, origenGlucosa: 'EXPERIMENTAL', glucosaDispositivo: '108.00', unidadGlucosa: 'mg/dL', indiceOptico: '2.1', lecturasEstabilizadas: 8,
    puedeOperar: false, referenciaGlucosa: ref, ...extra,
  });

  it('muestra primero los resultados y debajo la matriz con las dos referencias por sexo cuando el sexo no se informó', async () => {
    routes({ [`GET /measurements/${MEASUREMENT_ID}`]: jsonResponse(200, glucoseDetail(reference())) });
    renderAt(`/app/mediciones/${MEASUREMENT_ID}`);
    const results = await screen.findByLabelText('Resultados');
    const panel = within(await screen.findByLabelText('Matriz de referencia de glucosa'));
    expect(results.compareDocumentPosition(panel.getByText('Matriz de referencia de glucosa')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(results).getAllByRole('listitem')[0]).toHaveTextContent('Glucosa experimental del dispositivo'); // la glucosa va primero
    expect(panel.queryByText(/Matriz experimental, versión 1/)).not.toBeInTheDocument(); // el nombre de la matriz ya no se repite en el panel
    expect(panel.queryByText('Global de GlucoLume')).not.toBeInTheDocument();
    // Los datos obtenidos ya no se muestran: solo la matriz con sus reglas.
    expect(panel.queryByRole('list', { name: 'Datos que se tienen en cuenta para las reglas' })).not.toBeInTheDocument();
    expect(panel.queryByText(/se consulta para comparar el resultado/)).not.toBeInTheDocument(); // la línea de referencia ya no se muestra
    expect(panel.getByText(/El sexo no fue informado\. Se muestran ambas referencias únicamente para consulta\. Ninguna se asigna automáticamente a tu perfil ni se utiliza como resultado personalizado\./)).toBeInTheDocument();
    // Botones para elegir qué referencia ver: una por vez.
    const user = userEvent.setup();
    expect(panel.getByRole('tab', { name: 'Referencia femenina' })).toHaveAttribute('aria-selected', 'true');
    const female = within(panel.getByRole('article', { name: 'Referencia femenina' }));
    expect(female.getByText('70–105 mg/dL')).toBeInTheDocument();
    expect(female.getByText('Por encima del intervalo configurado')).toBeInTheDocument();
    expect(female.getByRole('img', { name: /intervalo 70 a 105 mg\/dL/ })).toBeInTheDocument();
    expect(panel.queryByRole('article', { name: 'Referencia masculina' })).not.toBeInTheDocument();
    await user.click(panel.getByRole('tab', { name: 'Referencia masculina' }));
    const male = within(panel.getByRole('article', { name: 'Referencia masculina' }));
    expect(male.getByText('75–115 mg/dL')).toBeInTheDocument();
    expect(male.getByText('Dentro del intervalo configurado')).toBeInTheDocument();
    expect(panel.getAllByText(/no una clasificación clínica/).length).toBe(1);
    expect(panel.queryByText(/diabetes|hipoglucemia/i)).not.toBeInTheDocument();
  });

  it('sin edad no asigna un intervalo ficticio: lista las reglas disponibles con sus rangos', async () => {
    const noAge = reference({ edad: null, edadInformada: false, grupos: ['FEMENINO', 'MASCULINO'].map((sexo) => ({
      sexoModelo: sexo, titulo: sexo === 'FEMENINO' ? 'Referencia femenina' : 'Referencia masculina', reglas: [sexo === 'FEMENINO' ? female : male],
      reglaSeleccionada: null, posicion: null, aplicada: false,
      motivoSinSeleccion: 'La edad no fue informada: no puede seleccionarse una referencia personalizada. Se muestran las reglas disponibles con sus rangos de edad.',
    })) });
    routes({ [`GET /measurements/${MEASUREMENT_ID}`]: jsonResponse(200, glucoseDetail(noAge)) });
    renderAt(`/app/mediciones/${MEASUREMENT_ID}`);
    const panel = within(await screen.findByLabelText('Matriz de referencia de glucosa'));
    const femaleGroup = within(panel.getByRole('article', { name: 'Referencia femenina' }));
    expect(femaleGroup.getByText(/no puede seleccionarse una referencia personalizada/)).toBeInTheDocument();
    expect(femaleGroup.getByText('Estimado · orientativo')).toBeInTheDocument(); // una sola regla posible: se marca como orientativa
    expect(femaleGroup.getByRole('list', { name: /Reglas disponibles/ })).toHaveTextContent('Si la medición es en ayunas');
    expect(femaleGroup.getByText('18–80 años · 70–105 mg/dL')).toBeInTheDocument();
    expect(femaleGroup.queryByRole('status')).not.toBeInTheDocument(); // sin posición
    expect(panel.queryByText('No informada')).not.toBeInTheDocument(); // los datos obtenidos ya no se muestran
  });

  it('cada regla candidata muestra su propio semáforo frente al valor', async () => {
    const perRule = reference({ grupos: [{ sexoModelo: 'FEMENINO', titulo: 'Referencia femenina', reglas: [{ ...female, semaforo: 'VERDE' }, { ...male, semaforo: 'ROJO' }],
      reglaSeleccionada: null, posicion: null, aplicada: false,
      motivoSinSeleccion: 'La condición de alimentación no está determinada: se muestran las reglas disponibles sin elegir una.' }] });
    routes({ [`GET /measurements/${MEASUREMENT_ID}`]: jsonResponse(200, glucoseDetail(perRule)) });
    renderAt(`/app/mediciones/${MEASUREMENT_ID}`);
    const panel = within(await screen.findByLabelText('Matriz de referencia de glucosa'));
    const group = within(panel.getByRole('article', { name: 'Referencia femenina' }));
    expect(group.getByText('Referencias válidas')).toBeInTheDocument(); // dos referencias posibles: se muestran las dos, sin elegir una
    expect(group.getByText('Estimado · orientativo')).toBeInTheDocument(); // falta algún dato: son estimaciones, no una regla elegida
    const list = group.getByRole('list', { name: /Reglas disponibles/ });
    expect(list).toHaveTextContent('Está bien');
    expect(list).toHaveTextContent('Muy alto');
    expect(list.querySelectorAll('.semaforo-luz.is-on')).toHaveLength(2);
  });

  it('con el sexo informado muestra una sola referencia y destaca la regla aplicada', async () => {
    const applied = reference({ estado: 'APLICADA', sexoInformado: true, sexoModelo: 'FEMENINO', avisoSexo: null, grupos: [
      { sexoModelo: 'FEMENINO', titulo: 'Referencia femenina', reglas: [female], reglaSeleccionada: female, posicion: 'DENTRO', aplicada: true, motivoSinSeleccion: null }] });
    routes({ [`GET /measurements/${MEASUREMENT_ID}`]: jsonResponse(200, glucoseDetail(applied, { glucosaEstimada: '100.00' })) });
    renderAt(`/app/mediciones/${MEASUREMENT_ID}`);
    const panel = within(await screen.findByLabelText('Matriz de referencia de glucosa'));
    expect(panel.queryByText(/participó en el cálculo/)).not.toBeInTheDocument(); // el texto introductorio ya no se muestra
    expect(panel.getAllByRole('article')).toHaveLength(1);
    expect(panel.getByText('Regla aplicada')).toBeInTheDocument();
    expect(panel.queryByText(/El sexo no fue informado/)).not.toBeInTheDocument();
  });

  it('un valor DEMO se rotula como simulación y sin matriz dice que la referencia no está disponible', async () => {
    const demoRef = reference({ esDemo: true, origen: 'DEMO' });
    routes({ [`GET /measurements/${MEASUREMENT_ID}`]: jsonResponse(200, glucoseDetail(demoRef, { origenGlucosa: 'DEMO', esDemo: true })) });
    renderAt(`/app/mediciones/${MEASUREMENT_ID}`);
    const panel = within(await screen.findByLabelText('Matriz de referencia de glucosa'));
    expect(panel.queryByText(/El valor es DEMO: una simulación del firmware/)).not.toBeInTheDocument(); // el aviso DEMO ya no se repite en la matriz
    expect(panel.getAllByText(/Comparación ilustrativa con un valor DEMO/).length).toBe(1);
  });

  it('sin matriz muestra «Referencia no disponible» y la oximetría no muestra ninguna matriz', async () => {
    const none = { ...reference(), estado: 'SIN_MATRIZ', matriz: null, grupos: [], avisoSexo: null };
    routes({ [`GET /measurements/${MEASUREMENT_ID}`]: jsonResponse(200, glucoseDetail(none)) });
    renderAt(`/app/mediciones/${MEASUREMENT_ID}`);
    expect(await screen.findByText(/Referencia no disponible: no había una matriz vigente/)).toBeInTheDocument();
  });

  it('una medición de oximetría no muestra una matriz de glucosa aplicada artificialmente', async () => {
    routes({ [`GET /measurements/${MEASUREMENT_ID}`]: jsonResponse(200, detail({ estadoMedicion: 'COMPLETADA', spo2: '97.50', frecuenciaCardiaca: 72, puedeOperar: false })) });
    renderAt(`/app/mediciones/${MEASUREMENT_ID}`);
    await screen.findByLabelText('Resultados');
    expect(screen.queryByLabelText('Matriz de referencia de glucosa')).not.toBeInTheDocument();
  });
});


describe('Rango de edad de una regla de la matriz', () => {
  it('un límite vacío es «sin límite»: nunca se inventa un rango', () => {
    expect(ageText({ edadDesde: null, edadHasta: null })).toBe('Sin rango de edad (cualquier edad)');
    expect(ageText({ edadDesde: 65, edadHasta: null })).toBe('Desde 65 años');
    expect(ageText({ edadDesde: null, edadHasta: 17 })).toBe('Hasta 17 años');
    expect(ageText({ edadDesde: 18, edadHasta: 64 })).toBe('18–64 años');
  });
});
