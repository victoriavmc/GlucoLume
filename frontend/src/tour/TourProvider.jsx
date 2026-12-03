// Product Tour: estado del recorrido, arranque automático en el primer ingreso y acceso desde Ayuda (useTour().startTour).
// Reglas:
// - Cada paso abre su pantalla (ruta) y señala su enlace del menú (data-tour="menu:<ruta>"). Solo navega y lee: no pulsa
//   botones de acción ni cambia datos.
// - Arranca solo en la pantalla de inicio, cuando el recorrido no se completó todavía y no hay otra ventana abierta.
// - «Omitir» (o Escape) y «Finalizar» marcan el recorrido como visto para ese usuario. Desde Ayuda se puede repetir cuando se quiera.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { getMyInstitutions } from '../api/institutionsApi.js';
import { isTourCompleted, markTourCompleted } from './tourStorage.js';
import { recorridoDeSeccion, seccionParaRuta } from './sectionTours.js';
import { tourFor } from './tourSteps.js';
import { TourOverlay } from './TourOverlay.jsx';

const TourContext = createContext(null);

// Pantallas en las que puede arrancar solo: el primer ingreso aterriza en una de estas.
const HOME_PATHS = ['/', '/app', '/app/inicio', '/plataforma', '/plataforma/dashboard'];
const NARROW_QUERY = '(max-width: 960px)';  // mismo punto de corte en que el menú pasa a ser cajón
const AUTOSTART_DELAY_MS = 800;
const AUTOSTART_RETRY_MS = 1000;
const AUTOSTART_MAX_RETRIES = 120;

function isNarrow() {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.(NARROW_QUERY).matches);
}

/** Contexto del recorrido: { startTour, active, disponible }. Fuera del proveedor (p. ej. la guía pública) devuelve null. */
export function useTour() {
  return useContext(TourContext);
}

/**
 * usuario: { idUsuario, tipoCuenta }. permisos: permisos de plataforma (me.permisos) o null.
 * onOpenMenu / onCloseMenu: abren y cierran el cajón del menú en pantallas angostas, para señalar sus enlaces.
 */
