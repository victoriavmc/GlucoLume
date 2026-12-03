// Capa del recorrido: oscurece la interfaz, resalta el elemento del paso y muestra el cuadro con instrucciones, el progreso y los botones.
// Es un diálogo (role="dialog", aria-modal): el foco entra en el cuadro, Tab da la vuelta dentro de él y, al terminar, vuelve a quien lo tenía.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import './tour.css';

const PADDING = 6;      // aire alrededor del elemento resaltado
const MARGIN = 16;      // separación entre el elemento y el cuadro
const EDGE = 12;        // margen mínimo con el borde de la ventana
const SHEET_QUERY = '(max-width: 600px)';  // en teléfonos el cuadro es una hoja fija abajo

function ubicarCuadro(rect, caja, ventana) {
  const { width: w, height: h } = caja;
  const centrado = { top: (ventana.height - h) / 2, left: (ventana.width - w) / 2 };
  if (!rect) return centrado;
  const centroVertical = rect.top + rect.height / 2 - h / 2;
  const centroHorizontal = rect.left + rect.width / 2 - w / 2;
  const candidatos = [
    { top: centroVertical, left: rect.left + rect.width + MARGIN },   // a la derecha (menú lateral)
    { top: rect.top + rect.height + MARGIN, left: centroHorizontal }, // debajo
    { top: rect.top - h - MARGIN, left: centroHorizontal },           // encima
  ];
  const entra = (c) => c.left >= EDGE && c.left + w <= ventana.width - EDGE && c.top >= EDGE && c.top + h <= ventana.height - EDGE;
  const elegido = candidatos.find(entra) ?? centrado;
  const limitar = (valor, min, max) => Math.max(min, Math.min(valor, max));
  return {
    top: limitar(elegido.top, EDGE, Math.max(EDGE, ventana.height - h - EDGE)),
    left: limitar(elegido.left, EDGE, Math.max(EDGE, ventana.width - w - EDGE)),
  };
}

export function TourOverlay({ tituloRecorrido, indice, total, paso, rect, onAnterior, onSiguiente, onOmitir }) {
  const cuadroRef = useRef(null);
  const tituloRef = useRef(null);
  const ids = useId();
  const tituloId = `${ids}-titulo`;
  const textoId = `${ids}-texto`;
  const [posicion, setPosicion] = useState(null);
  const [ventanaVersion, setVentanaVersion] = useState(0);
  const esUltimo = indice === total - 1;
  const esPrimero = indice === 0;

  // Recalcula la posición del cuadro antes de pintar: depende del tamaño del cuadro y del elemento señalado.
  useLayoutEffect(() => {
    const cuadro = cuadroRef.current;
    if (!cuadro) return;
    const enHoja = window.matchMedia?.(SHEET_QUERY).matches;
    if (enHoja) {
      setPosicion(null);
      return;
    }
    const caja = { width: cuadro.offsetWidth, height: cuadro.offsetHeight };
    const ventana = { width: window.innerWidth, height: window.innerHeight };
    setPosicion(ubicarCuadro(rect, caja, ventana));
  }, [rect, paso.id, indice, ventanaVersion]);

  useEffect(() => {
    const alCambiar = () => setVentanaVersion((version) => version + 1);
    window.addEventListener('resize', alCambiar);
    return () => window.removeEventListener('resize', alCambiar);
  }, []);

  // Al cambiar de paso el foco va al título: un lector de pantalla anuncia el paso nuevo.
  useEffect(() => {
    tituloRef.current?.focus({ preventScroll: true });
  }, [paso.id, indice]);

  // Tab no sale del cuadro.
  function alTeclear(event) {
    if (event.key !== 'Tab') return;
    const botones = [...cuadroRef.current.querySelectorAll('button:not(:disabled)')];
    if (botones.length === 0) return;
    const primero = botones[0];
    const ultimo = botones[botones.length - 1];
    if (event.shiftKey && (document.activeElement === primero || document.activeElement === tituloRef.current)) {
      event.preventDefault();
      ultimo.focus();
    } else if (!event.shiftKey && document.activeElement === ultimo) {
      event.preventDefault();
      primero.focus();
    }
  }

  const estiloResaltado = rect
    ? {
        top: rect.top - PADDING,
        left: rect.left - PADDING,
        width: rect.width + PADDING * 2,
        height: rect.height + PADDING * 2,
      }
    : null;

  const porcentaje = Math.round(((indice + 1) / total) * 100);

  return createPortal(
    <div className="tour-root">
      {/* Bloquea los clics en la interfaz mientras dura el recorrido: se sale con «Omitir» o Escape. */}
      <div className="tour-blocker" aria-hidden="true" />
      {estiloResaltado ? (
        <div className="tour-spotlight" aria-hidden="true" style={estiloResaltado} />
      ) : (
        <div className="tour-dim" aria-hidden="true" />
      )}

      <div
        ref={cuadroRef}
        className={`tour-card${rect ? ' has-target' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        aria-describedby={textoId}
        style={posicion ? { top: posicion.top, left: posicion.left } : undefined}
        onKeyDown={alTeclear}
      >
        <div className="tour-meta">
          <span className="tour-recorrido">{tituloRecorrido}</span>
          <span className="tour-contador">Paso {indice + 1} de {total}</span>
        </div>
        <div
          className="tour-progress"
          role="progressbar"
          aria-label="Progreso del recorrido"
          aria-valuemin={1}
          aria-valuemax={total}
          aria-valuenow={indice + 1}
          aria-valuetext={`Paso ${indice + 1} de ${total}`}
        >
          <span style={{ width: `${porcentaje}%` }} />
        </div>

        <h2 id={tituloId} ref={tituloRef} tabIndex={-1} className="tour-titulo">{paso.titulo}</h2>
        <p id={textoId} className="tour-texto">{paso.texto}</p>
        {paso.como?.length > 0 && (
          <>
            <p className="tour-como-titulo">Cómo se usa</p>
            <ul className="tour-como">
              {paso.como.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </>
        )}

        <div className="tour-actions">
          <button type="button" className="btn btn-ghost tour-omitir" onClick={onOmitir}>Omitir</button>
          <div className="tour-nav">
            <button type="button" className="btn btn-outline" onClick={onAnterior} disabled={esPrimero}>Anterior</button>
            <button type="button" className="btn btn-primary" onClick={esUltimo ? onOmitir : onSiguiente}>
              {esUltimo ? 'Finalizar' : 'Siguiente'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
