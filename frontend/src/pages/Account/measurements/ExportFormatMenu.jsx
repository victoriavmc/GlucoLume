// Botón de exportación con menú de formato: al elegir CSV, Excel o PDF se descarga directamente en ese formato.
// Lo usan la medición y el historial (cada acción de exportación tiene su propio menú).

import { Download } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { EXPORT_FORMATS } from '../../../utils/exportFormats.js';
import '../institutions/exportControls.css';

export function ExportFormatMenu({ label, ariaLabel, disabled = false, busy = false, onPick, className = 'btn btn-primary' }) {
  const [open, setOpen] = useState(false);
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

  return (
    <div className="export-menu" ref={ref}>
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
                <input type="radio" name={groupName} value={item.value}
                  onChange={() => { setOpen(false); onPick(item.value); }} />
                {item.label}
              </label>
            ))}
          </fieldset>
        </div>
      )}
    </div>
  );
}
