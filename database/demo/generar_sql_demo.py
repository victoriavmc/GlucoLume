"""Genera el bloque de datos del script demo de T-SQL usando el seeder real (app.demo.seeder).

Flujo:
  1. Crea una base SQLite en memoria con el esquema de los modelos del backend.
  2. Ejecuta seeder.buildPlan (anchor = DATA_END_DATE, 22/12/2026 00:00) y seeder.apply: la carga real del seeder.
  3. Vuelca cada tabla a INSERT de T-SQL con el mismo formato del script viejo (CAST(N'..' AS DateTime2(3)), N'GUID', etc.).
  4. Reemplaza, en una copia del script viejo, el bloque de INSERTs (desde el primer INSERT hasta la sección de matriz).
     Todo lo demás (matriz, limpieza, validaciones) se copia tal cual. El script viejo NO se modifica.

Uso (desde database/demo/):  python generar_sql_demo.py cargar_datos_demo.sql cargar_datos_demo_22-12-2026.sql
Requiere las dependencias del backend (sqlalchemy, argon2) y el .env de la raíz del repo.
"""
from __future__ import annotations

import enum
import json
import os
import re
import sys
import uuid
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[2] / "backend"  # GlucoLume/backend
sys.path.insert(0, str(BACKEND))

from sqlalchemy import Date, DateTime, Numeric, create_engine, select  # noqa: E402
from sqlalchemy.dialects.mssql import BIT, DATETIME2, TIME, TINYINT, UNIQUEIDENTIFIER  # noqa: E402
from sqlalchemy.ext.compiler import compiles  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

from app.db.base import Base  # noqa: E402
from app.demo import seeder  # noqa: E402

# El esquema usa tipos de SQL Server; en SQLite (solo para generar datos) se compilan a sus equivalentes.
@compiles(UNIQUEIDENTIFIER, "sqlite")
def _uid(element, compiler, **kw):
    return "CHAR(36)"


@compiles(DATETIME2, "sqlite")
def _dt2(element, compiler, **kw):
    return "DATETIME"


@compiles(BIT, "sqlite")
def _bit(element, compiler, **kw):
    return "BOOLEAN"


@compiles(TINYINT, "sqlite")
def _tinyint(element, compiler, **kw):
    return "INTEGER"


@compiles(TIME, "sqlite")
def _time(element, compiler, **kw):
    return "TIME"


def coerce(value, column):
    """SQLite devuelve texto para algunos tipos de SQL Server: los llevo a su tipo Python."""
    if value is None:
        return None
    t = column.type
    if isinstance(t, UNIQUEIDENTIFIER) and not isinstance(value, uuid.UUID):
        return uuid.UUID(str(value))
    if isinstance(t, DateTime) and isinstance(value, str):
        return datetime.fromisoformat(value)
    if isinstance(t, Date) and isinstance(value, str):
        return date.fromisoformat(value)
    if isinstance(t, Numeric) and not isinstance(value, Decimal):
        return Decimal(str(value))
    return value

OLD = Path(sys.argv[1])
NEW = Path(sys.argv[2])
PLACEHOLDER_HASH_VAR = "@HashPassword"
AHORA_VAR = "@Ahora"  # SYSDATETIME() al ejecutar el script
AHORA_MARCA = datetime(2026, 12, 22, 0, 0, 0)  # "ahora" del seeder durante la generación (se reemplaza por @Ahora)


def loadSeeded():
    from sqlalchemy import CheckConstraint, text
    from sqlalchemy.schema import DefaultClause
    # Las CHECK de SQL Server usan funciones que SQLite no tiene: no afectan a la generación de datos.
    for table in Base.metadata.tables.values():
        for constraint in list(table.constraints):
            if isinstance(constraint, CheckConstraint):
                table.constraints.discard(constraint)
        for column in table.columns:
            if getattr(column, "computed", None) is not None:  # columnas calculadas de SQL Server (datediff_big, etc.)
                column.computed = None
            default = column.server_default
            if default is not None and getattr(default, "arg", None) is not None:
                # DEFAULT de T-SQL traducido a SQLite (los valores por defecto sí importan: el seeder no los fija todos)
                text_ = str(getattr(default.arg, "text", default.arg))
                text_ = re.sub(r"\bN'", "'", text_)
                text_ = re.sub(r"\b(getdate|sysutcdatetime|sysdatetime|getutcdate)\(\)", "CURRENT_TIMESTAMP", text_, flags=re.I)
                text_ = re.sub(r"\bnewid\(\)", "lower(hex(randomblob(16)))", text_, flags=re.I)
                column.server_default = DefaultClause(text(text_))
    from sqlalchemy import event
    from sqlalchemy.pool import StaticPool
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})

    @event.listens_for(engine, "connect")
    def _attachDbo(dbapiConnection, _record):  # el esquema usa el esquema "dbo"
        dbapiConnection.execute("ATTACH DATABASE ':memory:' AS dbo")

    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine)
    class _Passwords(dict):
        def __missing__(self, key):  # una contraseña temporal por cuenta: el hash real se reemplaza por @HashPassword
            return "Temporal-" + str(key) + "-Xq7!zP"
    passwords = _Passwords()
    seeder.nowForDb = lambda: AHORA_MARCA  # determinista: la carga no depende de la hora de generación
    with Session() as db:
        plan = seeder.buildPlan(db, passwords=passwords)
        if plan.bloqueado:
            raise SystemExit("Plan bloqueado: " + "; ".join(plan.bloqueos))
        seeder.apply(db, plan)
    return engine


