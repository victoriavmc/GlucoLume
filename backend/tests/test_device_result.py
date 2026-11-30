# Resultado de pantalla del firmware (GlucoLume v1.1): lo que muestra el dispositivo en RESULTADO es lo que se guarda.

from datetime import datetime, timezone

import pytest

from app.acquisition.telemetry import FirmwareResult, Reading, Stable, TelemetryError, Unstable, evaluateStability, parseLine
from app.core.exceptions import AuthError
from app.models.measurement import Measurement
from app.services import telemetry as telemetryService
from tests.test_account_deletion import db, engine, mails, makeUser  # noqa: F401 - fixtures
from tests.test_glucose_mode import GLUCOSE, twoSexMatrix  # noqa: F401
from tests.test_measurements import addMatrix, consumer, device, expectError  # noqa: F401
from tests.test_telemetry import CODE, bridge, clock, freshHub, line, startFor  # noqa: F401


def resultLine(id=1, bpm=76, spo2=98, glu="112.0", **fields):
    """La línea que el firmware v1.1 manda mientras muestra un resultado (campos Res* al final)."""
    return line(**fields) + f",Resultado:{id},ResBPM:{bpm},ResSpO2:{spo2},ResGlu:{glu}"


def reading(at, glucosa=100.0, bpm=76.0, spo2=98.0, resultado=None):
    return Reading(bpm=bpm, spo2=spo2, glucosa=glucosa, origen="EXPERIMENTAL", indiceOptico=2.4, senalValida=True, dedo=True,
                   muestras=50, resultado=resultado, at=at, when=datetime.now(timezone.utc))


def test_parseLine_lee_el_resultado_que_muestra_el_firmware():
    assert parseLine(resultLine(id=3, bpm=80, spo2=97, glu="118.0")).resultado == FirmwareResult(id=3, bpm=80, spo2=97, glucosa=118.0)


def test_resultado_con_glucosa_NA_queda_sin_glucosa():
    assert parseLine(resultLine(glu="NA")).resultado.glucosa is None


def test_linea_sin_resultado_sigue_siendo_valida_y_no_tiene_resultado():
    assert parseLine(line()).resultado is None


@pytest.mark.parametrize("text", [
    line() + ",Resultado:1,ResBPM:80",  # incompleto
    line() + ",Resultado:0,ResBPM:80,ResSpO2:98,ResGlu:NA",  # número fuera de rango
    line() + ",Resultado:1,ResBPM:0,ResSpO2:98,ResGlu:NA",  # BPM cero no es un resultado
    line() + ",Resultado:1,ResBPM:80,ResSpO2:101,ResGlu:NA",  # SpO2 fuera de rango
])
def test_resultado_mal_formado_es_linea_corrupta(text):
    with pytest.raises(TelemetryError):
        parseLine(text)


def test_el_resultado_del_firmware_se_guarda_aunque_las_lecturas_en_vivo_varien():
    readings = [reading(at=100.0 + i, glucosa=g) for i, g in enumerate([70.0, 130.0, 90.0, 115.0, 75.0])]
    shown = FirmwareResult(id=1, bpm=76, spo2=98, glucosa=112.0)
    resultReading = reading(at=105.0, glucosa=112.0, resultado=shown)
    verdict = evaluateStability(readings, 106.0, requireGlucose=True, resultReading=resultReading)
    assert isinstance(verdict, Stable)
    assert (verdict.bpm, verdict.spo2, verdict.glucosa) == (76, 98.0, 112.0)


def test_sin_resultado_del_firmware_el_criterio_de_siempre_sigue_igual():
    readings = [reading(at=100.0 + i, glucosa=g) for i, g in enumerate([70.0, 130.0, 90.0, 115.0, 75.0])]
    assert isinstance(evaluateStability(readings, 106.0, requireGlucose=True), Unstable)


def test_resultado_sin_glucosa_en_modo_glucosa_no_se_guarda():
    shown = FirmwareResult(id=1, bpm=76, spo2=98, glucosa=None)
    readings = [reading(at=105.0, glucosa=None, resultado=shown)]
    verdict = evaluateStability(readings, 106.0, requireGlucose=True, resultReading=readings[0])
    assert isinstance(verdict, Unstable) and verdict.code == "GLUCOSA_NO_DISPONIBLE"


def test_se_guarda_el_resultado_que_muestra_el_dispositivo(db, mails, consumer, bridge, clock):  # noqa: F811
    user, profileId = consumer
    twoSexMatrix(db)
    dev = device(db, codigo=CODE)
    bridge.seconds(1, glu="100.0", origen="EXPERIMENTAL")
    started = startFor(db, user, profileId, dev, modoMedicion=GLUCOSE)
    for glu in ("100.0", "130.0", "90.0", "115.0", "70.0"):  # glucosa en vivo muy variable: el criterio propio no la aceptaría
        bridge.send([line(glu=glu, origen="EXPERIMENTAL")])
        clock.advance(1)
    with pytest.raises(AuthError):
        telemetryService.saveSession(db, user)
    bridge.send([resultLine(id=1, bpm=76, spo2=98, glu="112.0", origen="EXPERIMENTAL")])
    clock.advance(1)
    telemetryService.saveSession(db, user)
    db.expire_all()
    saved = db.get(Measurement, started.idMedicion)
    assert saved.estadoMedicion == "COMPLETADA"
    assert saved.frecuenciaCardiaca == 76 and float(saved.spo2) == 98.0 and float(saved.glucosaDispositivo) == 112.0
