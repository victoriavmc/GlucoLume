import { Activity, Bell, Building2, ChevronDown, CircleHelp, ClipboardList, Cpu, House, Layers, LogOut, ShieldCheck, UserRound, Users, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext.jsx';
import { Logo } from '../components/Logo.jsx';
import { useUnreadNotifications } from '../notifications/UnreadNotificationsContext.js';
import { activeSection, institutionModules, useInstitutionNav } from '../pages/Account/institutions/institutionMenu.js';

// Solo secciones realmente funcionales. "Instituciones" solo para cuentas USUARIO_INSTITUCIONAL y
// "Grupo" solo para cuentas individuales (CONSUMIDOR_FINAL).
const PLATFORM_ACCOUNTS = ['MODERADOR_PLATAFORMA', 'ADMINISTRADOR_PLATAFORMA'];
const NAV_ITEMS = [
  { to: '/app/inicio', label: 'Inicio', icon: House },
  { to: '/app/instituciones', label: 'Instituciones', icon: Building2, accountType: 'USUARIO_INSTITUCIONAL' },
  { to: '/app/dispositivos', label: 'Dispositivos', icon: Cpu, accountType: PLATFORM_ACCOUNTS },
  { to: '/app/auditoria', label: 'Auditoría', icon: ClipboardList, accountType: 'ADMINISTRADOR_PLATAFORMA' },
  { to: '/app/matrices', label: 'Matrices globales', icon: Layers, accountType: PLATFORM_ACCOUNTS },
  { to: '/app/mediciones', label: 'Mediciones', icon: Activity, accountType: 'CONSUMIDOR_FINAL' },
  { to: '/app/grupo', label: 'Grupo', icon: Users, accountType: 'CONSUMIDOR_FINAL' },
  { to: '/app/notificaciones', label: 'Notificaciones', icon: Bell },
  { to: '/app/perfil', label: 'Perfil', icon: UserRound },
  { to: '/app/seguridad', label: 'Seguridad', icon: ShieldCheck },
  // Guía por tipo de cuenta: las cuentas de plataforma tienen su propio panel y no la ven.
  { to: '/app/ayuda', label: 'Ayuda', icon: CircleHelp, accountType: ['CONSUMIDOR_FINAL', 'USUARIO_INSTITUCIONAL'] },
];

export function displayName(user) {
  return [user?.nombre, user?.apellido].filter(Boolean).join(' ') || user?.usuario || user?.correoElectronico || '';
}

function initials(user) {
  const source = [user?.nombre, user?.apellido].filter(Boolean);
  const letters = source.length ? source.map((part) => part[0]) : [(user?.usuario || user?.correoElectronico || '?')[0]];
  return letters.join('').slice(0, 2).toUpperCase();
}

const INSTITUTION_STATES = { ACTIVA: 'Activa', INACTIVA: 'Inactiva', CERRADA: 'Cerrada' };

/**
 * Menú de la institución abierta: identificación (nombre y estado), las secciones y Configuración separada por un divisor.
 * Recursos es el único grupo desplegable: se abre solo al entrar a una de sus subsecciones y se puede contraer a mano.
 */
function InstitutionMenu({ institution, pathname }) {
  const modules = institutionModules(institution);
  const section = activeSection(modules, pathname, institution.idInstitucion);
  const base = `/app/instituciones/${institution.idInstitucion}`;
  const href = (to) => (to ? `${base}/${to}` : base);
  const main = modules.filter((module) => module.key !== 'administracion');
  const settings = modules.find((module) => module.key === 'administracion');
  const [resourcesOpen, setResourcesOpen] = useState(section.key === 'recursos');

  useEffect(() => {
    if (section.key === 'recursos') setResourcesOpen(true);
  }, [section.key]);

  return (
    <div className="inst-side">
      <div className="inst-card" title={institution.nombre}>
        <span className="inst-card-icon" aria-hidden="true"><Building2 size={18} /></span>
        <span className="inst-card-text">
          <b>{institution.nombre}</b>
          <small className={`inst-state${institution.estado === 'ACTIVA' ? ' is-on' : ' is-off'}`}>
            {INSTITUTION_STATES[institution.estado] ?? institution.estado}
          </small>
        </span>
      </div>
      <nav aria-label="Secciones de la institución">
        <ul className="inst-list">
          {main.map((module) => {
            const Icon = module.icon;
            const active = section.key === module.key;
            if (!module.children) {
              return (
                <li key={module.key}>
                  <Link to={href(module.to)} data-tour={`menu:${href(module.to)}`} className={`inst-link${active ? ' is-active' : ''}`} aria-current={active ? 'page' : undefined}>
                    <Icon size={18} aria-hidden="true" /><span>{module.label}</span>
                  </Link>
                </li>
              );
            }
            const panelId = `inst-children-${module.key}`;
            return (
              <li key={module.key}>
                <div className="inst-row">
                  <Link to={href(module.to)} className={`inst-link${active && !section.child ? ' is-active' : ''}`}
                    aria-current={active && !section.child ? 'page' : undefined}>
                    <Icon size={18} aria-hidden="true" /><span>{module.label}</span>
                  </Link>
                  <button type="button" className="inst-toggle" aria-expanded={resourcesOpen} aria-controls={panelId}
                    aria-label={`${resourcesOpen ? 'Ocultar' : 'Mostrar'} ${module.label}`} onClick={() => setResourcesOpen((open) => !open)}>
                    <ChevronDown size={18} aria-hidden="true" className={resourcesOpen ? 'is-open' : undefined} />
                  </button>
                </div>
                <div id={panelId} className={`inst-children${resourcesOpen ? ' is-open' : ''}`}>
                  <ul>
                    {module.children.map((child) => {
                      const childActive = section.child === child.key;
                      return (
                        <li key={child.key}>
                          <Link to={href(child.to)} data-tour={`menu:${href(child.to)}`} className={`inst-sublink${childActive ? ' is-active' : ''}`}
                            aria-current={childActive ? 'page' : undefined}>
                            {child.label}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </li>
            );
          })}
          {settings && (
            <>
              <li className="inst-divider" role="presentation" aria-hidden="true" />
              <li>
                <Link to={href(settings.to)} data-tour={`menu:${href(settings.to)}`} className={`inst-link${section.key === settings.key ? ' is-active' : ''}`}
                  aria-current={section.key === settings.key ? 'page' : undefined}>
                  <settings.icon size={18} aria-hidden="true" /><span>{settings.label}</span>
                </Link>
              </li>
            </>
          )}
        </ul>
      </nav>
    </div>
  );
}

export function Sidebar({ id, onClose, onPrefetch }) {
  const { account, logout } = useAuth();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(false);
  const user = account?.usuario;
  const { current } = useInstitutionNav();
  const { pathname } = useLocation();
  const { unread } = useUnreadNotifications();

  async function handleLogout() {
    setLeaving(true);
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <aside id={id} className="app-sidebar" aria-label="Menú principal">
      <div className="app-sidebar-head">
        <Logo to="/app/inicio" />
        <button type="button" className="app-sidebar-close" aria-label="Cerrar menú" onClick={onClose}>
          <X size={22} />
        </button>
      </div>

      <div className="app-user">
        <span className="app-avatar" aria-hidden="true">
          {initials(user)}
        </span>
        <span className="app-user-text">
          <b>{displayName(user)}</b>
          {user?.usuario && <small>@{user.usuario}</small>}
        </span>
      </div>

      <nav className="app-nav" aria-label="Secciones de la cuenta">
        <ul>
          {NAV_ITEMS.filter((item) => !item.accountType || [].concat(item.accountType).includes(user?.tipoCuenta)).map(({ to, label, icon: Icon }) => (
            <li key={to}>
              {/* Al apuntar o enfocar el enlace se descarga su pantalla: el clic la dibuja sin esperar la red (no se repite si ya está). */}
              <NavLink to={to} end={to === '/app/instituciones' && Boolean(current)} data-tour={`menu:${to}`}
                onMouseEnter={() => onPrefetch?.(to)} onFocus={() => onPrefetch?.(to)} onTouchStart={() => onPrefetch?.(to)}
                className={({ isActive }) => `app-nav-link${isActive || (current && to === '/app/instituciones') ? ' is-active' : ''}`}>
                <Icon size={20} aria-hidden="true" />
                {label}
                {to === '/app/notificaciones' && unread > 0 && (
                  <span className="app-nav-badge">{unread > 99 ? '99+' : unread}</span>
                )}
              </NavLink>
              {current && to === '/app/instituciones' && <InstitutionMenu institution={current} pathname={pathname} />}
            </li>
          ))}
        </ul>
      </nav>

      <button type="button" className="app-logout" onClick={handleLogout} disabled={leaving}>
        {leaving ? <span className="spinner" aria-hidden="true" /> : <LogOut size={20} aria-hidden="true" />}
        {leaving ? 'Cerrando sesión…' : 'Cerrar sesión'}
      </button>
    </aside>
  );
}
