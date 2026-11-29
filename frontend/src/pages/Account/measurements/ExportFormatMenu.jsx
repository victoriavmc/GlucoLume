// Botón «Exportar» con menú de formato (CSV, Excel o PDF).
// · Sin `scopes` (una medición): elegir el formato descarga directamente.
// · Con `scopes` (historial): el formato queda elegido y el menú muestra una acción por alcance con su cantidad,
//   por ejemplo «Exportar seleccionadas (2)» y «Exportar todas (40)».

import { Download } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { EXPORT_FORMATS } from '../../../utils/exportFormats.js';
import '../institutions/exportControls.css';

export function ExportFormatMenu({ label, ariaLabel, disabled = false, busy = false, onPick, scopes, align = 'end', className = 'btn btn-primary' }) {
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState('csv');
  const ref = useRef(null);
  const groupName = useId();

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

  function choose(value) {
    if (scopes) {
      setFormat(value);
      return;
    }
    setOpen(false);
    onPick(value);
  }

  return (
    <div className={`export-menu${align === 'start' ? ' export-menu--start' : ''}`} ref={ref}>
      <button type="button" className={className} aria-haspopup="dialog" aria-expanded={open} aria-label={ariaLabel}
        disabled={disabled || busy} onClick={() => setOpen((value) => !value)}>
        {busy && <span className="spinner" aria-hidden="true" />} <Download size={18} aria-hidden="true" /> {label}
      </button>
      {open && (
        <div className="export-menu-panel" role="dialog" aria-label={ariaLabel}>
          <fieldset className="export-menu-formats">
            <legend>Formato</legend>
            {EXPORT_FORMATS.map((item) => (
              <label key={item.value} className="export-menu-option">
                <input type="radio" name={groupName} value={item.value} checked={scopes ? format === item.value : undefined}
                  onChange={() => choose(item.value)} />
                {item.label}
              </label>
            ))}
          </fieldset>
          {scopes && (
            <div className="export-menu-scopes">
              {scopes.map((scope) => (
                <button key={scope.label} type="button" className="btn btn-primary" disabled={scope.disabled}
                  onClick={() => { setOpen(false); scope.onPick(format); }}>
                  {scope.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
