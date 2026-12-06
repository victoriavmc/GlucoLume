# IndividualDevice - Dispositivo vinculado a cada cuenta individual (una cuenta, UN dispositivo)
#
# La primera medición de una cuenta individual con un dispositivo lo deja vinculado a esa cuenta (dbo.VinculoCuentaDispositivo). Después,
# esa cuenta solo puede medir con ESE dispositivo: con otro se rechaza. Un mismo dispositivo puede estar vinculado a varias cuentas, y cada
# medición conserva su cuenta y su dispositivo, así que nada se mezcla. La vinculación es independiente de la asignación institucional,
# que no se toca. El vínculo no se muestra a la propia cuenta; el administrador lo ve en el inventario global, con una referencia corta
# de la cuenta (nunca su nombre ni su correo).
# Sin la tabla en la base instalada no se vincula nada y la medición sigue como siempre (schemaCompat.hasTable).

import time
import uuid
from datetime import datetime

from sqlalchemy import false, func, select, true
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import AuthError
from app.models.accountDeviceLink import AccountDeviceLink
from app.models.device import Device
from app.models.user import User
from app.services import device as deviceService
from app.services import schemaCompat
from app.services.audit import registerEvent
from app.utils.timeZone import nowForDb

TIPO_INDIVIDUAL = "CONSUMIDOR_FINAL"
ESTADO_OPERATIVO = "OPERATIVO"
MODELO_PRUEBA = "Arduino UNO + MAX30100 (prueba)"
TABLE = "VinculoCuentaDispositivo"
# Un Arduino recién conectado puede tardar en informar su ID propio (se repite cada 10 s): mientras esté dentro del mismo periodo de gracia
# que usa el alta automática, se espera antes de decidir. Así no se crea un dispositivo de prueba que después duplica al registro real.
IDENTITY_POLL_SECONDS = 0.5
# El ID se repite cada 10 s y el navegador lo entrega en lotes: 25 s cubren al menos dos repeticiones. (15 s no alcanzaban: el ID de la
# placa real llegó a los ~15 s y se creó un dispositivo de prueba duplicado.)
IDENTITY_WAIT_SECONDS = 25.0
LIST_LIMIT = 500


def _available(db: Session) -> bool:
    return schemaCompat.hasTable(db, TABLE)


def hasLinkTable(db: Session) -> bool:
    return _available(db)


def requireLinkedDevice(db: Session, actor, device: Device) -> None:
    """Cuenta individual: vincula el dispositivo la primera vez y después exige ese mismo. Sin tabla, no hace nada."""
    if actor.tipoCuenta != TIPO_INDIVIDUAL or not _available(db):
        return
    link = db.scalar(select(AccountDeviceLink).where(AccountDeviceLink.idUsuario == actor.idUsuario))
    if link is None:
        db.add(AccountDeviceLink(idUsuario=actor.idUsuario, idDispositivo=device.idDispositivo))
        db.flush()
        return
    if link.idDispositivo != device.idDispositivo:
        raise AuthError("DISPOSITIVO_YA_VINCULADO", "Tu cuenta ya tiene vinculado otro dispositivo: medí con ese.")


def linkedDeviceCount(db: Session) -> int | None:
    """Dispositivos vinculados a al menos una cuenta individual; None si la base no tiene la tabla todavía."""
    if not _available(db):
        return None
    return db.scalar(select(func.count(func.distinct(AccountDeviceLink.idDispositivo)))) or 0


def _auditDeclaredConfirmation(db: Session, actor, device: Device, identity: dict, reused: bool) -> None:
    """Confirmación manual de «Conectar dispositivo» cuando el Arduino NO informa ID propio (identidad DECLARADA): queda en la auditoría
    general (solo plataforma; la cuenta individual no puede consultarla). Se guarda cuenta, dispositivo lógico, tipo, código declarado y
    resultado: nunca credenciales ni datos personales."""
    if identity.get("nivel") != "DECLARADA":
        return  # con ID propio la identidad se verificó sola: no hay confirmación manual que auditar
    registerEvent(db, "CRUD", "CONFIRMAR_DISPOSITIVO_CONEXION", True, actor.idUsuario, "Dispositivo", device.idDispositivo,
                  modulo="DISPOSITIVOS", datosNuevos={"identificacion": "DECLARADA", "codigoDeclarado": identity.get("codigo"),
                                                     "confirmacionManual": True,
                                                     "origen": "CONEXION_CUENTA_INDIVIDUAL_PRUEBA", "reutilizado": reused},
                  observacion="Identidad física no verificable: la cuenta individual confirmó manualmente qué dispositivo es.")


