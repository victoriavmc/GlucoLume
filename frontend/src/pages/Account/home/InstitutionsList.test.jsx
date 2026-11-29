// Inicio institucional: lista las instituciones de la cuenta, con rol y estado, y lleva al panel de cada una.
import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { clearTokens, saveTokens } from '../../../auth/tokenStore.js';
import { ACCOUNT, TOKENS, jsonResponse, mockApi } from '../../../test/helpers.js';
import { renderAt } from '../../../test/renderApp.jsx';

const INSTITUTIONAL = { ...ACCOUNT, usuario: { ...ACCOUNT.usuario, tipoCuenta: 'USUARIO_INSTITUCIONAL', nombre: 'Juan' } };

beforeEach(() => {
  clearTokens();
  saveTokens(TOKENS, false);
});

describe('Inicio de una cuenta institucional', () => {
  it('muestra sus instituciones con el rol, el estado y el acceso al panel', async () => {
    mockApi({
      'GET /auth/me': jsonResponse(200, INSTITUTIONAL),
      'GET /institutions/mine': jsonResponse(200, [
        { idInstitucion: 'i-1', nombre: 'Hospital Norte', tipoInstitucion: 'HOSPITAL', rolInstitucion: 'PROPIETARIO', estado: 'ACTIVA', estadoRelacion: 'ACTIVO', permisos: [] },
        { idInstitucion: 'i-2', nombre: 'Clínica Sur', tipoInstitucion: 'CLINICA', rolInstitucion: 'OPERADOR', estado: 'INACTIVA', estadoRelacion: 'ACTIVO', permisos: [] },
      ]),
    });
    renderAt('/app/inicio');
    const list = within(await screen.findByRole('list', { name: 'Tus instituciones' }));
    expect(list.getByRole('link', { name: /Hospital Norte/ })).toHaveAttribute('href', '/app/instituciones/i-1');
    expect(list.getByText('Propietario/a')).toBeInTheDocument();
    expect(list.getByText('Pausada')).toBeInTheDocument();
  });

  it('sin instituciones lo dice', async () => {
    mockApi({ 'GET /auth/me': jsonResponse(200, INSTITUTIONAL), 'GET /institutions/mine': jsonResponse(200, []) });
    renderAt('/app/inicio');
    expect(await screen.findByText('Todavía no formás parte de ninguna institución.')).toBeInTheDocument();
  });
});
