import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { TourProvider, useTour } from './TourProvider.jsx';
import { tourStorageKey } from './tourStorage.js';

const USUARIO = { idUsuario: 'usuario-recorrido', tipoCuenta: 'CONSUMIDOR_FINAL' };
const TOTAL_CLIENTE = 9; // bienvenida + 8 pantallas (inicio, mediciones, nueva medición, grupo, notificaciones, perfil, seguridad, ayuda)

function Disparador() {
  const recorrido = useTour();
  return (
    <>
      <button type="button" onClick={recorrido.startTour}>Repetir recorrido</button>
      <button type="button" onClick={() => recorrido.startSection('mediciones')}>Recorrido de sección</button>
    </>
  );
}

function Ruta() {
  const { pathname } = useLocation();
  return <output data-testid="ruta">{pathname}</output>;
}

function Pantalla({ path = '/app/inicio', usuario = USUARIO, onOpenMenu, onCloseMenu }) {
  return (
    <MemoryRouter initialEntries={[path]}>
      <TourProvider usuario={usuario} onOpenMenu={onOpenMenu} onCloseMenu={onCloseMenu}>
        <nav>
          <a href="/app/mediciones" data-tour="menu:/app/mediciones">Mediciones</a>
        </nav>
        <Disparador />
        <Ruta />
        <p>Contenido de la app</p>
      </TourProvider>
    </MemoryRouter>
  );
}

const titulo = () => screen.getByRole('heading', { level: 2 });
const contador = () => screen.getByText(/^Paso \d+ de \d+$/);

describe('Product Tour', () => {
  it('se activa solo en el primer ingreso, desde la pantalla de inicio', async () => {
    render(<Pantalla />);
    expect(await screen.findByRole('dialog', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(titulo()).toHaveTextContent('Bienvenida a GlucoLume');
    expect(contador()).toHaveTextContent(`Paso 1 de ${TOTAL_CLIENTE}`);
  });

  it('no se activa fuera de la pantalla de inicio', async () => {
    render(<Pantalla path="/app/perfil" />);
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('avanza y retrocede con los botones, y muestra Finalizar en el último paso', async () => {
    const user = userEvent.setup();
    render(<Pantalla />);
    await screen.findByRole('dialog', {}, { timeout: 3000 });

    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(contador()).toHaveTextContent('Paso 2 de');
    await user.click(screen.getByRole('button', { name: 'Anterior' }));
    expect(contador()).toHaveTextContent('Paso 1 de');

    for (let i = 1; i < TOTAL_CLIENTE; i += 1) await user.click(screen.getByRole('button', { name: /Siguiente|Finalizar/ }));
    expect(screen.getByRole('button', { name: 'Finalizar' })).toBeInTheDocument();
    expect(titulo()).toHaveTextContent('Ayuda');
  });

  it('cada paso abre su pantalla: Siguiente lleva a la ruta del paso', async () => {
    const user = userEvent.setup();
    render(<Pantalla />);
    await screen.findByRole('dialog', {}, { timeout: 3000 });
    expect(screen.getByTestId('ruta')).toHaveTextContent('/app/inicio');

    await user.click(screen.getByRole('button', { name: 'Siguiente' })); // inicio
    await user.click(screen.getByRole('button', { name: 'Siguiente' })); // mis mediciones
    expect(titulo()).toHaveTextContent('Mis mediciones');
    expect(screen.getByTestId('ruta')).toHaveTextContent('/app/mediciones');
    expect(screen.getByText('Cómo se usa')).toBeInTheDocument();
  });

  it('Finalizar cierra el recorrido y lo deja marcado para ese usuario', async () => {
    const user = userEvent.setup();
    render(<Pantalla />);
    await screen.findByRole('dialog', {}, { timeout: 3000 });
    for (let i = 1; i < TOTAL_CLIENTE; i += 1) await user.click(screen.getByRole('button', { name: /Siguiente|Finalizar/ }));
    await user.click(screen.getByRole('button', { name: 'Finalizar' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(window.localStorage.getItem(tourStorageKey(USUARIO.idUsuario, 'cliente'))).toBe('1');
  });

  it('Omitir cierra el recorrido sin volver a mostrarlo en el próximo ingreso', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Pantalla />);
    await screen.findByRole('dialog', {}, { timeout: 3000 });
    await user.click(screen.getByRole('button', { name: 'Omitir' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    unmount();

    render(<Pantalla />);
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('Escape omite el recorrido', async () => {
    render(<Pantalla />);
    await screen.findByRole('dialog', {}, { timeout: 3000 });
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('se puede repetir desde Ayuda aunque ya esté completado', async () => {
    window.localStorage.setItem(tourStorageKey(USUARIO.idUsuario, 'cliente'), '1');
    const user = userEvent.setup();
    render(<Pantalla />);
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Repetir recorrido' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(titulo()).toHaveTextContent('Bienvenida a GlucoLume');
  });

  it('cada sección ofrece su propio recorrido, que no se marca como visto', async () => {
    const user = userEvent.setup();
    render(<Pantalla path="/app/mediciones" />);
    await user.click(screen.getByRole('button', { name: 'Recorrido de sección' }));
    expect(titulo()).toHaveTextContent('Mis mediciones');
    await user.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(screen.getByText('Lo principal de esta sección:')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Finalizar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(window.localStorage.getItem(tourStorageKey(USUARIO.idUsuario, 'cliente'))).toBeNull();
  });

  it('en pantallas angostas abre el menú para señalar sus enlaces', async () => {
    const user = userEvent.setup();
    const onOpenMenu = vi.fn();
    const onCloseMenu = vi.fn();
    const original = window.matchMedia;
    window.matchMedia = (query) => ({ matches: query.includes('max-width'), media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
    try {
      render(<Pantalla onOpenMenu={onOpenMenu} onCloseMenu={onCloseMenu} />);
      await screen.findByRole('dialog', {}, { timeout: 3000 });
      await user.click(screen.getByRole('button', { name: 'Siguiente' }));
      await waitFor(() => expect(onOpenMenu).toHaveBeenCalled());
      await user.click(screen.getByRole('button', { name: 'Omitir' }));
      expect(onCloseMenu).toHaveBeenCalled();
    } finally {
      window.matchMedia = original;
    }
  });
});