def _awaitOwnIdentity(hub) -> dict:
    """Identidad del Arduino conectado. Si todavía no informó su ID propio, espera hasta LEGACY_REGISTRATION_GRACE_SECONDS desde este
    pedido (no desde que se conectó el puente: un puente conectado hace rato no debe saltarse la espera) y, si el ID llega, usa ese registro."""
    identity = hub.identity()
    bridge = hub.bridge
    if identity.get("nivel") == "FISICA" or bridge is None:
        return identity
    deadline = time.monotonic() + IDENTITY_WAIT_SECONDS
    while identity.get("nivel") != "FISICA" and time.monotonic() < deadline:
        time.sleep(IDENTITY_POLL_SECONDS)
        identity = hub.identity()
    return identity


def connectTestDevice(db: Session, actor) -> Device:
    """«Conectar dispositivo» de una cuenta individual de prueba. Sin cambios si el dispositivo vinculado está OPERATIVO (solo confirma que
    el Arduino conectado es ese registro). Si NO está operativo, crea un dispositivo de prueba nuevo (código único, generado por el sistema,
    OPERATIVO), lo vincula a la cuenta y deja el anterior intacto (estado, mediciones e historial). Requiere el puente conectado. El
    código generado identifica el registro de prueba: no reemplaza ninguna validación de identidad ni de autorización."""
    from app.acquisition.telemetry import hub  # import local: el módulo de adquisición importa servicios de medición

    if actor.tipoCuenta != TIPO_INDIVIDUAL:
        raise AuthError("PERMISO_INSUFICIENTE", "Solo las cuentas individuales conectan dispositivos de prueba.")
    if not _available(db):
        raise AuthError("NO_DISPONIBLE", "Los vínculos de dispositivos todavía no están disponibles en esta instalación.")
    if hub.deviceState() != "CONECTADO":
        raise AuthError("PUENTE_NO_CONECTADO", "Conectá el Arduino para continuar.")
    identity = _awaitOwnIdentity(hub)  # antes del bloqueo de la cuenta: no retiene la base mientras espera al Arduino
    # Arduino con ID propio: es un equipo físico. Si su código ya está en la base se usa ESE registro (cualquier cuenta puede conectarlo);
    # si no está, el puente lo da de alta una sola vez. Nunca se crea un dispositivo de prueba para un equipo físico.
    physical = _physicalFromIdentity(db, identity)
    # Serializa las conexiones de ESTA cuenta: dos pedidos simultáneos no crean dos dispositivos lógicos (el segundo ve el vínculo del primero).
    db.scalar(lockAccountQuery(actor.idUsuario))
    link = db.scalar(select(AccountDeviceLink).where(AccountDeviceLink.idUsuario == actor.idUsuario))
    current = db.get(Device, link.idDispositivo) if link is not None else None
    if physical is not None:
        # Un equipo asignado a una institución también lo usan las cuentas individuales: la asignación no las restringe.
        if physical.estado != ESTADO_OPERATIVO:
            raise AuthError("DISPOSITIVO_NO_DISPONIBLE",
                            "Este Arduino ya está registrado pero no está disponible para medir (fuera de servicio o descomisionado).")
        if link is None or link.idDispositivo != physical.idDispositivo:
            now = nowForDb()
            previous = link.idDispositivo if link is not None else None
            if link is None:
                link = AccountDeviceLink(idUsuario=actor.idUsuario, idDispositivo=physical.idDispositivo, fechaVinculo=now)
                db.add(link)
            else:
                link.idDispositivo = physical.idDispositivo
                link.fechaVinculo = now
            db.flush()
            registerEvent(db, "CRUD", "VINCULAR_CUENTA_DISPOSITIVO", True, actor.idUsuario, "VinculoCuentaDispositivo", link.idVinculo,
                          modulo="DISPOSITIVOS", datosPrevios={"idDispositivo": str(previous)} if previous else None,
                          datosNuevos={"idDispositivo": str(physical.idDispositivo), "origen": "CONEXION_CUENTA_INDIVIDUAL_FISICA"})
        db.commit()
        hub.confirm(actor.idUsuario, physical.idDispositivo)
        return physical
    if identity.get("nivel") == "FISICA":
        raise AuthError("DISPOSITIVO_NO_REGISTRADO", "No se pudo registrar el Arduino conectado. Volvé a conectarlo e intentá de nuevo.")
    if current is not None and current.estado == ESTADO_OPERATIVO:
        _auditDeclaredConfirmation(db, actor, current, identity, reused=True)
        db.commit()  # libera el bloqueo: se reutiliza el dispositivo lógico de la cuenta, sin crear otro
        hub.confirm(actor.idUsuario, current.idDispositivo)
        return current
    # Sin vínculo (primera conexión) o con un dispositivo que ya no está OPERATIVO: se registra uno nuevo. El anterior queda intacto.
    # Si otra conexión de la misma cuenta ganó la carrera (UQ por cuenta), se deshace esta y se reutiliza la que quedó.
    try:
        # Sin vínculo (primera conexión) o con un dispositivo que ya no está OPERATIVO: se registra uno nuevo. El anterior queda intacto.
        now = nowForDb()
        # El nombre lo informa el propio Arduino (NOMBRE=, firmware 1.4.0+); sin él queda el genérico.
        device = Device(codigoDispositivo=str(uuid.uuid4()), nombre=identity.get("nombre") or "Dispositivo de prueba",
                        modelo=MODELO_PRUEBA,
                        modeloSensor="MAX30100", estado=ESTADO_OPERATIVO)
        db.add(device)
        db.flush()
        previous = link.idDispositivo if link is not None else None
        if link is None:
            link = AccountDeviceLink(idUsuario=actor.idUsuario, idDispositivo=device.idDispositivo, fechaVinculo=now)
            db.add(link)
            db.flush()
        else:
            link.idDispositivo = device.idDispositivo
            link.fechaVinculo = now
        registerEvent(db, "CRUD", "REGISTRAR_DISPOSITIVO", True, actor.idUsuario, "Dispositivo", device.idDispositivo, modulo="DISPOSITIVOS",
                      datosNuevos={"modeloSensor": "MAX30100", "estado": ESTADO_OPERATIVO, "origen": "CONEXION_CUENTA_INDIVIDUAL_PRUEBA",
                                   "registroAutomatico": True, "idInstitucion": None})
        registerEvent(db, "CRUD", "VINCULAR_CUENTA_DISPOSITIVO", True, actor.idUsuario, "VinculoCuentaDispositivo", link.idVinculo,
                      modulo="DISPOSITIVOS", datosPrevios={"idDispositivo": str(previous)} if previous else None,
                      datosNuevos={"idDispositivo": str(device.idDispositivo), "origen": "CONEXION_CUENTA_INDIVIDUAL_PRUEBA"})
        _auditDeclaredConfirmation(db, actor, device, identity, reused=False)
        db.commit()
    except IntegrityError:
        db.rollback()
        winner = db.scalar(select(AccountDeviceLink).where(AccountDeviceLink.idUsuario == actor.idUsuario))
        existing = db.get(Device, winner.idDispositivo) if winner is not None else None
        if existing is None or existing.estado != ESTADO_OPERATIVO:
            raise
        hub.confirm(actor.idUsuario, existing.idDispositivo)
        return existing
    hub.confirm(actor.idUsuario, device.idDispositivo)
    return device


