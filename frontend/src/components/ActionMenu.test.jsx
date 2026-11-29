// Menú de acciones flotante: se dibuja en el body, se ubica junto a su botón (hacia arriba si no hay lugar), se ajusta a la ventana y
// se cierra con Escape, clic fuera o selección.
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ActionMenu, placeMenu } from './ActionMenu.jsx';

const anchorAt = (rect) => ({ getBoundingClientRect: () => rect });

describe('placeMenu', () => {
  it('se abre hacia arriba cuando no hay lugar debajo del botón', () => {
    const { top } = placeMenu(anchorAt({ top: 700, bottom: 720, left: 100, right: 120 }), { offsetWidth: 200, offsetHeight: 300 }, 'right');
    expect(top).toBe(700 - 6 - 300);
  });

  it('se abre hacia abajo si hay lugar', () => {
    const { top, openUp } = placeMenu(anchorAt({ top: 100, bottom: 120, left: 100, right: 120 }), { offsetWidth: 200, offsetHeight: 200 }, 'right');
    expect(top).toBe(126);
    expect(openUp).toBe(false);
  });

  it('no se sale de la ventana por la izquierda ni por la derecha', () => {
    const left = placeMenu(anchorAt({ top: 100, bottom: 120, left: 0, right: 20 }), { offsetWidth: 200, offsetHeight: 100 }, 'right').left;
    expect(left).toBe(8);
    const right = placeMenu(anchorAt({ top: 100, bottom: 120, left: 1000, right: 1400 }), { offsetWidth: 200, offsetHeight: 100 }, 'left').left;
    expect(right).toBeLessThanOrEqual(window.innerWidth - 200 - 8);
  });
});

describe('ActionMenu', () => {
  const items = (onView, onExport) => [
    { key: 'ver', label: 'Ver perfil', onSelect: onView },
    { key: 'exp', label: 'Exportar datos', onSelect: onExport, groupStart: true },
  ];

  it('se dibuja en el body (fuera de la tabla) y se cierra con Escape devolviendo el foco al botón', async () => {
    const user = userEvent.setup();
    render(<table><tbody><tr><td><ActionMenu label="Operaciones de Ana" trigger="…" items={items(vi.fn(), vi.fn())} /></td></tr></tbody></table>);
    const button = screen.getByRole('button', { name: 'Operaciones de Ana' });
    await user.click(button);
    const menu = screen.getByRole('menu', { name: 'Operaciones de Ana' });
    expect(menu.parentElement).toBe(document.body);
    expect(within(menu).getByRole('menuitem', { name: 'Ver perfil' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it('selecciona una operación y se cierra; un clic fuera también cierra', async () => {
    const user = userEvent.setup();
    const onView = vi.fn();
    render(<ActionMenu label="Operaciones de Ana" trigger="…" items={items(onView, vi.fn())} />);
    await user.click(screen.getByRole('button', { name: 'Operaciones de Ana' }));
    await user.click(screen.getByRole('menuitem', { name: 'Ver perfil' }));
    expect(onView).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Operaciones de Ana' }));
    await user.click(document.body);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