export function TourProvider({ children, usuario, permisos = null, onOpenMenu, onCloseMenu }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const idUsuario = usuario?.idUsuario;
  const tipoCuenta = usuario?.tipoCuenta;
  const esInstitucional = tipoCuenta === 'USUARIO_INSTITUCIONAL';
  // Institución que se recorre (solo cuentas institucionales): undefined = aún no se consultó; null = no tiene ninguna.
  // Se pide recién cuando el recorrido va a mostrarse; si la consulta falla, el recorrido se describe sin secciones concretas.
  const [institucion, setInstitucion] = useState(undefined);
  const montadoRef = useRef(true);
  useEffect(() => {
    montadoRef.current = true;
    return () => {
      montadoRef.current = false;
    };
  }, []);

  // Se elige la institución activa si hay; si no, la primera de la lista.
  const cargarInstitucion = useCallback(async () => {
    try {
      const lista = await getMyInstitutions();
      const instituciones = Array.isArray(lista) ? lista : [];
      return instituciones.find((item) => item.estado === 'ACTIVA') ?? instituciones[0] ?? null;
    } catch {
      return null;
    }
  }, []);

  const recorridoId = useMemo(() => (idUsuario ? tourFor({ tipoCuenta })?.id ?? null : null), [idUsuario, tipoCuenta]);

  const recorrido = useMemo(() => {
    if (!idUsuario) return null;
    return tourFor({ tipoCuenta, permisos: permisos ?? [], institucion: institucion ?? null });
  }, [idUsuario, tipoCuenta, institucion, permisos]);

  const [activo, setActivo] = useState(false);
  const [indice, setIndice] = useState(0);
  const [rect, setRect] = useState(null);
  const menuRef = useRef({ open: onOpenMenu, close: onCloseMenu });
  const menuAbiertoPorRecorridoRef = useRef(false);
  const devolverFocoRef = useRef(null);
  const descartadoRef = useRef(false);  // se cerró en esta sesión: no vuelve a arrancar solo hasta recargar

  useEffect(() => {
    menuRef.current = { open: onOpenMenu, close: onCloseMenu };
  });

  // Grupo en el que está la persona, informado por su página ({ idGrupo, miRol }); null fuera de un grupo.
  const [grupo, setGrupo] = useState(null);
  const reportarGrupo = useCallback((info) => setGrupo(info ?? null), []);

  // Sección en la que está la persona (su recorrido se ofrece desde el encabezado de la página).
  const seccionActual = useMemo(() => (idUsuario ? seccionParaRuta(pathname, grupo) : null), [idUsuario, pathname, grupo]);

  // Recorrido en curso: el general (tipo 'global': progreso guardado y arranque automático) o el de una sección (tipo 'seccion').
  const [ejecucion, setEjecucion] = useState(null);
  const pasos = ejecucion?.pasos ?? [];
  const paso = activo ? pasos[indice] ?? null : null;
  const destino = paso?.target ?? null;
  const esGlobal = ejecucion?.tipo === 'global';

  const iniciar = useCallback(async () => {
    if (!recorridoId) return;
    descartadoRef.current = false;
    let inst = institucion;
    if (esInstitucional && institucion === undefined) {
      inst = await cargarInstitucion();
      if (!montadoRef.current) return;
      setInstitucion(inst);
    }
    const def = tourFor({ tipoCuenta, permisos: permisos ?? [], institucion: inst ?? null });
    if (!def) return;
    devolverFocoRef.current = document.activeElement;
    setEjecucion({ tipo: 'global', id: def.id, titulo: def.titulo, pasos: def.steps });
    setIndice(0);
    setActivo(true);
  }, [recorridoId, esInstitucional, institucion, cargarInstitucion, tipoCuenta, permisos]);

  const iniciarSeccion = useCallback((seccionId) => {
    const def = recorridoDeSeccion(seccionId, grupo);
    if (!def) return;
    devolverFocoRef.current = document.activeElement;
    setEjecucion({ tipo: 'seccion', id: def.id, titulo: def.titulo, pasos: def.pasos });
    setIndice(0);
    setActivo(true);
  }, [grupo]);
  const iniciarRef = useRef(iniciar);
  useEffect(() => {
    iniciarRef.current = iniciar;
  });

  const terminar = useCallback(
    (completado) => {
      // Solo el recorrido general queda marcado; los de sección se pueden repetir sin dejar rastro.
      if (ejecucion?.tipo === 'global') {
        if (completado) markTourCompleted(idUsuario, ejecucion.id);
        descartadoRef.current = true;
      }
      setActivo(false);
      setRect(null);
      setEjecucion(null);
      if (menuAbiertoPorRecorridoRef.current) {
        menuAbiertoPorRecorridoRef.current = false;
        menuRef.current.close?.();
      }
      const previo = devolverFocoRef.current;
      devolverFocoRef.current = null;
      if (previo?.isConnected && typeof previo.focus === 'function') previo.focus({ preventScroll: true });
    },
    [idUsuario, ejecucion],
  );

  const siguiente = useCallback(() => {
    if (indice >= pasos.length - 1) terminar(true);
    else setIndice((actual) => actual + 1);
  }, [indice, pasos.length, terminar]);

  const anterior = useCallback(() => setIndice((actual) => Math.max(0, actual - 1)), []);

  const omitir = useCallback(() => terminar(true), [terminar]);

  // Primer ingreso: arranca una vez, en la pantalla de inicio, si el usuario no completó este recorrido. Espera a que no haya
  // otra ventana abierta (aviso de datos, de políticas) para no tapar ni competir con ella.
  const enInicio = HOME_PATHS.includes(pathname.replace(/\/+$/, '') || '/');
  useEffect(() => {
    if (!recorridoId || !idUsuario || activo || !enInicio || descartadoRef.current) return undefined;
    if (isTourCompleted(idUsuario, recorridoId)) return undefined;
    let timer;
    let intentos = 0;
    const intentar = () => {
      const otraVentana = document.querySelector('[role="dialog"], [role="alertdialog"]');
      if (otraVentana && intentos < AUTOSTART_MAX_RETRIES) {
        intentos += 1;
        timer = setTimeout(intentar, AUTOSTART_RETRY_MS);
        return;
      }
      iniciarRef.current();
    };
    timer = setTimeout(intentar, AUTOSTART_DELAY_MS);
    return () => clearTimeout(timer);
  }, [recorridoId, idUsuario, activo, enInicio]);

  // Cada paso abre su pantalla. Si la ruta cambia, la página se actualiza y el paso queda visible.
  // Los recorridos de sección también pueden navegar (p. ej. el del grupo recorre sus pestañas).
  const rutaPaso = paso?.ruta ?? null;
  useEffect(() => {
    if (!activo || !rutaPaso) return;
    if (rutaPaso.split('?')[0] !== pathname) navigate(rutaPaso);
  }, [activo, indice, rutaPaso, pathname, navigate]);

  // En pantallas angostas, los pasos del menú abren el cajón para que su enlace se vea. Al cambiar de pantalla el cajón se cierra
  // solo, así que se vuelve a abrir después de ese cierre (por eso depende de pathname).
  useEffect(() => {
    if (!activo || !esGlobal || !isNarrow()) return undefined;
    if (!destino?.startsWith('menu:')) {
      if (menuAbiertoPorRecorridoRef.current) {
        menuAbiertoPorRecorridoRef.current = false;
        menuRef.current.close?.();
      }
      return undefined;
    }
    const timer = setTimeout(() => {
      menuAbiertoPorRecorridoRef.current = true;
      menuRef.current.open?.();
    }, 0);
    return () => clearTimeout(timer);
  }, [activo, esGlobal, destino, pathname]);

  // Mide el elemento señalado (y lo lleva a la vista). Si no existe, el paso se muestra centrado, sin resaltado.
  useEffect(() => {
    if (!activo || !destino) {
      setRect(null);
      return undefined;
    }
    let cancelado = false;
    let timer;
    let intentos = 0;
    const medir = () => {
      if (cancelado) return;
      const elemento = document.querySelector(`[data-tour="${destino}"]`);
      if (!elemento) {
        // La pantalla nueva puede tardar un instante en dibujar su menú: se vuelve a buscar antes de mostrar el paso sin resaltado.
        if (intentos < 20) {
          intentos += 1;
          timer = setTimeout(medir, 50);
          return;
        }
        setRect(null);
        return;
      }
      if (intentos === 0) elemento.scrollIntoView?.({ block: 'nearest' });
      const caja = elemento.getBoundingClientRect();
      // El cajón de menú puede estar animándose: si aún no tiene tamaño, se vuelve a medir un instante después.
      if (caja.width === 0 && caja.height === 0 && intentos < 20) {
        intentos += 1;
        timer = setTimeout(medir, 50);
        return;
      }
      setRect({ top: caja.top, left: caja.left, width: caja.width, height: caja.height });
    };
    timer = setTimeout(medir, isNarrow() && destino.startsWith('menu:') ? 280 : 0);
    const alCambiar = () => medir();
    window.addEventListener('resize', alCambiar);
    window.addEventListener('scroll', alCambiar, true);
    return () => {
      cancelado = true;
      clearTimeout(timer);
      window.removeEventListener('resize', alCambiar);
      window.removeEventListener('scroll', alCambiar, true);
    };
  }, [activo, destino, indice]);

  // Teclado: Escape omite; las flechas avanzan y retroceden.
  useEffect(() => {
    if (!activo) return undefined;
    const alTeclear = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        omitir();
      } else if (event.key === 'ArrowRight') {
        siguiente();
      } else if (event.key === 'ArrowLeft') {
        anterior();
      }
    };
    document.addEventListener('keydown', alTeclear);
    return () => document.removeEventListener('keydown', alTeclear);
  }, [activo, omitir, siguiente, anterior]);

  const value = useMemo(
    () => ({
      startTour: iniciar,
      startSection: iniciarSeccion,
      reportarGrupo,
      active: activo,
      disponible: Boolean(recorrido),
      seccion: seccionActual,
    }),
    [iniciar, iniciarSeccion, reportarGrupo, activo, recorrido, seccionActual],
  );

  return (
    <TourContext.Provider value={value}>
      {children}
      {activo && paso && ejecucion && (
        <TourOverlay
          tituloRecorrido={ejecucion.titulo}
          indice={indice}
          total={pasos.length}
          paso={paso}
          rect={rect}
          onAnterior={anterior}
          onSiguiente={siguiente}
          onOmitir={omitir}
        />
      )}
    </TourContext.Provider>
  );
}
