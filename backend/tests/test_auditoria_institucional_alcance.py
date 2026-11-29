# Alcance de la auditoría institucional: cada consulta (listado, resumen, detalle, filtros, paginación) queda limitada a la institución de
# la RUTA, validada en backend. Ver services/auditQuery.py (_scoped, requireOwner, _institutionFilters).
#
# Ejecutar desde backend/:
#     python -m pytest tests/test_auditoria_institucional_alcance.py -v

from sqlalchemy import select

from app.models.audit import Audit
from app.services import institution as institutions
from app.services.audit import registerEvent
from tests.test_audit_security import api, items, plant  # noqa: F401 - fixtures
from tests.test_audit import admin  # noqa: F401 - fixture
from tests.test_account_deletion import db, engine, mails  # noqa: F401 - fixtures
from tests.test_institutions import team  # noqa: F401 - fixture
from tests.test_matrices import north  # noqa: F401 - fixture


def ownPath(institucion, sufijo=""):
    return f"/api/v1/institutions/{institucion}/audit{sufijo}"


def ids(rows):
    return {row["idAuditoria"] for row in rows}


def registerLogin(db, user, *, institution=None):
    """Un inicio de sesión exitoso de una cuenta, con o sin institución registrada en el evento."""
    return plant(db, "LOGIN_LOCAL", resultado="EXITO", user=user, tipo="LOGIN", modulo="CUENTA", institution=institution)


def test_eventos_sin_contexto_institucional_no_se_exponen_aunque_su_autor_sea_del_personal(db, mails, team, api):
    # Histórico: el evento quedó sin idInstitucion (no se pudo determinar la institución). Aunque la cuenta sea integrante de
    # `team`, no se le atribuye a la institución: ni listado, ni resumen, ni detalle.
    legacy = registerLogin(db, team.operator, institution=None)
    owner = api(team.owner)
    assert legacy.idAuditoria not in ids(items(owner.get(ownPath(team.id, "?tamanioPagina=100"))))
    assert owner.get(ownPath(team.id, f"/events/{legacy.idAuditoria}")).status_code == 404
    summary = owner.get(ownPath(team.id, "/summary")).json()
    assert summary["total"] == len(items(owner.get(ownPath(team.id, "?tamanioPagina=100"))))


def test_la_actividad_individual_de_un_integrante_no_entra_en_la_auditoria_institucional(db, mails, team, api):
    # Un integrante con actividad individual (sin institución en el evento) no le suma eventos a la institución.
    individual = plant(db, "INICIAR_MEDICION", resultado="EXITO", user=team.operator, tipo="CRUD", modulo="MEDICIONES", institution=None)
    seen = ids(items(api(team.owner).get(ownPath(team.id, "?tamanioPagina=100"))))
    assert individual.idAuditoria not in seen


def test_un_evento_de_otra_institucion_no_aparece_aunque_su_autor_pertenezca_a_esta(db, mails, team, north, api):
    # El operador de `team` también actúa sobre `north`: su evento queda en north, nunca en team (se decide por la entidad, no por el usuario).
    invitation = institutions.invite(db, north.moderator, north.id, "OPERADOR", team.operator.correoElectronico,
                                     datos={"matriculaProfesional": "MP-77"})
    institutions.respondInvitation(db, team.operator, invitation.idInstitucionUsuario, accept=True)
    db.commit()
    registerEvent(db, "CRUD", "MODIFICAR_INSTITUCION", True, team.operator.idUsuario, "Institucion", north.id)
    db.commit()
    db.expire_all()
    mine = db.scalar(select(Audit).where(Audit.idRegistro == north.id, Audit.accion == "MODIFICAR_INSTITUCION"))
    assert mine is not None and mine.idInstitucion == north.id
    assert str(mine.idAuditoria) not in ids(items(api(team.owner).get(ownPath(team.id, "?tamanioPagina=100"))))
    assert api(team.owner).get(ownPath(team.id, f"/events/{mine.idAuditoria}")).status_code == 404


def test_manipular_el_identificador_institucional_no_cambia_el_ambito(db, mails, team, north, api):
    registerEvent(db, "CRUD", "MODIFICAR_INSTITUCION", True, team.owner.idUsuario, "Institucion", team.id)
    db.commit()
    registerEvent(db, "CRUD", "MODIFICAR_INSTITUCION", True, north.owner.idUsuario, "Institucion", north.id)
    db.commit()
    owner = api(team.owner)
    base = items(owner.get(ownPath(team.id, "?tamanioPagina=100")))
    for query in (f"?idInstitucion={north.id}", f"?idInstitucion={north.id}&modulo=INSTITUCIONES"):
        tampered = items(owner.get(ownPath(team.id, query + "&tamanioPagina=100")))
        assert ids(tampered) == ids(base)
        assert {row["idInstitucion"] for row in tampered} <= {str(team.id)}
    summary = owner.get(ownPath(team.id, f"/summary?idInstitucion={north.id}")).json()
    assert summary["total"] == len(base) and summary["porInstitucion"] == []


