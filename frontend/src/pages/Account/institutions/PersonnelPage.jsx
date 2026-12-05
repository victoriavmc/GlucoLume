// Personal institucional: indicadores del equipo y la gestión de integrantes (Todos, Moderadores, Operadores e Invitaciones). Una fila por



// persona, con su rol y su estado actuales. Los filtros (búsqueda, estado), los indicadores y la paginación salen del backend (/personnel).



// Desde acá se agregan moderadores y operadores (según el permiso del rol) y se abre el perfil individual, donde se administra.



// La exportación tiene un único botón con formato y alcance. Los filtros y la página viven en la URL.







import { ChevronLeft, ChevronRight, Download, Search, UserCheck, UserPlus, Users, UsersRound, MailPlus } from 'lucide-react';



import { useEffect, useRef, useState } from 'react';



import { Link, useLocation, useOutletContext, useSearchParams } from 'react-router-dom';







import * as institutionsApi from '../../../api/institutionsApi.js';




import { Badge, toneFromClass } from '../../../components/Badge.jsx';



import { EmptyState } from '../../../components/EmptyState.jsx';



import { Alert, SelectField, TextField } from '../../../components/FormControls.jsx';



import { EXPORT_FORMATS } from '../../../utils/exportFormats.js';



import { saveBlob } from '../../../utils/downloadFile.js';



import { IndicatorStrip, number } from './institutionIndicators.jsx';



import { AddMemberForm, CONFIG } from './PersonnelForms.jsx';



import { ROLE_LABELS, can, personName } from './institutionFormat.js';



import { RELATION_STATES, initials, stateInfo, when } from './personnelFormat.js';



import './exportControls.css';



import './Personnel.css';







const PAGE_SIZE = 15;



const TITLES = { undefined: 'Integrantes', MODERADOR: 'Moderadores', OPERADOR: 'Operadores' };



const EMPTY = <span className="personnel-empty" aria-hidden="true">—</span>;







/** Valor no informado: guion visible y una aclaración para lectores de pantalla. */



function Value({ value, format = (v) => v }) {



  if (value === null || value === undefined || value === '') return <>{EMPTY}<span className="sr-only">Sin informar</span></>;



  return format(value);



}







/** Operador: botón para ver el correo de una persona. Cada vez que lo pide queda en la auditoría (la API lo registra). */
function RevealEmail({ institution, person }) {
  const [state, setState] = useState({ status: 'idle', email: null });

  const reveal = async () => {
    setState({ status: 'loading', email: null });
    try {
      const { correoElectronico } = await institutionsApi.revealPersonnelEmail(institution.idInstitucion, person.idInstitucionUsuario);
      setState({ status: 'shown', email: correoElectronico });
    } catch {
      setState({ status: 'error', email: null });
    }
  };

  if (state.status === 'shown') {
    return state.email ? <small>{state.email}</small> : <small className="is-empty">Sin correo informado</small>;
  }
  return (
    <div className="personnel-reveal">
      <button type="button" className="btn btn-outline" onClick={reveal} disabled={state.status === 'loading'}>
        {state.status === 'loading' ? 'Consultando…' : 'Ver correo'}
      </button>
      {state.status === 'error' && <small className="field-hint" role="alert">No se pudo mostrar el correo.</small>}
    </div>
  );
}

/** Persona: avatar con iniciales, nombre y correo en la misma celda. */



function PersonCell({ person, showEmail = true }) {



  return (



    <span className="person-cell">



      <span className="person-avatar-mini" aria-hidden="true">{initials(person)}</span>



      <span className="person-cell-text">



        <b>{person.nombreCompleto}</b>



        {showEmail && (person.correoElectronico ? <small>{person.correoElectronico}</small> : <small className="is-empty">Sin correo informado</small>)}



      </span>



    </span>



  );



}







/** Cierra un menú con Escape o con un clic fuera de él. */



