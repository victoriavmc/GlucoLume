// Menú de acciones (patrón WAI-ARIA «menu button») para filas de tablas, tarjetas y listas. El menú se dibuja en el body (portal) como un
// elemento flotante: no empuja filas, no cambia la altura de la tabla, no genera barras de desplazamiento y no queda recortado por un
// contenedor con overflow. Se ubica junto al botón: se abre hacia arriba si no hay lugar debajo y se ajusta a los bordes de la ventana.
//
// Teclado: Enter, Espacio o Flecha abajo abren y llevan al primer ítem; Flechas, Inicio y Fin se mueven entre ítems; Escape cierra y
// devuelve el foco al botón; Tab cierra. Un clic fuera o un desplazamiento/cambio de tamaño de la ventana reubica el menú (o lo cierra si
// el botón desaparece). Los grupos se separan con una línea y un ítem puede ser `danger`.
//
// items: [{ key, label, icon?, onSelect, disabled?, danger?, groupStart? }]. `groupStart` dibuja la línea antes del ítem.

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import './ActionMenu.css';

const GAP = 6; // separación entre el botón y el menú
const EDGE = 8; // margen mínimo con los bordes de la ventana

/** Posición (fija, en píxeles de la ventana) del menú junto a su botón. */
export function placeMenu(anchor, menu, align) {
  const rect = anchor.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = menu;
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const spaceBelow = viewportHeight - rect.bottom - GAP;
  const spaceAbove = rect.top - GAP;
  const openUp = spaceBelow < height && spaceAbove > spaceBelow;
  let top = openUp ? rect.top - GAP - height : rect.bottom + GAP;
  top = Math.min(Math.max(top, EDGE), Math.max(EDGE, viewportHeight - height - EDGE));
  let left = align === 'left' ? rect.left : rect.right - width;
  left = Math.min(Math.max(left, EDGE), Math.max(EDGE, viewportWidth - width - EDGE));
  return { top, left, openUp };
}

export function ActionMenu({ label, trigger, items, align = 'right', className = '', buttonClassName = '' }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);
  const menuId = useId();

  // Ubica el menú antes de pintarlo (sin parpadeo) y lo vuelve a ubicar al desplazar o cambiar el tamaño de la ventana.
  useLayoutEffect(() => {
    if (!open) return undefined;
    const place = () => {
      const menu = menuRef.current;
      const anchor = buttonRef.current;
      if (!menu || !anchor) return;
      if (!anchor.isConnected) { setOpen(false); return; }
      const { top, left, openUp } = placeMenu(anchor, menu, align);
      Object.assign(menu.style, { top: `${top}px`, left: `${left}px`, visibility: 'visible' });
      menu.dataset.placement = openUp ? 'above' : 'below';
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, align]);

  useEffect(() => {
    if (!open) return undefined;
    function onPointerDown(event) {
      if (!rootRef.current?.contains(event.target) && !menuRef.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  useEffect(() => {
    if (open) menuRef.current?.querySelector('[role="menuitem"]:not(:disabled)')?.focus();
  }, [open]);

  function itemsEnabled() {
    return [...(menuRef.current?.querySelectorAll('[role="menuitem"]:not(:disabled)') ?? [])];
  }

  function close(restoreFocus = true) {
    setOpen(false);
    if (restoreFocus) buttonRef.current?.focus();
  }

  function onButtonKeyDown(event) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
    }
  }

  function onMenuKeyDown(event) {
    const enabled = itemsEnabled();
    const index = enabled.indexOf(document.activeElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'Tab') {
      close(false);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      enabled[(index + 1) % enabled.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      enabled[(index - 1 + enabled.length) % enabled.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      enabled[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      enabled.at(-1)?.focus();
    }
  }

  const menu = open ? (
    <ul id={menuId} ref={menuRef} role="menu" aria-label={label} className={`action-menu-list is-${align}`}
      style={{ visibility: 'hidden' }} onKeyDown={onMenuKeyDown}>
      {items.map(({ key, label: text, icon: Icon, onSelect, disabled, danger, groupStart }) => (
        <li key={key} role="none" className={groupStart ? 'action-menu-group' : undefined}>
          <button type="button" role="menuitem" disabled={disabled} className={`action-menu-item${danger ? ' is-danger' : ''}`}
            onClick={() => {
              close();
              onSelect();
            }}>
            {Icon && <Icon size={18} aria-hidden="true" />}
            {text}
          </button>
        </li>
      ))}
    </ul>
  ) : null;

  return (
    <div className={`action-menu ${className}`.trim()} ref={rootRef}>
      <button type="button" ref={buttonRef} className={`action-menu-button ${buttonClassName}`.trim()} aria-label={label} aria-haspopup="menu" aria-expanded={open}
        aria-controls={open ? menuId : undefined} onClick={() => setOpen((current) => !current)} onKeyDown={onButtonKeyDown}>
        {trigger}
      </button>
      {menu && createPortal(menu, document.body)}
    </div>
  );
}
