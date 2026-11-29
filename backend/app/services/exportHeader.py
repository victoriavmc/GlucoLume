# ExportHeader - Encabezado común de las exportaciones de una institución (personal e informe de la plataforma), en CSV, Excel y PDF.
#
# Orden: primero el nombre de la institución, después el banner de GlucoLume (logo) y luego los datos de la institución: identificador
# legal, tipo, descripción, propietario, fecha de creación y última actualización. Al final, quién exporta y cuándo.
# El CSV no puede llevar imagen: el banner solo sale en Excel y PDF. Cambia la presentación, no los datos: lo que se muestra sale de la
# institución y de la cuenta que exporta, nunca de texto escrito a mano.

from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

from openpyxl.drawing.image import Image as XlsxImage
from openpyxl.styles import Alignment, Font
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Image, Paragraph, Spacer, Table, TableStyle
from sqlalchemy import select
from sqlalchemy.orm import Session
from xml.sax.saxutils import escape

from app.models.institutionUser import InstitutionUser
from app.models.user import User
from app.services.csvExport import csvDate, csvText

LOGO_PATH = Path(__file__).resolve().parents[1] / "assets" / "brand" / "logo.png"
_LOGO_RATIO = 248 / 335  # alto / ancho del banner
_TIPOS = {"CONSULTORIO": "Consultorio", "CLINICA": "Clínica", "HOSPITAL": "Hospital", "LABORATORIO": "Laboratorio", "OTRO": "Otro"}


@dataclass
class ExportHeader:
    nombre: str
    detalles: list[tuple[str, str]] = field(default_factory=list)  # (campo, valor) en orden
    exportadoPor: str = ""
    generado: datetime | None = None


def personName(nombre: str | None, apellido: str | None) -> str:
    return " ".join(part for part in (nombre, apellido) if part)


def ownerOf(db: Session, idInstitucion) -> tuple[str, str]:
    """Propietario activo de la institución: (nombre y apellido, correo)."""
    row = db.execute(
        select(User.nombre, User.apellido, User.correoElectronico)
        .select_from(InstitutionUser).join(User, User.idUsuario == InstitutionUser.idUsuarioInvitado)
        .where(InstitutionUser.idInstitucion == idInstitucion, InstitutionUser.rolInstitucion == "PROPIETARIO",
               InstitutionUser.estadoRelacion == "ACTIVO", User.estado != "ELIMINADO")
        .order_by(InstitutionUser.fechaInvitacion)).first()
    if row is None:
        return "", ""
    return personName(row.nombre, row.apellido), csvText(row.correoElectronico or "")


def institutionDetails(db: Session, institution) -> list[tuple[str, str]]:
    """Datos de la institución que van en el encabezado (sin identificadores internos)."""
    ownerName, ownerMail = ownerOf(db, institution.idInstitucion)
    return [
        (f"Identificador legal ({csvText(institution.tipoIdentificadorLegal)})", csvText(institution.identificadorLegal)),
        ("Tipo de institución", _TIPOS.get(institution.tipoInstitucion, csvText(institution.tipoInstitucion))),
        ("Descripción", csvText(institution.descripcion or "")),
        ("Propietario", ownerName),
        ("Correo del propietario", ownerMail),
        ("Fecha de creación", csvDate(institution.fechaCreacion)),
        ("Última actualización", csvDate(institution.fechaActualizacion)),
    ]


def exporterName(actor) -> str:
    return personName(getattr(actor, "nombre", None), getattr(actor, "apellido", None))


def _pairs(header: ExportHeader) -> list[tuple[str, str]]:
    pairs = [("Institución", csvText(header.nombre)), *header.detalles]
    if header.exportadoPor:
        pairs.append(("Exportado por", csvText(header.exportadoPor)))
    if header.generado:
        pairs.append(("Fecha de exportación", csvDate(header.generado)))
    return pairs


def csvHeaderRows(header: ExportHeader) -> list[list[str]]:
    return [[field, value] for field, value in _pairs(header)]


def xlsxHeader(sheet, header: ExportHeader, row: int, columns: int) -> int:
    """Escribe el encabezado en la hoja desde `row` y devuelve la primera fila libre (con una línea de aire)."""
    sheet.cell(row=row, column=1, value=header.nombre).font = Font(bold=True, size=14, color="B91C1C")
    row += 1
    if LOGO_PATH.exists():
        image = XlsxImage(str(LOGO_PATH))
        image.width, image.height = 300, int(300 * _LOGO_RATIO)
        sheet.add_image(image, f"A{row}")
        row += 1 + int(image.height / 20)  # cada fila mide unos 20 px
    for field, value in _pairs(header)[1:]:
        sheet.cell(row=row, column=1, value=field).font = Font(bold=True)
        sheet.cell(row=row, column=2, value=value).alignment = Alignment(vertical="top", wrap_text=True)
        row += 1
    return row + 1


def pdfHeader(header: ExportHeader, usable: float) -> list:
    styles = getSampleStyleSheet()
    name = ParagraphStyle("exportName", parent=styles["Heading1"], fontName="Helvetica-Bold", fontSize=15, leading=18, spaceAfter=4)
    field = ParagraphStyle("exportField", parent=styles["Normal"], fontName="Helvetica", fontSize=8, leading=10)
    label = ParagraphStyle("exportLabel", parent=field, fontName="Helvetica-Bold")
    story = [Paragraph(escape(header.nombre), name)]
    if LOGO_PATH.exists():
        width = min(usable * 0.45, 110 * mm)
        story.append(Image(str(LOGO_PATH), width=width, height=width * _LOGO_RATIO))
    story.append(Spacer(1, 4 * mm))
    rows = [[Paragraph(escape(f), label), Paragraph(escape(v), field)] for f, v in _pairs(header)[1:]]
    table = Table(rows, colWidths=[55 * mm, usable - 55 * mm])
    table.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LINEBELOW", (0, 0), (-1, -1), 0.25, colors.HexColor("#E5E7EB")),
        ("LEFTPADDING", (0, 0), (-1, -1), 2), ("RIGHTPADDING", (0, 0), (-1, -1), 2),
    ]))
    story += [table, Spacer(1, 6 * mm)]
    return story