function useDismiss(open, setOpen, ref) {



  useEffect(() => {



    if (!open) return undefined;



    const onKey = (event) => { if (event.key === 'Escape') setOpen(false); };



    const onClick = (event) => { if (ref.current && !ref.current.contains(event.target)) setOpen(false); };



    document.addEventListener('keydown', onKey);



    document.addEventListener('mousedown', onClick);



    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onClick); };



  }, [open, setOpen, ref]);



}







/** Un único botón «Exportar»: elegir formato y alcance (todos, filtrados o seleccionados). */



function ExportMenu({ format, setFormat, selectedCount, filtersActive, busy, onExport }) {



  const [open, setOpen] = useState(false);



  const ref = useRef(null);



  useDismiss(open, setOpen, ref);



  const run = (key) => { setOpen(false); onExport(key); };



  return (



    <div className="export-menu" ref={ref}>



      <button type="button" className="btn btn-primary" aria-haspopup="dialog" aria-expanded={open} disabled={busy} onClick={() => setOpen((value) => !value)}>



        <Download size={18} aria-hidden="true" /> Exportar



      </button>



      {open && (



        <div className="export-menu-panel" role="dialog" aria-label="Exportar integrantes">



          <fieldset className="export-menu-formats">



            <legend>Formato</legend>



            {EXPORT_FORMATS.map((item) => (



              <label key={item.value} className="export-menu-option">



                <input type="radio" name="formato-personal" value={item.value} checked={format === item.value} onChange={() => setFormat(item.value)} />



                {item.label}



              </label>



            ))}



          </fieldset>



          <div className="export-menu-scopes">



            <button type="button" className="btn btn-ghost" onClick={() => run('TODOS')}>Todos los integrantes</button>



            {filtersActive && <button type="button" className="btn btn-ghost" onClick={() => run('FILTRADOS')}>Resultados filtrados</button>}



            <button type="button" className="btn btn-ghost" disabled={selectedCount === 0} onClick={() => run('SELECCION')}>



              Registros seleccionados{selectedCount > 0 ? ` (${selectedCount})` : ''}



            </button>



          </div>



        </div>



      )}



    </div>



  );



}







