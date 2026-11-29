// Módulos de una institución: UNA sola definición (rutas, nombres, iconos, permisos y jerarquía) que usan el menú lateral y la
// navegación horizontal del encabezado. Ocultar una opción no reemplaza la autorización de FastAPI, que se comprueba en cada llamada.

import { Cpu, HeartPulse, Layers, LayoutDashboard, Plug, ShieldCheck, Settings2, TrendingUp, Users } from 'lucide-react';
import { createContext, useContext } from 'react';

import { can } from './institutionFormat.js';

export const SECTION_LABELS = {
  recursos: 'Recursos', panel: 'Resumen', personal: 'Personal', pacientes: 'Pacientes', supervision: 'Supervisión',
  dispositivos: 'Dispositivos', matrices: 'Matrices de estimación', 'conectar-dispositivo': 'Conectar dispositivo',
  administracion: 'Configuración', auditoria: 'Auditoría', actividad: 'Actividad',
};

/**
 * Módulos visibles para la institución abierta (`institution`: idInstitucion, nombre, rolInstitucion, permisos).
 * `to` es relativo a /app/instituciones/:id; `match` son los primeros segmentos de ruta que marcan el módulo como activo.
 * Recursos tiene `children` (Dispositivos, Matrices de estimación, y Conectar dispositivo para el operador).
 */
export function institutionModules(institution) {
  if (!institution) return [];
  const operator = institution.rolInstitucion === 'OPERADOR';
  const resources = [];
  if (can(institution, 'GESTIONAR_DISPOSITIVOS')) resources.push({ key: 'dispositivos', to: 'dispositivos', icon: Cpu });
  if (can(institution, 'GESTIONAR_MATRICES')) resources.push({ key: 'matrices', to: 'matrices', icon: Layers });
  if (operator) resources.push({ key: 'conectar-dispositivo', to: 'conectar-dispositivo', icon: Plug });

  const modules = [{ key: 'panel', to: '', match: ['', 'panel'], icon: LayoutDashboard }];
  if (can(institution, 'GESTIONAR_MODERADORES') || can(institution, 'ADMINISTRAR_OPERADORES')) {
    modules.push({ key: 'personal', to: 'personal', match: ['personal'], icon: Users });
  }
  // El operador entra a «Mis pacientes», la vista de su trabajo diario.
  if (can(institution, 'CONSULTAR_PACIENTES')) {
    modules.push({ key: 'pacientes', to: operator ? 'pacientes?mios=1' : 'pacientes', match: ['pacientes'], icon: HeartPulse });
  }
  // Supervisión: la actividad de la institución (propietario y moderador). El operador ve la suya en su panel.
  if (can(institution, 'CONSULTAR_EQUIPO')) {
    modules.push({ key: 'supervision', to: 'supervision', match: ['supervision', 'actividad'], icon: TrendingUp });
  }
  // Recursos abre directamente su primera subsección (el inventario de dispositivos si el rol lo permite).
  if (resources.length) {
    modules.push({
      key: 'recursos', to: resources[0].to, match: ['recursos', ...resources.map((item) => item.key)], icon: Cpu,
      children: resources.map((item) => ({ ...item, label: SECTION_LABELS[item.key], match: [item.key] })),
    });
  }
  if (can(institution, 'CONSULTAR_AUDITORIA')) modules.push({ key: 'auditoria', to: 'auditoria', match: ['auditoria'], icon: ShieldCheck });
  // Configuración institucional: propietario y moderador (el operador no administra la institución).
  if (can(institution, 'CONSULTAR_EQUIPO')) {
    modules.push({ key: 'administracion', to: 'administracion/datos', match: ['administracion'], icon: Settings2 });
  }
  return modules.map((module) => ({ ...module, label: SECTION_LABELS[module.key] }));
}

/** Pestañas del encabezado: los mismos módulos sin Configuración (que está como botón en el encabezado). */
export function institutionTabs(institution) {
  return institutionModules(institution)
    .filter((module) => module.key !== 'administracion')
    .map(({ key, label, to, match }) => ({ key, label, to, match }));
}

/** Clave del módulo activo según la ruta (`pathname`) de la institución `idInstitucion`; undefined si no hay ninguno. */
export function activeTabKey(tabs, pathname, idInstitucion) {
  const [first = ''] = (pathname.split(`/${idInstitucion}`)[1] ?? '').split('/').filter(Boolean);
  return tabs.find((tab) => tab.match.includes(first))?.key;
}

/** Módulo activo del menú lateral y, si es Recursos, su subsección: { key, child }. */
export function activeSection(modules, pathname, idInstitucion) {
  const [first = ''] = (pathname.split(`/${idInstitucion}`)[1] ?? '').split('/').filter(Boolean);
  const module = modules.find((item) => item.match.includes(first));
  if (!module) return { key: undefined, child: undefined };
  const child = module.children?.find((item) => item.match.includes(first));
  return { key: module.key, child: child?.key };
}

/** Institución abierta: la registra InstitutionLayout y la lee el sidebar para mostrar el submenú. */
export const InstitutionNavContext = createContext({ current: null, setCurrent: () => {} });

export function useInstitutionNav() {
  return useContext(InstitutionNavContext);
}
