# Device - Dispositivo
#
# La asignación institucional (idInstitucionAsignada, idInstitucionUsuarioResponsable,
# fechaAsignacionInstitucional) es una operación de negocio: solo lectura aquí.

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.utils.normalizers import normalizeStatus, normalizeUpper

ModeloSensor = Literal["MAX30100", "MAX30102"]
EstadoDispositivo = Literal["OPERATIVO", "EN_MANTENIMIENTO", "FUERA_DE_SERVICIO", "BAJA"]


class DeviceBase(BaseModel):
    # Nombre, modelo y firmware: textos técnicos/comerciales, se conservan tal cual.
    nombre: Annotated[str, Field(max_length=100)] | None = None
    modelo: Annotated[str, Field(max_length=100)] | None = None
    versionFirmware: Annotated[str, Field(max_length=50)] | None = None


class DeviceCreate(DeviceBase):
    model_config = ConfigDict(extra="forbid")

    # Código técnico único del dispositivo: no se normaliza.
    codigoDispositivo: Annotated[str, Field(max_length=100)]
    modeloSensor: ModeloSensor

    @field_validator("modeloSensor", mode="before")
    @classmethod
    def normalizarModeloSensor(cls, value):
        return normalizeUpper(value)


class DeviceUpdate(DeviceBase):
    model_config = ConfigDict(extra="forbid")

    estado: EstadoDispositivo | None = None

    @field_validator("estado", mode="before")
    @classmethod
    def normalizarEstado(cls, value):
        return normalizeStatus(value)


class DeviceRead(DeviceBase):
    model_config = ConfigDict(from_attributes=True)

    idDispositivo: uuid.UUID
    codigoDispositivo: str
    modeloSensor: ModeloSensor
    estado: EstadoDispositivo
    idInstitucionAsignada: uuid.UUID | None = None
    idInstitucionUsuarioResponsable: uuid.UUID | None = None
    fechaRegistro: datetime
    fechaAsignacionInstitucional: datetime | None = None

    @field_validator("modeloSensor", mode="before")
    @classmethod
    def normalizarModeloSensor(cls, value):
        return normalizeUpper(value)

    @field_validator("estado", mode="before")
    @classmethod
    def normalizarEstado(cls, value):
        return normalizeStatus(value)


# --- Contratos del inventario de dispositivos (/devices e /institutions/{id}/devices) ----------------------------
#
# Estados (CK_Dispositivo_estado): OPERATIVO, EN_MANTENIMIENTO, FUERA_DE_SERVICIO y BAJA. BAJA es el
# «descomisionado»: retiro definitivo y terminal. Conserva su institución de origen y la referencia histórica del
# responsable: sigue en el inventario de esa institución, sin acciones. El estado operativo NO es el
# estado de conexión: la base no guarda conectividad.

import re as _re  # noqa: E402

from pydantic import model_validator  # noqa: E402

EstadoOperativo = Literal["OPERATIVO", "EN_MANTENIMIENTO", "FUERA_DE_SERVICIO"]
DEVICE_CODE = _re.compile(r"^[A-Za-z0-9][A-Za-z0-9._:\-]{2,99}$")
ESTADO_ALIAS = {"DESCOMISIONADO": "BAJA"}


def _code(value):
    if not isinstance(value, str):
        return value
    value = value.strip()
    if not DEVICE_CODE.fullmatch(value):
        raise ValueError(
            "El código debe tener entre 3 y 100 caracteres: letras, números y . _ : - (sin espacios). Es el "
            "identificador del dispositivo, no el puerto COM."
        )
    return value


def _text(value):
    return (value.strip() or None) if isinstance(value, str) else value


class DeviceRegisterRequest(BaseModel):
    """Alta manual. La institución y el responsable solo los fija la plataforma (administrador); un propietario o
    moderador de institución registra siempre dentro de la suya (viene de la ruta, no del cuerpo)."""

    model_config = ConfigDict(extra="forbid")

    codigoDispositivo: str
    nombre: Annotated[str, Field(max_length=100)] | None = None
    modelo: Annotated[str, Field(max_length=100)] | None = None
    modeloSensor: ModeloSensor
    versionFirmware: Annotated[str, Field(max_length=50)] | None = None
    estado: EstadoOperativo = "OPERATIVO"
    idInstitucionAsignada: uuid.UUID | None = None
    idInstitucionUsuarioResponsable: uuid.UUID | None = None

    @field_validator("codigoDispositivo", mode="before")
    @classmethod
    def validarCodigo(cls, value):
        return _code(value)

    @field_validator("nombre", "modelo", "versionFirmware", mode="before")
    @classmethod
    def recortar(cls, value):
        return _text(value)

    @field_validator("modeloSensor", "estado", mode="before")
    @classmethod
    def normalizarCodigo(cls, value):
        return normalizeUpper(value)