def oldColumnLists(text: str) -> dict[str, list[str]]:
    """Columnas, en el orden del script viejo, de cada tabla."""
    cols: dict[str, list[str]] = {}
    for m in re.finditer(r"^INSERT INTO dbo\.(\w+) \(([^)]*)\) VALUES", text, re.M):
        cols.setdefault(m.group(1), [c.strip() for c in m.group(2).split(",")])
    return cols


def oldTableOrder(text: str) -> list[str]:
    """No se usa el orden intercalado del viejo: se agrupa por tabla en el orden de dependencias del viejo."""
    order: list[str] = []
    for m in re.finditer(r"^INSERT INTO dbo\.(\w+) ", text, re.M):
        if m.group(1) not in order:
            order.append(m.group(1))
    return order


def fmtString(value: str) -> str:
    return "N'" + value.replace("'", "''") + "'"


def fmtValue(value, column) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, enum.Enum):
        value = value.value
    if isinstance(value, bool):
        return "1" if value else "0"
    if isinstance(value, uuid.UUID):
        return fmtString(str(value))
    if isinstance(value, datetime) and value == AHORA_MARCA:
        return AHORA_VAR
    if isinstance(value, datetime):
        text = value.strftime("%Y-%m-%dT%H:%M:%S")
        if value.microsecond:
            text += "." + f"{value.microsecond:06d}"[:3]
        return f"CAST(N'{text}' AS DateTime2(3))"
    if isinstance(value, date):
        return f"CAST(N'{value.isoformat()}' AS Date)"
    if isinstance(value, Decimal):
        t = column.type
        precision = getattr(t, "precision", None) or 18
        scale = getattr(t, "scale", None)
        if scale is None:
            scale = max(0, -value.as_tuple().exponent)
        return f"CAST({value:.{scale}f} AS Decimal({precision}, {scale}))"
    if isinstance(value, float):
        return repr(value)
    if isinstance(value, int):
        return str(value)
    if isinstance(value, (dict, list)):
        return fmtString(json.dumps(value, ensure_ascii=False))
    return fmtString(str(value))


def dumpTable(conn, table, oldCols: list[str]) -> list[str]:
    byName = {c.name: c for c in table.columns}
    rows = []
    for row in conn.execute(select(table)).mappings():
        values = []
        for name in oldCols:
            column = byName.get(name)
            if column is None:
                values.append("NULL")
                continue
            if name == "passwordHash":
                values.append(PLACEHOLDER_HASH_VAR)
                continue
            values.append(fmtValue(coerce(row[name], column), column))
        rows.append("(" + ", ".join(values) + ")")
    return rows


def main() -> None:
    oldText = OLD.read_text(encoding="utf-8")
    cols = oldColumnLists(oldText)
    order = oldTableOrder(oldText)
    engine = loadSeeded()
    blocks: list[str] = []
    counts: dict[str, int] = {}
    with engine.connect() as conn:
        for name in order:
            table = Base.metadata.tables.get(f"dbo.{name}")
            if table is None:
                table = Base.metadata.tables.get(name)
            if table is None:
                raise SystemExit(f"Tabla sin modelo: {name}")
            rows = dumpTable(conn, table, cols[name])
            counts[name] = len(rows)
            head = f"INSERT INTO dbo.{name} ({', '.join(cols[name])}) VALUES\n"
            for start in range(0, len(rows), 500):
                chunk = rows[start:start + 500]
                blocks.append(head + ",\n".join(chunk) + ";")
    body = "\n".join(blocks) + "\n"

    # Bloque a reemplazar: desde el primer INSERT de datos hasta la línea "DECLARE @idMatrizADA".
    lines = oldText.split("\n")
    start = next(i for i, l in enumerate(lines) if l.startswith("-- Cuentas individuales"))  # antes: administrador glucolume (se conserva)
    end = next(i for i, l in enumerate(lines) if l.startswith("DECLARE @idMatrizADA"))
    before = lines[:start]
    after = lines[end:]
    newText = "\n".join(before) + "\n" + body + "\n" + "\n".join(after)

    # Encabezado: el histórico termina el 22/12/2026 14:00 (el resto del script no cambia).
    newText = newText.replace("Cierre el 16/12/2026 13:40", "Cierre el 22/12/2026 14:00")
    newText = newText.replace("16/12/2026", "22/12/2026")
    NEW.write_text(newText, encoding="utf-8", newline="\n")
    print("tablas:", counts)
    print("escrito:", NEW, NEW.stat().st_size)


if __name__ == "__main__":
    main()