def _physicalFromIdentity(db: Session, identity: dict) -> Device | None:
    """Registro del Arduino conectado según su ID propio (FISICA). Si el código ya existe en la base se devuelve ese registro sin
    modificarlo; si no existe, el alta automática del puente lo registra una sola vez. Con identidad DECLARADA no hay equipo físico."""
    if identity.get("nivel") != "FISICA" or not identity.get("codigo"):
        return None
    return deviceService.registerFromBridge(db, identity["codigo"])


def lockAccountQuery(userId):
    """Bloqueo de la fila de la cuenta hasta el commit. SQLAlchemy NO traduce with_for_update() a SQL Server (lo ignora), así que se
    pide el hint de T-SQL explícitamente; en otros motores (pruebas SQLite) el hint no se usa."""
    return (select(User.idUsuario).where(User.idUsuario == userId)
            .with_hint(User.__table__, "WITH (UPDLOCK, ROWLOCK)", dialect_name="mssql"))


def ownLinkedDevice(db: Session, actor) -> Device | None:
    """El dispositivo lógico vinculado a la cuenta individual (None si no tiene o si la base no tiene la tabla)."""
    if not _available(db):
        return None
    link = db.scalar(select(AccountDeviceLink).where(AccountDeviceLink.idUsuario == actor.idUsuario))
    return db.get(Device, link.idDispositivo) if link is not None else None


