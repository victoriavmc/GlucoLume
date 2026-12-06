# Exportación del inventario de dispositivos (CSV, Excel y PDF): selección o listado filtrado, lo que cada cuenta ve, datos del
# dispositivo, y cada intento auditado. Ejecutar desde backend/:
#     python -m pytest tests/test_device_export.py -v

import csv
import io
import uuid

import pytest
from sqlalchemy import func, select

from app.core.exceptions import AuthError
from app.models.audit import Audit
from app.services import device as devices
from app.services import deviceExport
from app.services.deviceReport import PLATAFORMA_ENCABEZADOS
from tests.test_account_deletion import db, engine, mails, makeUser, reload  # noqa: F401 - fixtures
from tests.test_audit import admin, api  # noqa: F401 - fixtures
from tests.test_devices import register
from tests.test_institutions import team  # noqa: F401 - fixtures


def rowsOf(content: bytes) -> list[list[str]]:
    text = content.decode("utf-8")
    assert text.startswith("﻿"), "el CSV lleva BOM para que Excel reconozca las tildes"
    return list(csv.reader(io.StringIO(text[1:]), delimiter=";"))


def globalScope(db, actor):
    return devices.platformScope(db, actor)


def instScope(db, actor, idInstitucion):
    return devices.institutionScope(db, actor, idInstitucion)


def auditCount(db) -> int:
    db.expire_all()
    return db.scalar(select(func.count()).select_from(Audit))


@pytest.fixture
def inventory(db, mails, admin, team):
    """Tres dispositivos del inventario global y uno registrado por la propietaria de la institución."""
    first = devices.registerDevice(db, globalScope(db, admin), register("GL-0001"))
    second = devices.registerDevice(db, globalScope(db, admin), register("GL-0002", "MAX30100"))
    third = devices.registerDevice(db, globalScope(db, admin), register("GL-0003"))
    own = devices.registerDevice(db, instScope(db, team.owner, team.id), register("GL-INST-1"))
    return {"first": first, "second": second, "third": third, "own": own}


def test_todos_exporta_el_inventario_un_dispositivo_por_fila_con_la_cantidad_de_usuarios(db, mails, admin, inventory):
    content, filename = deviceExport.exportDevices(db, globalScope(db, admin), alcance="TODOS")
    rows = rowsOf(content)
    # Plataforma: solo estas columnas; la cantidad de usuarios, sin nombres (el inventario no asigna a nadie).
    assert rows[0] == list(PLATAFORMA_ENCABEZADOS)
    assert len(rows) == 5  # encabezado + 4 dispositivos, una fila por dispositivo
    assert {row[0] for row in rows[1:]} == {"GL-0001", "GL-0002", "GL-0003", "GL-INST-1"}
    cantidad = rows[0].index("Cantidad de usuarios que usan")
    assert all(row[cantidad].isdigit() for row in rows[1:])
    assert filename.startswith("dispositivos-") and filename.endswith(".csv")


def test_seleccion_exporta_solo_los_dispositivos_marcados(db, mails, admin, inventory):
    ids = [inventory["first"].idDispositivo, inventory["third"].idDispositivo]
    rows = rowsOf(deviceExport.exportDevices(db, globalScope(db, admin), alcance="SELECCION", ids=ids)[0])
    assert {row[0] for row in rows[1:]} == {"GL-0001", "GL-0003"}


def test_seleccion_vacia_no_exporta_filas(db, mails, admin, inventory):
    rows = rowsOf(deviceExport.exportDevices(db, globalScope(db, admin), alcance="SELECCION", ids=[])[0])
    assert rows == [list(deviceExport.COLUMNS)]


def test_todos_respeta_busqueda_y_estado_del_listado(db, mails, admin, inventory):
    devices.changeState(db, globalScope(db, admin), inventory["second"].idDispositivo, "EN_MANTENIMIENTO", None)
    by_code = rowsOf(deviceExport.exportDevices(db, globalScope(db, admin), alcance="TODOS", busqueda="GL-000")[0])
    assert {row[0] for row in by_code[1:]} == {"GL-0001", "GL-0002", "GL-0003"}
    by_state = rowsOf(deviceExport.exportDevices(db, globalScope(db, admin), alcance="TODOS", estado="EN_MANTENIMIENTO")[0])
    assert [row[0] for row in by_state[1:]] == ["GL-0002"]
    assert by_state[1][3] == "En mantenimiento"


