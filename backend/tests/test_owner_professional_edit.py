# El propietario edita sus propios datos profesionales (legajo con ceros iniciales), sin cambiar su rol; otro rol no puede.
import pytest

from app.core.exceptions import AuthError
from app.services import institution as institutions
from tests.test_personnel_export import *  # noqa: F401,F403 - fixtures y helpers


def test_el_propietario_edita_su_legajo_con_ceros_y_su_rol_no_cambia(db, mails, team):
    own = relationOf(db, team, team.owner)
    institutions.updateMemberAdmin(db, team.owner, team.id, "PROPIETARIO", own.idInstitucionUsuario,
                                   {"legajoInstitucional": "000123", "funcionProfesional": "MEDICO"})
    db.refresh(own)
    assert own.legajoInstitucional == "000123"
    assert own.funcionProfesional == "MEDICO"
    assert own.rolInstitucion == "PROPIETARIO"


def test_un_moderador_no_edita_los_datos_del_propietario(db, mails, team):
    own = relationOf(db, team, team.owner)
    with pytest.raises(AuthError):
        institutions.updateMemberAdmin(db, team.moderator, team.id, "PROPIETARIO", own.idInstitucionUsuario, {"legajoInstitucional": "9"})


def test_la_ultima_modificacion_dice_quien_la_hizo(db, mails, team):
    from app.services import personnel

    own = relationOf(db, team, team.owner)
    institutions.updateMemberAdmin(db, team.owner, team.id, "PROPIETARIO", own.idInstitucionUsuario, {"legajoInstitucional": "77"})
    profile = personnel.getProfile(db, team.owner, team.id, own.idInstitucionUsuario)
    assert profile.fechaUltimaModificacion is not None
    assert profile.ultimaModificacionPor == "Victoria Cortés"
