// Inicio de una cuenta institucional: lista de sus instituciones, con su rol y estado, y un acceso al panel de cada una.
// Los datos salen de /institutions/mine (la misma consulta de la pantalla Instituciones).

import { ArrowRight, Building2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import * as institutionsApi from '../../../api/institutionsApi.js';
import { Badge } from '../../../components/Badge.jsx';
import { Alert } from '../../../components/FormControls.jsx';
import { ROLE_LABELS, typeLabel } from '../institutions/institutionFormat.js';

const STATE_LABELS = { ACTIVA: 'Activa', INACTIVA: 'Pausada', CERRADA: 'Cerrada' };

export function InstitutionsList() {
  const [items, setItems] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    institutionsApi.getMyInstitutions().then(
      (result) => active && setItems(result),
      () => active && setFailed(true),
    );
    return () => { active = false; };
  }, []);

  return (
    <section className="panel home-institutions" aria-labelledby="home-instituciones">
      <div className="panel-title">
        <span className="panel-icon" aria-hidden="true"><Building2 size={20} /></span>
        <h2 id="home-instituciones">Tus instituciones</h2>
        <Link to="/app/instituciones" className="summary-link home-institutions-all">
          Ver todas <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
      {failed && <Alert>No pudimos cargar tus instituciones ahora.</Alert>}
      {!items && !failed && <p className="field-hint" role="status">Cargando instituciones…</p>}
      {items && items.length === 0 && <p className="field-hint">Todavía no formás parte de ninguna institución.</p>}
      {items && items.length > 0 && (
        <ul className="home-institution-list" aria-label="Tus instituciones">
          {items.map((institution) => (
            <li key={institution.idInstitucion}>
              <Link to={`/app/instituciones/${institution.idInstitucion}`} className="home-institution-link">
                <span className="home-institution-name">
                  <b>{institution.nombre}</b>
                  <small>{typeLabel(institution.tipoInstitucion)}</small>
                </span>
                <span className="home-institution-badges">
                  <Badge tone="brand" size="sm">{ROLE_LABELS[institution.rolInstitucion]}</Badge>
                  <Badge tone={institution.estado === 'ACTIVA' ? 'success' : 'warning'} size="sm" dot>
                    {STATE_LABELS[institution.estado] ?? institution.estado}
                  </Badge>
                </span>
                <ArrowRight size={18} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