def test_un_evento_ajeno_no_se_abre_desde_la_ruta_de_otra_institucion(db, mails, team, north, api):
    registerEvent(db, "CRUD", "MODIFICAR_INSTITUCION", True, north.owner.idUsuario, "Institucion", north.id)
    db.commit()
    foreign = next(row for row in items(api(north.owner).get(ownPath(north.id, "?tamanioPagina=100")))
                   if row["accion"] == "MODIFICAR_INSTITUCION")
    # El propietario de `team` no obtiene el evento de `north`, ni por su ruta ni por la de `north`.
    assert api(team.owner).get(ownPath(team.id, f"/events/{foreign['idAuditoria']}")).status_code == 404
    assert api(team.owner).get(ownPath(north.id, f"/events/{foreign['idAuditoria']}")).status_code in (403, 404)
    assert api(team.owner).get(ownPath(north.id)).status_code in (403, 404)


def test_moderador_y_operador_no_consultan_ni_el_resumen_ni_el_detalle(db, mails, team, api):
    registerLogin(db, team.operator, institution=team.id)
    event = items(api(team.owner).get(ownPath(team.id, "?tamanioPagina=100")))[0]
    for actor in (team.moderator, team.operator):
        http = api(actor)
        assert http.get(ownPath(team.id)).status_code == 403
        assert http.get(ownPath(team.id, "/summary")).status_code == 403
        assert http.get(ownPath(team.id, f"/events/{event['idAuditoria']}")).status_code == 403


def test_el_resumen_cuadra_con_el_listado_y_con_el_estado_critico(db, mails, team, api):
    registerEvent(db, "CRUD", "REABRIR_INSTITUCION", True, team.owner.idUsuario, "Institucion", team.id)
    db.commit()
    registerEvent(db, "CRUD", "MODIFICAR_INSTITUCION", False, team.owner.idUsuario, "Institucion", team.id)
    db.commit()
    owner = api(team.owner)
    summary = owner.get(ownPath(team.id, "/summary")).json()
    listed = items(owner.get(ownPath(team.id, "?tamanioPagina=100")))
    assert summary["total"] == len(listed)
    assert summary["exitosos"] + summary["fallidos"] == summary["total"]
    assert summary["criticasAnalizadas"] + summary["criticasSinAnalizar"] == summary["criticas"] >= 1
    sinAnalizar = items(owner.get(ownPath(team.id, "?estadoCritico=CRITICA_SIN_ANALIZAR&tamanioPagina=100")))
    assert len(sinAnalizar) == summary["criticasSinAnalizar"]
    assert all(row["critica"] for row in sinAnalizar)
    # La paginación recorre exactamente el mismo conjunto que el resumen.
    paged = items(owner.get(ownPath(team.id, "?tamanioPagina=1&pagina=1")))
    assert len(paged) == 1 and paged[0]["idAuditoria"] in ids(listed)


def test_filtros_sin_coincidencias_responden_vacio_y_en_cero(db, mails, team, api):
    # Sin eventos que cumplan el filtro: listado y resumen vacíos (no se completa con eventos de otra institución).
    owner = api(team.owner)
    page = owner.get(ownPath(team.id, "?resultado=FALLO&tamanioPagina=100")).json()
    assert page["total"] == 0 and page["items"] == []
    assert owner.get(ownPath(team.id, "/summary?desde=2000-01-01&hasta=2000-01-02")).json()["total"] == 0
    assert owner.get(ownPath(team.id, "?desde=2000-01-01&hasta=2000-01-02")).json()["total"] == 0


def test_los_eventos_de_plataforma_que_afectan_la_institucion_van_marcados_y_sus_internos_no(db, mails, team, admin, api):
    registerEvent(db, "PERMISO", "REVOCAR_MODERADOR_PLATAFORMA", True, admin.idUsuario, "Usuario", admin.idUsuario, idInstitucion=team.id,
                  modulo="PLATAFORMA")
    db.commit()
    registerEvent(db, "CRUD", "MODIFICAR_INSTITUCION", True, admin.idUsuario, "Institucion", team.id)
    db.commit()
    owner = api(team.owner)
    rows = items(owner.get(ownPath(team.id, "?tamanioPagina=100")))
    assert all(row["modulo"] != "PLATAFORMA" for row in rows)
    admins = [row for row in rows if row["origenActor"] == "PLATAFORMA"]
    assert admins and all(row["accion"] == "MODIFICAR_INSTITUCION" for row in admins)
    assert admins[0]["ipOrigen"] is None and admins[0]["correoUsuario"] is None


def test_el_modulo_instituciones_siempre_pertenece_a_la_institucion_y_se_muestra(db, mails, team, api):
    # INSTITUCIONES no es un registro técnico: cada evento de ese módulo tiene idInstitucion (lo resuelve registerEvent desde la
    # entidad), así que la auditoría de la institución lo muestra, y nunca el de otra.
    registerEvent(db, "CRUD", "MODIFICAR_INSTITUCION", True, team.owner.idUsuario, "Institucion", team.id)
    db.commit()
    rows = items(api(team.owner).get(ownPath(team.id, "?modulo=INSTITUCIONES&tamanioPagina=100")))
    assert rows and all(row["modulo"] == "INSTITUCIONES" and row["idInstitucion"] == str(team.id) for row in rows)
