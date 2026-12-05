// Pestañas secundarias dentro de una sección institucional (Personal, Pacientes, Administración). Son pocas y se

// ajustan al ancho disponible; la navegación principal vive en el sidebar.



import { Navigate, Outlet, useLocation, useOutletContext, useParams } from 'react-router-dom';



import { NavTabs } from '../../../components/Tabs.jsx';
import { institutionModules } from './institutionMenu.js';

import { PatientIndicators } from './institutionIndicators.jsx';

import { can } from './institutionFormat.js';



export function SubTabs({ label, tabs }) {

  return <NavTabs label={label} variant="soft" className="ui-tabs--ruled" items={tabs.map((tab) => ({ to: tab.to, label: tab.label, end: tab.end !== false }))} />;

}



/** Pacientes: Listado y Transferencias (mismas pantallas de siempre, agrupadas). */

export function PatientsTabs() {

  const base = `/app/instituciones/${useParams().idInstitucion}/pacientes`;

  const { institution } = useOutletContext();

  const tabs = [{ to: base, label: 'Listado de pacientes' }, { to: `${base}/transferencias`, label: 'Transferencias', end: false }];

  // El análisis de mediciones es del operador responsable (propietario y moderador no acceden a mediciones individuales por su rol).

  if (institution.rolInstitucion === 'OPERADOR' && can(institution, 'GESTIONAR_PACIENTES')) tabs.splice(1, 0, { to: `${base}/analisis`, label: 'Análisis', end: false });

  // La reasignación de pacientes de operadores desvinculados la gestionan el propietario y el moderador (CONSULTAR_EQUIPO).

  if (can(institution, 'CONSULTAR_EQUIPO')) tabs.push({ to: `${base}/reasignaciones`, label: 'Sin operador asignado', end: false });

  // Indicadores de la sección (activos, sin operador y transferencias) arriba; después, las pestañas de siempre.

  return <><PatientIndicators institution={institution} /><SubTabs label="Secciones de pacientes" tabs={tabs} /></>;

}



/** Personal: Todos, Moderadores, Operadores e Invitaciones (el equipo lo consultan el propietario y el moderador). Las pestañas no se muestran en el perfil.

 * Cada página las ubica después de su resumen (`personnelTabs` del contexto): primero el resumen, luego las pestañas y al final la tabla. */

export function PersonnelLayout() {

  const context = useOutletContext();

  const { institution } = context;

  const { pathname } = useLocation();

  const canSeeTeam = can(institution, 'CONSULTAR_EQUIPO');
  if (!canSeeTeam && institution.rolInstitucion !== 'OPERADOR') return <Navigate to=".." replace />;

  const onProfile = /\/personal\/perfil\//.test(pathname);

  // Rutas absolutas: las pestañas se muestran dentro de cada página (rutas hijas), donde las relativas no apuntan al personal.

  const base = `/app/instituciones/${institution.idInstitucion}/personal`;

  const tabs = [

    { to: base, label: 'Todos', end: true },

    { to: `${base}/moderadores`, label: 'Moderadores', end: false },

    { to: `${base}/operadores`, label: 'Operadores', end: false },

    // Las invitaciones son del propietario y el moderador: el operador ve solo el personal activo.
    ...(canSeeTeam ? [{ to: `${base}/invitaciones`, label: 'Invitaciones', end: false }] : []),

  ];

  const personnelTabs = onProfile ? null : <SubTabs label="Secciones del personal" tabs={tabs} />;

  return <Outlet context={{ ...context, personnelTabs }} />;

}





/** Recursos: pestañas para cambiar entre Dispositivos y Matrices de estimación (según el rol), y la pantalla debajo. */
export function ResourcesLayout() {
  const context = useOutletContext();
  const base = `/app/instituciones/${context.institution.idInstitucion}`;
  const tabs = (institutionModules(context.institution).find((module) => module.key === 'recursos')?.children ?? [])
    .map((child) => ({ to: `${base}/${child.to}`, label: child.label, end: false }));
  return (
    <>
      {tabs.length > 1 && <SubTabs label="Secciones de recursos" tabs={tabs} />}
      <Outlet context={context} />
    </>
  );
}

/** /recursos: abre directamente la primera subsección de Recursos que el rol puede usar (los dispositivos, si los administra). */
export function ResourcesIndex() {
  const { institution } = useOutletContext();
  const base = `/app/instituciones/${institution.idInstitucion}`;
  const recursos = institutionModules(institution).find((module) => module.key === 'recursos');
  return recursos ? <Navigate to={`${base}/${recursos.to}`} replace /> : <Navigate to={base} replace />;
}
