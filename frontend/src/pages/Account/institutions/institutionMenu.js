// Menú de una institución: se arma con los permisos que informa el backend para el rol vigente. Ocultar una opción
// no reemplaza la autorización de FastAPI, que se comprueba en cada llamada.

import { ShieldCheck } from 'lucide-react';
import { createContext, useContext } from 'react';

import { can } from './institutionFormat.js';

export const SECTION_LABELS = {
  recursos: 'Recursos', panel: 'Panel', personal: 'Personal', pacientes: 'Pacientes', dispositivos: 'Dispositivos', matrices: 'Matrices',
  administracion: 'Administración', auditoria: 'Auditoría', actividad: 'Actividad', 'conectar-dispositivo': 'Conectar dispositivo',
};

/** Secciones visibles para el rol. `to` es relativo a /app/instituciones/:id. */
export function institutionSections(institution) {
  if (!institution) return [];
  const sections = [{ key: 'panel', to: '', label: SECTION_LABELS.panel, end: true }];
  if (can(institution, 'GESTIONAR_MODERADORES') || can(institution, 'ADMINISTRAR_OPERADORES')) {
    sections.push({ key: 'personal', to: 'personal', label: SECTION_LABELS.personal });
  }
  if (can(institution, 'CONSULTAR_PACIENTES')) sections.push({ key: 'pacientes', to: 'pacientes', label: SECTION_LABELS.pacientes });
  // El inventario lo administran propietario y moderador; el operador usa los dispositivos dentro del flujo de medición.
  if (can(institution, 'GESTIONAR_DISPOSITIVOS')) {
    sections.push({ key: 'dispositivos', to: 'dispositivos', label: SECTION_LABELS.dispositivos });
  }
  // El operador conecta y registra el Arduino dentro de su institución (queda en su inventario, a cargo del propietario).
  if (institution.rolInstitucion === 'OPERADOR') sections.push({ key: 'conectar-dispositivo', to: 'conectar-dispositivo', label: SECTION_LABELS['conectar-dispositivo'] });
  if (can(institution, 'GESTIONAR_MATRICES')) sections.push({ key: 'matrices', to: 'matrices', label: SECTION_LABELS.matrices });
  // Administración institucional: propietario y moderador (el operador no administra la institución).
  if (can(institution, 'CONSULTAR_EQUIPO')) sections.push({ key: 'administracion', to: 'administracion', label: SECTION_LABELS.administracion });
  // Auditoría: solo el propietario (permiso CONSULTAR_AUDITORIA); FastAPI lo exige en cada consulta.
  if (can(institution, 'CONSULTAR_AUDITORIA')) sections.push({ key: 'auditoria', to: 'auditoria', label: SECTION_LABELS.auditoria, icon: ShieldCheck });
  return sections;
}

/**
 * Navegación horizontal del encabezado: seis secciones fijas. Cada una aparece si el rol tiene al menos una de sus funciones;
 * las funciones concretas (pestañas dentro de la sección) las decide cada página con los mismos permisos de siempre.
 * `to` es relativo a /app/instituciones/:id; `match` son los primeros segmentos de ruta que la marcan como activa.
 */
export function institutionTabs(institution) {
  if (!institution) return [];
  const operator = institution.rolInstitucion === 'OPERADOR';
  const tabs = [{ key: 'resumen', label: 'Resumen', to: '', match: ['', 'panel'] }];
  if (can(institution, 'GESTIONAR_MODERADORES') || can(institution, 'ADMINISTRAR_OPERADORES')) {
    tabs.push({ key: 'personal', label: 'Personal', to: 'personal', match: ['personal'] });
  }
  if (can(institution, 'CONSULTAR_PACIENTES')) {
    // El operador entra a «Mis pacientes», la vista de su trabajo diario (antes era un acceso rápido del panel).
    tabs.push({ key: 'pacientes', label: 'Pacientes', to: operator ? 'pacientes?mios=1' : 'pacientes', match: ['pacientes'] });
  }
  // Supervisión: la actividad de la institución (propietario y moderador). El operador ve la suya en su panel.
  if (can(institution, 'CONSULTAR_EQUIPO')) tabs.push({ key: 'supervision', label: 'Supervisión', to: 'supervision', match: ['supervision', 'actividad'] });
  const resources = [];
  if (can(institution, 'GESTIONAR_DISPOSITIVOS')) resources.push('dispositivos');
  if (can(institution, 'GESTIONAR_MATRICES')) resources.push('matrices');
  if (operator) resources.push('conectar-dispositivo');
  // Con dispositivos o matrices, Recursos abre el hub (dos tarjetas); quien solo conecta dispositivos va directo a esa pantalla.
  const hub = can(institution, 'GESTIONAR_DISPOSITIVOS') || can(institution, 'GESTIONAR_MATRICES');
  if (resources.length) tabs.push({ key: 'recursos', label: 'Recursos', to: hub ? 'recursos' : resources[0], match: ['recursos', 'dispositivos', 'matrices', 'conectar-dispositivo'] });
  if (can(institution, 'CONSULTAR_AUDITORIA')) tabs.push({ key: 'auditoria', label: 'Auditoría', to: 'auditoria', match: ['auditoria'] });
  return tabs;
}

/** Clave de la sección activa según la ruta (`pathname`) de la institución `idInstitucion`; undefined si no hay ninguna (p. ej. Configuración). */
export function activeTabKey(tabs, pathname, idInstitucion) {
  const [first = ''] = (pathname.split(`/${idInstitucion}`)[1] ?? '').split('/').filter(Boolean);
  return tabs.find((tab) => tab.match.includes(first))?.key;
}

/** Institución abierta: la registra InstitutionLayout y la lee el sidebar para mostrar el submenú. */
export const InstitutionNavContext = createContext({ current: null, setCurrent: () => {} });

export function useInstitutionNav() {
  return useContext(InstitutionNavContext);
}