export function PersonnelPage({ rol }) {



  const { institution, reload, handleOperationError, personnelTabs } = useOutletContext();



  const location = useLocation();




  const [searchParams, setSearchParams] = useSearchParams();



  const [role, setRole] = useState('');



  const [state, setState] = useState(searchParams.get('estado') ?? '');



  const [query, setQuery] = useState(searchParams.get('busqueda') ?? '');



  const [pagina, setPagina] = useState(Number(searchParams.get('pagina')) || 1);



  const [page, setPage] = useState(null);



  const [error, setError] = useState('');



  const [notice, setNotice] = useState('');



  const [adding, setAdding] = useState(null); // 'MODERADOR' | 'OPERADOR' | null



  const [version, setVersion] = useState(0);



  const [selected, setSelected] = useState(() => new Set()); // personas marcadas para exportar (solo de la página visible)



  const [exporting, setExporting] = useState(null); // clave de la exportación en curso: evita pedidos repetidos



  const [exportError, setExportError] = useState('');



  const [exportFormat, setExportFormat] = useState('csv');



  const effectiveRole = rol ?? role; // en las pestañas Moderadores y Operadores el rol lo fija la pestaña







  const filtersActive = Boolean(state || query);



  const params = { ...(effectiveRole ? { rol: effectiveRole } : {}), ...(state ? { estado: state } : {}), ...(query.trim() ? { busqueda: query.trim() } : {}) };







  // Los filtros del listado quedan en la URL.



  useEffect(() => {



    const shown = { ...(state ? { estado: state } : {}), ...(query.trim() ? { busqueda: query.trim() } : {}), ...(pagina > 1 ? { pagina } : {}) };



    setSearchParams(shown, { replace: true });



    // eslint-disable-next-line react-hooks/exhaustive-deps



  }, [state, query, pagina]);







  useEffect(() => {



    let active = true;



    setPage(null);



    setSelected(new Set()); // una selección no sobrevive a un cambio de filtros o de página



    const timer = setTimeout(() => {



      institutionsApi.listPersonnel(institution.idInstitucion, { ...params, pagina, tamanioPagina: PAGE_SIZE }).then(



        (result) => active && (setPage(result), setError('')),



        (loadError) => active && (setError(handleOperationError(loadError)), setPage({ items: [], total: 0, pagina: 1, tamanioPagina: PAGE_SIZE, resumen: null })),



      );



    }, query ? 250 : 0); // la búsqueda espera un instante para no consultar en cada tecla



    return () => { active = false; clearTimeout(timer); };



    // eslint-disable-next-line react-hooks/exhaustive-deps



  }, [institution.idInstitucion, effectiveRole, state, query, pagina, version]);







  const canAddModerator = can(institution, 'GESTIONAR_MODERADORES');



  const canAddOperator = can(institution, 'INCORPORAR_OPERADORES');



  const adders = [



    ['MODERADOR', canAddModerator], ['OPERADOR', canAddOperator],



  ].filter(([key, allowed]) => allowed && (!rol || rol === key));



  const summary = page?.resumen;



  const totalPages = page ? Math.max(1, Math.ceil(page.total / PAGE_SIZE)) : 1;



  // Exportar: lo ve quien consulta el equipo (propietario y moderador). La API lo vuelve a validar en cada pedido.



  const canExport = can(institution, 'CONSULTAR_EQUIPO');
  const canSeeTeam = canExport; // el operador ve el personal activo: sin invitaciones ni perfil



  const base = `/app/instituciones/${institution.idInstitucion}/personal`;



  const selectedIds = [...selected];



  const pageIds = page?.items.map((person) => person.idInstitucionUsuario) ?? [];



  const allOnPageSelected = pageIds.length > 0 && pageIds.every((id) => selected.has(id));







  function toggle(id) {



    setSelected((current) => {



      const next = new Set(current);



      if (next.has(id)) next.delete(id);



      else next.add(id);



      return next;



    });



  }







  function togglePage() {



    setSelected(allOnPageSelected ? new Set() : new Set(pageIds));



  }







  /** Alcance: TODOS (todo el equipo), FILTRADOS (lo que muestra la lista) o SELECCION (las personas marcadas). */



  async function handleExport(scope, ids = selectedIds) {



    const body = scope === 'SELECCION' ? { alcance: 'SELECCION', idsInstitucionUsuario: ids }



      : scope === 'FILTRADOS' ? { alcance: 'TODOS', ...params } : { alcance: 'TODOS' };



    setExporting(scope);



    setExportError('');



    setNotice('');



    try {



      const { blob, filename } = await institutionsApi.exportPersonnel(institution.idInstitucion, body, exportFormat);



      saveBlob(blob, filename);



      setNotice(`Exportación lista: ${filename}.`);



    } catch (failure) {



      setExportError(handleOperationError(failure));



    } finally {



      setExporting(null);



    }



  }







  function update(setter) {



    return (event) => {



      setter(event.target.value);



      setPagina(1);



    };



  }







  function clear() {



    setState('');



    setQuery('');



    setPagina(1);



  }







  async function handleAdded(added) {



    setAdding(null);



    setNotice(added.cuentaPendiente



      ? `Creamos la cuenta de ${personName(added)} y le enviamos el enlace de activación. Va a figurar activo cuando la active y acepte.`



      : `Invitación enviada a ${personName(added)}. Va a figurar activo cuando la acepte.`);



    setVersion((current) => current + 1);



    await reload();



  }







  return (



    <div className="personnel">



      <header className="personnel-head">



        <div className="personnel-head-text">



          <h2>Personal institucional</h2>



          <p>Moderadores, operadores e invitaciones. Cada incorporación respeta los cupos de la institución.</p>



        </div>



        {!adding && adders.length > 0 && (



          <div className="personnel-add">



            {adders.map(([key], index) => (



              <button key={key} type="button" className={`btn ${index === 0 ? 'btn-primary' : 'btn-outline'}`}



                onClick={() => { setNotice(''); setAdding(key); }}>



                <UserPlus size={18} aria-hidden="true" /> {CONFIG[key].addLabel}



              </button>



            ))}



          </div>



        )}



      </header>







      {summary ? (



        <IndicatorStrip label="Indicadores del personal" items={[



          { icon: UsersRound, label: 'Personal activo', value: number(summary.totalActivos),



            note: `${number(summary.propietariosActivos)} ${summary.propietariosActivos === 1 ? 'propietario' : 'propietarios'} · ${number(summary.moderadoresActivos)} ${summary.moderadoresActivos === 1 ? 'moderador' : 'moderadores'} · ${number(summary.operadoresActivos)} ${summary.operadoresActivos === 1 ? 'operador' : 'operadores'}` },



          { icon: UserCheck, label: 'Moderadores activos', value: number(summary.moderadoresActivos), to: `${base}/moderadores` },



          { icon: Users, label: 'Operadores activos', value: number(summary.operadoresActivos), to: `${base}/operadores` },



          ...(canSeeTeam ? [{ icon: MailPlus, label: 'Invitaciones pendientes', value: number(summary.invitacionesPendientes), to: `${base}/invitaciones` }] : []),



        ]} />



      ) : page === null ? <p className="field-hint" role="status">Cargando indicadores…</p> : null}







      {notice && <Alert kind="success">{notice}</Alert>}



      {error && <Alert>{error}</Alert>}



      {exportError && <Alert>{exportError}</Alert>}



      {canSeeTeam && !canAddOperator && rol === 'OPERADOR' && (



        <Alert kind="info">Los operadores los incorpora un moderador de la institución. Desde acá podés consultarlos y administrarlos.</Alert>



      )}



      {adding && (



        <AddMemberForm institution={institution} rol={adding} config={CONFIG[adding]} onAdded={handleAdded}



          onCancel={() => setAdding(null)} handleOperationError={handleOperationError} />



      )}







      <section className="panel personnel-panel" aria-labelledby={canSeeTeam ? 'personal-integrantes' : undefined} aria-label={canSeeTeam ? undefined : 'Personal activo'}>



        <div className="personnel-panel-head">



          {canSeeTeam && <h2 id="personal-integrantes">Integrantes</h2>}



          {canSeeTeam && page && page.total > 0 && <span className="audit-count">{number(page.total)} {page.total === 1 ? 'persona' : 'personas'}</span>}



          {canExport && page && page.total > 0 && (



            <ExportMenu format={exportFormat} setFormat={setExportFormat} selectedCount={selected.size} filtersActive={filtersActive}



              busy={exporting !== null} onExport={handleExport} />



          )}



        </div>



        {personnelTabs}







        <form className="personnel-filters" aria-label="Filtros de integrantes" onSubmit={(event) => event.preventDefault()}>



          <div className="personnel-search">



            <TextField label="Buscar" icon={Search} value={query} maxLength={100} onChange={update(setQuery)}



              placeholder={canSeeTeam ? "Nombre, apellido, correo, legajo o matrícula" : "Nombre o apellido"} />



          </div>



          {canSeeTeam && (<SelectField label="Estado" value={state} onChange={update(setState)}>



            <option value="">Todos los estados</option>



            {Object.entries(RELATION_STATES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}



          </SelectField>)}



          {filtersActive && <button type="button" className="btn btn-ghost" onClick={clear}>Limpiar filtros</button>}



        </form>







        {page === null ? (



          <p className="field-hint" role="status">Cargando integrantes…</p>



        ) : page.items.length === 0 ? (



          <EmptyState variant="framed" icon={Users} headingLevel={0}



            title={filtersActive ? 'No hay integrantes que coincidan con los filtros.' : (CONFIG[rol]?.empty ?? 'Todavía no hay integrantes en esta institución.')}



            description={filtersActive ? 'Probá con otra búsqueda o limpiá los filtros.' : undefined} />



        ) : (



          <>



            <div className="table-scroll">



              <table className="data-table personnel-table" aria-label="Integrantes de la institución">



                <thead>



                  <tr>



                    {canExport && (



                      <th scope="col" className="export-check-cell">



                        <input type="checkbox" className="export-check" checked={allOnPageSelected} onChange={togglePage}



                          aria-label="Seleccionar todas las personas de esta página" />



                      </th>



                    )}



                    <th scope="col">Integrante</th><th scope="col">Rol</th>{!canSeeTeam && <th scope="col">Correo electrónico</th>}{canSeeTeam && <th scope="col">Legajo</th>}{canSeeTeam && <th scope="col">Matrícula</th>}



                    {canSeeTeam && <th scope="col">Fecha de incorporación</th>}{canSeeTeam && <th scope="col">Fecha de baja</th>}{canSeeTeam && <th scope="col">Estado</th>}



                  </tr>



                </thead>



                <tbody>



                  {page.items.map((person) => {



                    const info = stateInfo(person);



                    return (



                      <tr key={person.idInstitucionUsuario}>



                        {canExport && (



                          <td data-label="Seleccionar" className="export-check-cell">



                            <input type="checkbox" className="export-check" checked={selected.has(person.idInstitucionUsuario)}



                              onChange={() => toggle(person.idInstitucionUsuario)} aria-label={`Seleccionar a ${person.nombreCompleto}`} />



                          </td>



                        )}



                        <th scope="row" data-label="Integrante">
                          {canSeeTeam ? (
                            <Link to={`${base}/perfil/${person.idInstitucionUsuario}`} state={{ from: location.pathname, search: location.search }} className="person-link">
                              <PersonCell person={person} showEmail={canSeeTeam} />
                            </Link>
                          ) : <PersonCell person={person} showEmail={false} />}
                        </th>



                        <td data-label="Rol">



                          <Badge tone="brand">{ROLE_LABELS[person.rolInstitucion]}</Badge>



                          {person.rolesAnteriores.length > 0 && (



                            <small className="person-before">Antes: {person.rolesAnteriores.map((r) => ROLE_LABELS[r]).join(', ')}</small>



                          )}



                        </td>
                        {!canSeeTeam && (
                          <td data-label="Correo electrónico"><RevealEmail institution={institution} person={person} /></td>
                        )}



                        {canSeeTeam && <td data-label="Legajo"><Value value={person.legajoInstitucional} /></td>}



                        {canSeeTeam && <td data-label="Matrícula"><Value value={person.matriculaProfesional} /></td>}



                        {canSeeTeam && <td data-label="Fecha de incorporación"><Value value={person.fechaIncorporacion} format={(v) => when(v)} /></td>}



                        {canSeeTeam && <td data-label="Fecha de baja">



                          {person.estadoRelacion === 'BAJA' && person.fechaBaja ? when(person.fechaBaja) : <span className="personnel-muted">Sin baja</span>}



                        </td>}



                        {canSeeTeam && <td data-label="Estado"><Badge tone={toneFromClass(info.tone)}>{info.label}</Badge></td>}






                      </tr>



                    );



                  })}



                </tbody>



              </table>



            </div>



            {page.total > PAGE_SIZE && (



              <nav className="pagination" aria-label="Páginas de integrantes">



                <button type="button" className="btn btn-ghost" disabled={pagina <= 1} onClick={() => setPagina((p) => p - 1)}>



                  <ChevronLeft size={16} aria-hidden="true" /> Anterior



                </button>



                <span>Página {page.pagina} de {totalPages} · {number(page.total)} personas</span>



                <button type="button" className="btn btn-ghost" disabled={pagina >= totalPages} onClick={() => setPagina((p) => p + 1)}>



                  Siguiente <ChevronRight size={16} aria-hidden="true" />



                </button>



              </nav>



            )}



          </>



        )}



      </section>



    </div>



  );



}



