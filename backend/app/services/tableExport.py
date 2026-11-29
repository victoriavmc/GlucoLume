# TableExport - Formatos de descarga de una tabla: CSV (por defecto), Excel (.xlsx) y PDF
#
# Los tres formatos reciben las mismas columnas y las mismas celdas ya preparadas por csvExport (csvText / csvDate): cambia la
# presentación, no lo que sale. Lo llama el servicio que ya validó el permiso y abrió la auditoría de la exportación; este módulo no
# decide quién puede exportar.

import re
from datetime import datetime
from io import BytesIO
from typing import Literal
from xml.sax.saxutils import escape

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

from app.services import exportTemplate as plantilla
from app.services.csvExport import csvBytes, csvDate
from app.services.exportHeader import ExportHeader, csvHeaderRows, infoPairs, xlsxHeader

FormatoExportacion = Literal["csv", "xlsx", "pdf"]

_EXTENSIONES = {"csv": ".csv", "xlsx": ".xlsx", "pdf": ".pdf"}
_MEDIA_TYPES = {
    "csv": "text/csv; charset=utf-8",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "pdf": "application/pdf",
}
_CARACTERES_NO_PERMITIDOS_EN_HOJA = re.compile(r"[\\/*?:\[\]]")  # Excel no admite estos caracteres en el nombre de una hoja
_ANCHO_MAXIMO_EXCEL = 60  # caracteres
_TAMANO_CELDA_PDF = 7  # puntos
_PADDING_CELDA_PDF = 8  # puntos que se suman al ancho de texto de cada columna (márgenes de la celda y un poco de aire)
_ANCHO_DESEADO_MAXIMO_PDF = 220  # puntos: una columna de texto largo no reclama más que esto
_TEXTO_SIN_ESPACIOS_LARGO = 20  # desde acá, un texto sin espacios (un enlace, por ejemplo) se corta dentro de la celda


def mediaTypeOf(formato: str) -> str:
    return _MEDIA_TYPES[formato]


def tableFile(formato: str, nombreBase: str, titulo: str, columns: tuple[str, ...], rows, generado: datetime,
              header: ExportHeader | None = None) -> tuple[bytes, str]:
    """(contenido, nombre del archivo) de la tabla en el formato pedido. `nombreBase` lleva la fecha y la extensión se agrega acá.
    `header` (institución, banner, datos y quién exporta) va antes de la tabla en cada formato."""
    if formato == "csv":
        content = csvBytes(columns, rows, preamble=csvHeaderRows(header) if header else ())
    elif formato == "xlsx":
        content = _xlsxBytes(titulo, columns, rows, header)
    elif formato == "pdf":
        content = _pdfBytes(titulo, columns, rows, generado, header)
    else:
        raise ValueError(f"Formato de exportación desconocido: {formato}")
    return content, nombreBase + _EXTENSIONES[formato]


def _xlsxBytes(titulo: str, columns: tuple[str, ...], rows, header: ExportHeader | None = None) -> bytes:
    book = Workbook()
    book.properties.creator = "GlucoLume"
    sheet = book.active
    sheet.title = _CARACTERES_NO_PERMITIDOS_EN_HOJA.sub(" ", titulo)[:31] or "Datos"
    first = xlsxHeader(sheet, header, 1, len(columns)) if header else 1  # fila del encabezado de la tabla
    for index, column in enumerate(columns, start=1):
        sheet.cell(row=first, column=index, value=column)
    for offset, row in enumerate(rows, start=1):
        for index, value in enumerate(row, start=1):
            sheet.cell(row=first + offset, column=index, value=value)
    for index in range(1, len(columns) + 1):
        cell = sheet.cell(row=first, column=index)
        cell.font = Font(bold=True)
        cell.fill = PatternFill("solid", fgColor="DCE6F1")
        cell.alignment = Alignment(vertical="center", wrap_text=True)
    sheet.freeze_panes = f"A{first + 1}"
    last = first + len(rows)
    sheet.auto_filter.ref = f"A{first}:{get_column_letter(len(columns))}{max(last, first)}"
    for index, column in enumerate(columns):
        longest = max([len(column)] + [len(str(row[index])) for row in rows])
        sheet.column_dimensions[get_column_letter(index + 1)].width = min(max(longest + 2, 12), _ANCHO_MAXIMO_EXCEL)
    buffer = BytesIO()
    book.save(buffer)
    return buffer.getvalue()


def _pdfBytes(titulo: str, columns: tuple[str, ...], rows, generado: datetime, header: ExportHeader | None = None) -> bytes:
    """PDF con la plantilla institucional compartida: banner, título, datos de la institución, tabla y pie."""
    contenido = plantilla.bloquesInstitucion("Reporte de integrantes institucionales", infoPairs(header) if header else [])
    contenido += plantilla.bloqueTabla("Integrantes de la institución", columns, [list(row) for row in rows])
    return plantilla.pdfDocument(titulo, "Personal institucional", "Personal institucional", generado, contenido)