def test_el_operador_exporta_solo_lo_que_ve_en_su_listado(db, mails, team, inventory):
    own = inventory["own"]
    devices.changeState(db, instScope(db, team.owner, team.id), own.idDispositivo, "EN_MANTENIMIENTO", None)
    owner_rows = rowsOf(deviceExport.exportDevices(db, instScope(db, team.owner, team.id), alcance="TODOS")[0])
    operator_rows = rowsOf(deviceExport.exportDevices(db, instScope(db, team.operator, team.id), alcance="TODOS")[0])
    assert [row[0] for row in owner_rows[1:]] == ["GL-INST-1"]
    assert operator_rows == [list(deviceExport.COLUMNS)]  # en mantenimiento: el operador no lo ve en el listado


def test_la_institucion_no_exporta_dispositivos_que_no_son_suyos(db, mails, team, inventory):
    rows = rowsOf(deviceExport.exportDevices(db, instScope(db, team.owner, team.id), alcance="SELECCION",
                                             ids=[inventory["first"].idDispositivo])[0])
    assert rows == [list(deviceExport.COLUMNS)]  # el de la plataforma no está asignado a la institución: no se filtra


def test_exportar_un_dispositivo_sale_con_sus_datos_y_nombre_del_codigo(db, mails, admin, inventory):
    content, filename = deviceExport.exportDevice(db, globalScope(db, admin), inventory["first"].idDispositivo, "csv")
    rows = rowsOf(content)
    assert ["Código", "GL-0001"] in rows and ["Estado operativo", "Operativo"] in rows
    assert filename.startswith("dispositivo-GL-0001-") and filename.endswith(".csv")


def test_exportar_usuarios_marcados_solo_sale_el_seleccionado(db, mails, team, inventory):
    """Usuarios marcados en el detalle: solo las filas de los marcados, con el mismo encabezado de usuarios."""
    from app.schemas.device import DeviceUserRef

    scope = instScope(db, team.owner, team.id)
    device = inventory["own"]
    responsable = devices.getDevice(db, scope, device.idDispositivo).responsable
    content, filename = deviceExport.exportDeviceUsers(
        db, scope, device.idDispositivo, [DeviceUserRef(tipo="INSTITUCIONAL", idInstitucionUsuario=responsable.idInstitucionUsuario)], "csv")
    text = content.decode("utf-8")
    rows = list(csv.reader(io.StringIO(text[1:]), delimiter=";"))
    header = rows[rows.index(["Usuarios del dispositivo"]) + 2]
    assert header == list(deviceExport.DEVICE_USER_COLUMNS)
    userRows = rows[rows.index(header) + 1:]
    assert len(userRows) == 1 and userRows[0][3] == "Institucional"
    assert filename.startswith("usuarios-dispositivo-GL-INST-1-") and filename.endswith(".csv")


def test_usuarios_marcados_que_no_ve_la_cuenta_no_salen(db, mails, admin, inventory):
    """Un marcado que no pertenece al dispositivo no aporta filas: nunca se exporta algo fuera del seguimiento."""
    from app.schemas.device import DeviceUserRef

    import uuid as uuidModule

    ajeno = DeviceUserRef(tipo="INSTITUCIONAL", idInstitucionUsuario=uuidModule.uuid4())
    text = deviceExport.exportDeviceUsers(db, globalScope(db, admin), inventory["first"].idDispositivo, [ajeno], "csv")[0].decode("utf-8")
    rows = list(csv.reader(io.StringIO(text[1:]), delimiter=";"))
    header = rows[rows.index(["Usuarios del dispositivo"]) + 2]
    assert rows[rows.index(header) + 1][0] == "Sin usuarios"


def test_el_dispositivo_de_otra_institucion_no_existe_para_la_propietaria(db, mails, admin, team, inventory):
    with pytest.raises(AuthError) as hidden:
        deviceExport.exportDevice(db, instScope(db, team.owner, team.id), inventory["first"].idDispositivo, "csv")
    assert hidden.value.code == "DISPOSITIVO_NO_ENCONTRADO"


def test_los_tres_formatos_salen_con_su_tipo_de_archivo(db, mails, admin, inventory):
    scope = globalScope(db, admin)
    csvContent, csvName = deviceExport.exportDevices(db, scope, alcance="TODOS", formato="csv")
    xlsxContent, xlsxName = deviceExport.exportDevices(db, scope, alcance="TODOS", formato="xlsx")
    pdfContent, pdfName = deviceExport.exportDevices(db, scope, alcance="TODOS", formato="pdf")
    assert csvName.endswith(".csv") and csvContent.startswith("﻿".encode("utf-8"))
    assert xlsxName.endswith(".xlsx") and xlsxContent.startswith(b"PK")
    assert pdfName.endswith(".pdf") and pdfContent.startswith(b"%PDF")