def isOwnLinkedDevice(db: Session, actor, device: Device) -> bool:
    """¿Es ESTE dispositivo el vinculado a la cuenta? Solo esto autoriza medir con él (nunca el código físico del Arduino)."""
    linked = ownLinkedDevice(db, actor)
    return linked is not None and linked.idDispositivo == device.idDispositivo


def linked(db: Session, column):
    """Condición: el dispositivo de esa columna está vinculado a al menos una cuenta individual (sin la tabla, nunca)."""
    if not _available(db):
        return false()
    return column.in_(select(AccountDeviceLink.idDispositivo))


def notLinked(db: Session, column):
    """Condición: el dispositivo de esa columna NO está vinculado a ninguna cuenta individual (sin la tabla, siempre se cumple)."""
    if not _available(db):
        return true()
    return column.not_in(select(AccountDeviceLink.idDispositivo))


def isLinked(db: Session, idDispositivo) -> bool:
    """¿El dispositivo tiene al menos una cuenta individual vinculada? Sin la tabla, no."""
    if not _available(db):
        return False
    return db.scalar(select(func.count()).select_from(AccountDeviceLink).where(AccountDeviceLink.idDispositivo == idDispositivo)) > 0


def accountsOf(db: Session, idDispositivo) -> list[dict]:
    """Cuentas individuales vinculadas a un dispositivo: nombre, apellido y correo. Sin la tabla, ninguna."""
    if not _available(db):
        return []
    rows = db.execute(
        select(User.nombre, User.apellido, User.correoElectronico)
        .join(AccountDeviceLink, AccountDeviceLink.idUsuario == User.idUsuario)
        .where(AccountDeviceLink.idDispositivo == idDispositivo)
        .order_by(AccountDeviceLink.fechaVinculo)).all()
    return [{"nombre": r.nombre, "apellido": r.apellido, "correoElectronico": r.correoElectronico} for r in rows]


def listLinks(db: Session, actor) -> list[dict]:
    """Vínculos de cuentas individuales con cada dispositivo, para el inventario global. Cuenta por referencia corta, sin datos personales."""
    scope = deviceService.platformScope(db, actor)
    if not scope.can("ver"):
        raise AuthError("PERMISO_INSUFICIENTE", "No tenés permiso para ver el inventario de dispositivos.")
    if not _available(db):
        return []
    rows = db.execute(
        select(AccountDeviceLink.idUsuario, AccountDeviceLink.fechaVinculo, Device.idDispositivo, Device.codigoDispositivo, Device.nombre)
        .join(Device, Device.idDispositivo == AccountDeviceLink.idDispositivo)
        .order_by(Device.codigoDispositivo, AccountDeviceLink.fechaVinculo)
        .limit(LIST_LIMIT)).all()
    return [{"idDispositivo": row.idDispositivo, "codigoDispositivo": row.codigoDispositivo, "nombre": row.nombre,
             "cuentaRef": str(row.idUsuario)[-8:], "fechaVinculo": row.fechaVinculo} for row in rows]
