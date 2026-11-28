// Navegación horizontal de la institución (encabezado del panel): Resumen, Personal, Pacientes, Supervisión, Recursos y Auditoría.
// Cada enlace es una ruta real: la sección activa sale de la URL (aria-current="page"), así que también funciona con la URL directa.
// En pantallas angostas la fila se desplaza en horizontal, sin apilar ni ocultar opciones.

import { Link } from 'react-router-dom';

export function InstitutionNav({ base, tabs, activeKey, action }) {
  return (
    <nav className="inst-nav" aria-label="Navegación de la institución">
      <ul className="inst-nav-list">
        {tabs.map((tab) => {
          const active = tab.key === activeKey;
          return (
            <li key={tab.key}>
              <Link to={tab.to ? `${base}/${tab.to}` : base} className={`inst-nav-link${active ? ' is-active' : ''}`}
                aria-current={active ? 'page' : undefined}>
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
      {action && <div className="inst-nav-action">{action}</div>}
    </nav>
  );
}