def test_cada_exportacion_queda_en_la_auditoria(db, mails, admin, inventory):
    before = auditCount(db)
    deviceExport.exportDevices(db, globalScope(db, admin), alcance="TODOS")
    assert auditCount(db) > before


def test_una_cuenta_sin_permiso_de_consulta_no_exporta(db, mails, team, inventory):
    stranger = makeUser(db, tipoCuenta="CONSUMIDOR_FINAL", email="paciente@example.com", usuario="paciente")
    with pytest.raises(AuthError):
        devices.platformScope(db, stranger)


def test_http_exporta_para_el_administrador_y_para_la_propietaria(db, mails, admin, team, inventory, api):
    ok = api(admin).post("/api/v1/devices/export?formato=xlsx", json={"alcance": "TODOS"})
    assert ok.status_code == 200
    assert ok.headers["content-type"].startswith("application/vnd.openxmlformats")
    assert ok.headers["content-disposition"].startswith("attachment; filename=")
    assert ok.headers["cache-control"] == "no-store"
    base = f"/api/v1/institutions/{team.id}/devices/export"
    assert api(team.owner).post(base, json={"alcance": "TODOS"}).headers["content-type"].startswith("text/csv")
    assert api(admin).post("/api/v1/devices/export", json={"alcance": "ROBOT"}).status_code == 422
    device = inventory["first"].idDispositivo
    single = api(admin).post(f"/api/v1/devices/{device}/export?formato=pdf")
    assert single.status_code == 200 and single.content.startswith(b"%PDF")


def test_el_inventario_muestra_cantidad_de_usuarios_sin_nombres_en_csv_excel_y_pdf(db, mails, admin, inventory):
    """Inventario: columna «Usuarios» (número) en los tres formatos; nunca nombres ni «Asignado a»."""
    import openpyxl

    scope = globalScope(db, admin)
    csvRows = rowsOf(deviceExport.exportDevices(db, scope, alcance="TODOS")[0])
    xlsxBytes, _ = deviceExport.exportDevices(db, scope, alcance="TODOS", formato="xlsx")
    book = openpyxl.load_workbook(io.BytesIO(xlsxBytes))
    headers = [[cell.value for cell in sheet[1]] for sheet in book.worksheets if sheet.max_row]
    assert any("Cantidad de usuarios que usan" in header for header in headers)
    for header in headers:
        assert "Responsable" not in header and "Asignado a" not in header and "Uso" not in header
        assert "Fecha de incorporación a la institución" not in header  # solo en la institución
    pdfBytes, _ = deviceExport.exportDevices(db, scope, alcance="TODOS", formato="pdf")
    assert pdfBytes.startswith(b"%PDF")
    assert csvRows[0] == list(PLATAFORMA_ENCABEZADOS)
    assert not any("incorporación" in cell or "incorporado" in cell.lower() for cell in csvRows[0])
    assert all(len(row) == len(csvRows[0]) for row in csvRows)


def test_exportar_un_dispositivo_trae_datos_arriba_y_usuarios_debajo(db, mails, admin, inventory):
    """Dispositivo específico: primero sus datos, después la tabla «Usuarios del dispositivo» (sin usuarios: una fila «Sin usuarios»)."""
    import openpyxl

    scope = globalScope(db, admin)
    device = inventory["first"]
    text = deviceExport.exportDevice(db, scope, device.idDispositivo, "csv")[0].decode("utf-8")
    rows = list(csv.reader(io.StringIO(text[1:]), delimiter=";"))
    labels = [row[0] for row in rows if row]
    assert labels[:8] == ["Identificador", "Código", "Nombre", "Modelo", "Sensor", "Firmware", "Estado operativo", "Registrado"]
    assert ["Usuarios del dispositivo"] in rows
    header = rows[rows.index(["Usuarios del dispositivo"]) + 2]
    assert header == list(deviceExport.DEVICE_USER_COLUMNS)
    assert "Fecha de incorporación" not in text
    assert rows[rows.index(header) + 1][0] == "Sin usuarios"
    xlsxBytes, _ = deviceExport.exportDevice(db, scope, device.idDispositivo, "xlsx")
    book = openpyxl.load_workbook(io.BytesIO(xlsxBytes))
    assert book.active["A1"].value == "Identificador"
    assert deviceExport.exportDevice(db, scope, device.idDispositivo, "pdf")[0].startswith(b"%PDF")
