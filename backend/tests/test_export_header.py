# Encabezado de las exportaciones de institución: primero la institución, después el banner y sus datos, y quién exporta.
import io
from datetime import datetime

import openpyxl

from app.services.exportHeader import ExportHeader
from app.services.institutionReport import reportFile
from app.services.tableExport import tableFile

HEADER = ExportHeader(
    nombre="Consultorio Norte",
    detalles=[("Identificador legal (CUIT)", "30712345671"), ("Tipo de institución", "Consultorio"), ("Descripción", ""),
              ("Propietario", "Victoria Cortés"), ("Correo del propietario", "duenia@example.com"),
              ("Fecha de creación", "01/10/2026"), ("Última actualización", "02/10/2026")],
    exportadoPor="Victoria Cortés", generado=datetime(2026, 10, 3, 9, 30),
)
SECTIONS = [("Cuentas, cupos y estado", ("Campo", "Valor"), [["Estado", "Activa"]])]


def test_csv_del_informe_empieza_por_la_institucion_y_sigue_con_sus_datos():
    content, name = reportFile("csv", "informe-x", "Informe", SECTIONS, datetime(2026, 10, 3), HEADER)
    lines = content.decode("utf-8-sig").splitlines()
    assert lines[0] == "Institución;Consultorio Norte"
    assert lines[1].startswith("Identificador legal (CUIT);")
    assert "Exportado por;Victoria Cortés" in lines
    assert name == "informe-x.csv"


def test_xlsx_lleva_el_banner_de_glucolume_debajo_del_nombre():
    content, _ = reportFile("xlsx", "informe-x", "Informe", SECTIONS, datetime(2026, 10, 3), HEADER)
    sheet = openpyxl.load_workbook(io.BytesIO(content)).active
    values = [c.value for row in sheet.iter_rows() for c in row]
    assert "Consultorio Norte" in values  # la institución figura en los datos del encabezado
    assert len(sheet._images) == 1  # el banner


def test_pdf_y_tabla_con_encabezado_se_generan():
    content, _ = reportFile("pdf", "informe-x", "Informe", SECTIONS, datetime(2026, 10, 3), HEADER)
    assert content.startswith(b"%PDF")
    content, name = tableFile("pdf", "personal", "Personal", ("Nombre",), [["Ana"]], datetime(2026, 10, 3), header=HEADER)
    assert content.startswith(b"%PDF") and name == "personal.pdf"
