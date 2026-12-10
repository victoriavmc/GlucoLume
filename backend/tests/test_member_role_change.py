# Cambio de rol institucional: el propietario asigna moderador, operador o propietario a moderadores y operadores; un moderador, a otros
# moderadores y operadores. Nadie cambia su propio rol, y un operador con pacientes a cargo se reasigna antes.
import pytest

from app.core.exceptions import AuthError
from app.models.institutionUser import InstitutionUser
from app.services import institution as institutions
from tests.test_account_lifecycle import newPatient
from tests.test_institution_patients import addOperator
from tests.test_personnel_export import *  # noqa: F401,F403 - fixtures y helpers


def test_el_propietario_asigna_propietario_a_un_moderador(db, mails, team):
    link = relationOf(db, team, team.moderator).idInstitucionUsuario
    ownerLink = relationOf(db, team, team.owner).idInstitucionUsuario
    member = institutions.changeMemberRole(db, team.owner, team.id, link, "PROPIETARIO")
    assert member.rolInstitucion == "PROPIETARIO"
    assert reload(db, InstitutionUser, link).rolInstitucion == "PROPIETARIO"
    # Solo puede haber un propietario: el anterior pasa a moderador en la misma operación.
    assert reload(db, InstitutionUser, ownerLink).rolInstitucion == "MODERADOR"


def test_solo_queda_un_propietario_tras_la_transferencia(db, mails, team):
    from sqlalchemy import select

    link = relationOf(db, team, team.moderator).idInstitucionUsuario
    institutions.changeMemberRole(db, team.owner, team.id, link, "PROPIETARIO")
    owners = db.scalars(select(InstitutionUser).where(
        InstitutionUser.idInstitucion == team.id, InstitutionUser.rolInstitucion == "PROPIETARIO",
        InstitutionUser.estadoRelacion == "ACTIVO")).all()
    assert [o.idInstitucionUsuario for o in owners] == [link]


def test_un_moderador_no_asigna_propietario_ni_cambia_su_propio_rol(db, mails, team):
    own = relationOf(db, team, team.moderator).idInstitucionUsuario
    with pytest.raises(AuthError):
        institutions.changeMemberRole(db, team.moderator, team.id, relationOf(db, team, team.operator).idInstitucionUsuario, "PROPIETARIO")
    with pytest.raises(AuthError):
        institutions.changeMemberRole(db, team.moderator, team.id, own, "OPERADOR")


def test_un_operador_sin_pacientes_cambia_de_rol(db, mails, team):
    link = relationOf(db, team, team.operator).idInstitucionUsuario
    member = institutions.changeMemberRole(db, team.owner, team.id, link, "MODERADOR")
    assert member.rolInstitucion == "MODERADOR"


def test_un_operador_con_pacientes_no_cambia_de_rol_sin_reasignarlos(db, mails, team):
    link = relationOf(db, team, team.operator)
    newPatient(db, team, team.operator)
    error = expectError("PACIENTES_ASIGNADOS", institutions.changeMemberRole, db, team.owner, team.id, link.idInstitucionUsuario, "MODERADOR")
    assert "Reasigná antes" in error.message
    db.expire_all()
    assert db.get(InstitutionUser, link.idInstitucionUsuario).rolInstitucion == "OPERADOR"


def test_reasignar_y_cambiar_el_rol_es_una_sola_operacion(db, mails, team):
    from app.models.measurementProfile import MeasurementProfile
    from app.schemas.institution import MemberRoleRequest
    from app.schemas.offboarding import OffboardAssignment
    from app.services import operatorOffboarding as offboarding

    link = relationOf(db, team, team.operator)
    patient = newPatient(db, team, team.operator)
    target = addOperator(db, team)  # segundo operador activo: destino de la reasignación
    data = MemberRoleRequest(rolInstitucion="MODERADOR", asignaciones=[
        OffboardAssignment(idPerfilMedicion=patient.idPerfilMedicion, idOperadorNuevo=target.idInstitucionUsuario)])
    member = offboarding.changeRole(db, team.owner, team.id, link.idInstitucionUsuario, "MODERADOR", data)
    assert member.rolInstitucion == "MODERADOR"
    db.expire_all()
    assert db.get(MeasurementProfile, patient.idPerfilMedicion).idInstitucionUsuarioResponsable == target.idInstitucionUsuario


def test_la_ruta_de_cambio_de_rol_se_documenta_sin_errores():
    from app.main import app

    assert "/api/v1/institutions/{idInstitucion}/members/{idInstitucionUsuario}/rol" in app.openapi()["paths"]