class DeviceEditRequest(BaseModel):
    """Datos que se pueden modificar. El código identifica al dispositivo y no cambia; el firmware cambia hacia
    adelante: cada medición conserva el que tenía el dispositivo cuando se hizo."""

    model_config = ConfigDict(extra="forbid")

    nombre: Annotated[str, Field(max_length=100)] | None = None
    modelo: Annotated[str, Field(max_length=100)] | None = None
    modeloSensor: ModeloSensor | None = None
    versionFirmware: Annotated[str, Field(max_length=50)] | None = None

    @field_validator("nombre", "modelo", "versionFirmware", mode="before")
    @classmethod
    def recortar(cls, value):
        return _text(value)

    @field_validator("modeloSensor", mode="before")
    @classmethod
    def normalizarSensor(cls, value):
        return normalizeUpper(value) if isinstance(value, str) and value.strip() else None


class DeviceDeleteResult(BaseModel):
    """Resultado de eliminar un dispositivo: a dónde pasaron sus mediciones y sus vínculos de cuentas."""

    idDispositivo: uuid.UUID
    idDispositivoDestino: uuid.UUID | None = None
    medicionesTrasladadas: int
    # De ellas, las de cuentas individuales que pasaron a su dispositivo actual (el resto va a idDispositivoDestino).
    medicionesAlDispositivoActual: int = 0
    vinculosTrasladados: int


class DeviceStateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    estado: EstadoOperativo
    motivo: Annotated[str, Field(max_length=300)] | None = None

    @field_validator("estado", mode="before")
    @classmethod
    def normalizarEstado(cls, value):
        return normalizeUpper(value)

    @field_validator("motivo", mode="before")
    @classmethod
    def recortarMotivo(cls, value):
        return _text(value)


class DeviceAssignRequest(BaseModel):
    """Asignación a una institución (solo administrador de plataforma), con responsable opcional."""

    model_config = ConfigDict(extra="forbid")

    idInstitucion: uuid.UUID
    idInstitucionUsuarioResponsable: uuid.UUID | None = None


class DeviceResponsibleRequest(BaseModel):
    """Responsable institucional del dispositivo; null lo deja sin responsable."""

    model_config = ConfigDict(extra="forbid")

    idInstitucionUsuarioResponsable: uuid.UUID | None = None


class DeviceResolveRequest(BaseModel):
    """Identificación al conectarse (la envía el servicio de adquisición con lo que informa el firmware).

    `codigoDispositivo` es el identificador propio del dispositivo; NUNCA el puerto COM, que cambia entre conexiones.
    `idInstitucion` es el contexto de trabajo cuando quien mide es personal institucional.
    """

    model_config = ConfigDict(extra="forbid")

    codigoDispositivo: str
    modeloSensor: ModeloSensor
    versionFirmware: Annotated[str, Field(max_length=50)] | None = None
    idInstitucion: uuid.UUID | None = None

    @field_validator("codigoDispositivo", mode="before")
    @classmethod
    def validarCodigo(cls, value):
        return _code(value)

    @field_validator("modeloSensor", mode="before")
    @classmethod
    def normalizarSensor(cls, value):
        return normalizeUpper(value)

    @field_validator("versionFirmware", mode="before")
    @classmethod
    def recortar(cls, value):
        return _text(value)


class DeviceResponsible(BaseModel):
    idInstitucionUsuario: uuid.UUID
    nombre: str | None
    apellido: str | None
    activo: bool
    # Solo en el inventario global (plataforma); en una institución no se expone.
    correoElectronico: str | None = None


class DeviceInstitutionOption(BaseModel):
    """Institución elegible al asignar un dispositivo (solo administrador del sistema)."""

    idInstitucion: uuid.UUID
    nombre: str


class DevicePermissions(BaseModel):
    puedeEditar: bool
    puedeCambiarEstado: bool
    puedeAsignarInstitucion: bool
    puedeCambiarResponsable: bool
    puedeDesvincular: bool
    puedeDescomisionar: bool
    puedeVerMediciones: bool


class DeviceItem(BaseModel):
    idDispositivo: uuid.UUID
    codigoDispositivo: str
    nombre: str | None
    modelo: str | None
    modeloSensor: str
    versionFirmware: str | None
    estado: EstadoDispositivo
    idInstitucionAsignada: uuid.UUID | None
    # Solo lectura para esta institución: el equipo lo usan sus operadores pero está asignado a otra (no se informa a cuál).
    asignadoAOtraInstitucion: bool = False
    # Solo en el inventario global (el institucional ya está acotado a una institución).
    nombreInstitucion: str | None = None
    responsable: DeviceResponsible | None
    # Solo en el inventario global: cuántos usuarios tienen o usan el dispositivo (responsable, integrantes y cuentas individuales).
    cantidadUsuarios: int | None = None
    # Solo en el inventario global: el dispositivo está vinculado a al menos una cuenta individual.
    vinculadoCuentasIndividuales: bool = False
    # Solo en el inventario global: correos de las cuentas individuales vinculadas.
    correosIndividuales: list[str] = []
    fechaRegistro: datetime
    fechaAsignacionInstitucional: datetime | None
    # Operativo (estado OPERATIVO) no significa conectado: la conectividad real la informa la adquisición.
    disponibleParaMedir: bool
    esMio: bool = False


class DeviceRegistration(BaseModel):
    """Cómo y cuándo se dio de alta (de la auditoría). origen: CONEXION_OPERADOR (primera conexión de un operador),
    AUTOMATICO_PUENTE (alta automática del puente), MANUAL (alta administrativa desde el inventario) o VINCULACION_OPERADOR (un operador
    vinculó a la institución un dispositivo que existía sin institución)."""

    origen: str
    nombre: str | None = None
    apellido: str | None = None
    fecha: datetime
    medio: str | None = None


class IndividualAccountRef(BaseModel):
    """Cuenta individual vinculada a un dispositivo (solo en el inventario global, para la administración de la plataforma)."""

    nombre: str | None = None
    apellido: str | None = None
    correoElectronico: str | None = None


class DeviceDetail(DeviceItem):
    permisos: DevicePermissions
    medicionesRegistradas: int | None = None
    registro: DeviceRegistration | None = None
    # Solo inventario global: cuentas individuales vinculadas (vacío en la vista institucional).
    cuentasIndividuales: list[IndividualAccountRef] = []


class DevicePage(BaseModel):
    items: list[DeviceItem]
    total: int
    pagina: int
    tamanioPagina: int


class DeviceSummaryCounts(BaseModel):
    total: int
    operativos: int
    enMantenimiento: int
    fueraDeServicio: int
    descomisionados: int
    asignados: int
    sinAsignar: int
    # La base no guarda conectividad: no se informan conectados/desconectados hasta que exista ese dato real.
    conectividadDisponible: bool = False


class DeviceMeasurementItem(BaseModel):
    """Medición hecha con el dispositivo, sin datos del paciente: el firmware y el sensor son los de ese momento."""

    idMedicion: uuid.UUID
    fechaHoraInicio: datetime
    modoMedicion: str
    estadoMedicion: str
    versionFirmwareAlMomento: str | None
    modeloSensorAlMomento: str | None
    nombreInstitucion: str | None = None


class DeviceMeasurementPage(BaseModel):
    items: list[DeviceMeasurementItem]
    total: int
    pagina: int
    tamanioPagina: int


class DeviceUserFollowUp(BaseModel):
    """Seguimiento de un usuario vinculado al dispositivo: solo conteos por estado y fecha de la última medición (sin valores ni
    datos del paciente). `tipo`: INSTITUCIONAL (responsable) o INDIVIDUAL (cuenta vinculada, solo en plataforma)."""

    tipo: str
    idInstitucionUsuario: uuid.UUID | None = None
    nombre: str | None = None
    apellido: str | None = None
    correoElectronico: str | None = None
    total: int
    completadas: int
    canceladas: int
    invalidas: int
    enCurso: int
    ultimaMedicion: datetime | None = None
    primeraMedicion: datetime | None = None  # para la exportación: cuándo empezó a usarlo, si no hay fecha de registro por usuario
    registrado: datetime | None = None  # cuenta individual: fecha en que vinculó el dispositivo (institucional: no existe)


class DeviceResolveResult(BaseModel):
    dispositivo: DeviceItem
    creado: bool
    firmwareActualizado: bool
    disponibleParaMedir: bool
    motivoNoDisponible: str | None = None
    # No se afirma que esté conectado: eso lo determina el servicio de adquisición con la comunicación efectiva.
    conexionVerificada: bool = False


class DeviceExportRequest(BaseModel):
    """`SELECCION`: los dispositivos de `idsDispositivo` que la cuenta puede ver. `TODOS`: los que coinciden con los filtros del listado."""

    model_config = ConfigDict(extra="forbid")

    alcance: Literal["SELECCION", "TODOS"]
    idsDispositivo: list[uuid.UUID] = Field(default_factory=list, max_length=500)
    busqueda: str | None = Field(default=None, max_length=100)
    estado: str | None = Field(default=None, max_length=30)
    asignado: bool | None = None
    uso: Literal["INSTITUCION", "INDIVIDUAL"] | None = None


class DeviceUserRef(BaseModel):
    """Un usuario marcado en el detalle del dispositivo: institucional por `idInstitucionUsuario`, individual por `correoElectronico`."""

    model_config = ConfigDict(extra="forbid")

    tipo: Literal["INSTITUCIONAL", "INDIVIDUAL"]
    idInstitucionUsuario: uuid.UUID | None = None
    correoElectronico: str | None = Field(default=None, max_length=254)


class DeviceUsersExportRequest(BaseModel):
    """Usuarios seleccionados del dispositivo. Solo se exportan los que la cuenta ya ve en su seguimiento (nunca más)."""

    model_config = ConfigDict(extra="forbid")

    usuarios: list[DeviceUserRef] = Field(min_length=1, max_length=500)
