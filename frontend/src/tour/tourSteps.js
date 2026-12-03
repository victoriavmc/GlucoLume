// Recorridos del Product Tour por rol. Función pura: decide qué pasos corresponden a una cuenta según su tipo, sus permisos
// y su institución. Cada paso abre una pantalla (`ruta`), señala su enlace del menú (`target`, data-tour="menu:<ruta>") y
// explica cómo se usa (`como`). El recorrido solo lee: no pulsa botones de acción ni cambia datos.

import { institutionModules } from '../pages/Account/institutions/institutionMenu.js';

export const TOUR_VERSION = 1;

export const TOUR_TYPES = {
  CLIENTE: 'cliente',
  INSTITUCIONAL: 'institucional',
  PLATAFORMA: 'plataforma',
};

const BIENVENIDA = {
  id: 'bienvenida',
  titulo: 'Bienvenida a GlucoLume',
  texto: 'En pocos pasos te mostramos cada sección y cómo usarla. Podés omitir el recorrido en cualquier momento y volver a verlo desde Ayuda.',
  como: [],
};

// Pasos comunes a todas las cuentas que cierran el menú.
const AYUDA_PASO = {
  id: 'ayuda',
  ruta: '/app/ayuda',
  target: 'menu:/app/ayuda',
  titulo: 'Ayuda',
  texto: 'La guía de uso de tu tipo de cuenta, tema por tema.',
  como: [
    'Elegí la pestaña de tu tipo de cuenta.',
    'Cada tema trae pasos, casos y una tabla de «Si algo no funciona».',
    'Desde acá podés repetir este recorrido cuando quieras.',
  ],
};

const NOTIFICACIONES_PASO = {
  id: 'notificaciones',
  ruta: '/app/notificaciones',
  target: 'menu:/app/notificaciones',
  titulo: 'Notificaciones',
  texto: 'Los avisos de tu cuenta y de tus espacios de trabajo.',
  como: [
    'Filtrá por todas, sin leer o por categoría.',
    'Tocá una notificación para marcarla como leída, o usá «Marcar todas como leídas».',
    'En Preferencias elegís si recibís cada aviso en la aplicación, por correo o en ambos.',
  ],
};

const PERFIL_PASO = {
  id: 'perfil',
  ruta: '/app/perfil',
  target: 'menu:/app/perfil',
  titulo: 'Perfil',
  texto: 'Tus datos personales.',
  como: [
    'Tocá Editar perfil y completá los datos que falten.',
    'La fecha de nacimiento y el sexo se usan para la referencia de glucosa.',
    'Guardá los cambios. El correo electrónico no se edita desde acá.',
  ],
};

const SEGURIDAD_PASO = {
  id: 'seguridad',
  ruta: '/app/seguridad',
  target: 'menu:/app/seguridad',
  titulo: 'Seguridad',
  texto: 'Cómo entrás a tu cuenta y cómo la protegés.',
  como: [
    'Activá la verificación en dos pasos escaneando el QR con tu app autenticadora.',
    'Guardá los códigos de recuperación: cada uno sirve una sola vez.',
    'Cambiá la contraseña en el bloque Contraseña. Pide la actual.',
  ],
};

const CLIENTE_STEPS = [
  BIENVENIDA,
  {
    id: 'inicio',
    ruta: '/app/inicio',
    target: 'menu:/app/inicio',
    titulo: 'Inicio',
    texto: 'Tu resumen: la última medición y la evolución reciente.',
    como: [
      'Mirá la evolución de tus últimos valores y cambiá el período si hace falta.',
      'La vista general reúne frecuencia cardíaca, saturación, glucosa estimada e índice óptico.',
      'Debajo están tus mediciones recientes: tocá una para ver su detalle.',
    ],
  },
  {
    id: 'mediciones',
    ruta: '/app/mediciones',
    target: 'menu:/app/mediciones',
    titulo: 'Mis mediciones',
    texto: 'Tu historial y tus gráficos.',
    como: [
      'Revisá el historial y filtrá los gráficos por período.',
      'Tocá una medición para ver su detalle. Las de glucosa muestran su comparación con tu referencia.',
      'Las mediciones de prueba (DEMO) se identifican aparte y no suman a tus indicadores.',
    ],
  },
  {
    id: 'nueva-medicion',
    ruta: '/app/mediciones/nueva',
    target: 'menu:/app/mediciones',
    titulo: 'Nueva medición',
    texto: 'Acá se mide con tu dispositivo GlucoLume.',
    como: [
      'Antes de medir: completá fecha de nacimiento y sexo en Perfil.',
      'Si falta la autorización para almacenar mediciones, te la pedimos ahí mismo antes de medir.',
      'Conectá el dispositivo y verificá que el estado sea Conectado.',
      'Elegí dispositivo, modo (Oximetría o Glucosa experimental) y alimentación.',
      'Tocá Iniciar medición, apoyá el dedo y esperá la señal estable. Después, Guardar medición o Cancelar.',
    ],
  },
  {
    id: 'grupo',
    ruta: '/app/grupo',
    target: 'menu:/app/grupo',
    titulo: 'Grupo familiar',
    texto: 'Compartí, si querés, parte de tus mediciones con tu grupo.',
    como: [
      'Creá un grupo (nombre de al menos 2 caracteres) o aceptá una invitación. Solo podés tener un grupo a la vez.',
      'Al unirte, todo lo que compartís arranca apagado.',
      'En Mi privacidad elegís qué ven los demás. En Integrantes revisás quién comparte qué.',
    ],
  },
  NOTIFICACIONES_PASO,
  PERFIL_PASO,
  SEGURIDAD_PASO,
  AYUDA_PASO,
];

// Texto de cada sección de una institución, por `key` del módulo (ver institutionMenu.js).
const TEXTOS_MODULO = {
  panel: {
    titulo: 'Resumen de la institución',
    texto: 'La actividad de la institución y tu trabajo en ella.',
    como: ['Las tarjetas y los accesos cambian según tu rol.'],
  },
  personal: {
    titulo: 'Personal',
    texto: 'Quién trabaja en la institución y con qué rol.',
    como: [
      'Tocá agregar, elegí el rol (moderador u operador) e ingresá el correo.',
      'La persona acepta la invitación desde Instituciones. Duran 7 días.',
      'En Invitaciones podés ver el estado, reenviar o cancelar cada una.',
    ],
  },
  pacientes: {
    titulo: 'Pacientes',
    texto: 'Los pacientes que atiende la institución.',
    como: [
      'Agregá un paciente con nombre y apellido. Documento, nacimiento y sexo son opcionales.',
      'Buscá y filtrá la lista. Editá los datos desde la ficha del paciente.',
      'Solo el operador responsable del paciente ve el botón Medir.',
      'Para cambiar de responsable, transferí el paciente; el destino lo acepta en Transferencias.',
    ],
  },
  supervision: {
    titulo: 'Supervisión',
    texto: 'La actividad de la institución y de su equipo.',
    como: ['Revisá quién hizo qué dentro de la institución.'],
  },
  dispositivos: {
    titulo: 'Dispositivos',
    texto: 'Los equipos GlucoLume de la institución.',
    como: ['Solo ves los dispositivos que tu rol puede usar.'],
  },
  matrices: {
    titulo: 'Matrices de estimación',
    texto: 'Las reglas de referencia que usa la estimación de glucosa.',
    como: ['El propietario y el moderador las administran. El operador las consulta.'],
  },
  'conectar-dispositivo': {
    titulo: 'Conectar dispositivo',
    texto: 'Vinculá tu equipo GlucoLume para medir a tus pacientes.',
    como: ['Verificá que el estado sea Conectado antes de medir.'],
  },
  auditoria: {
    titulo: 'Auditoría',
    texto: 'El registro de lo que se hizo en la institución.',
    como: [
      'Resumen, filtros y detalle de cada registro, con los cambios antes y después.',
      'Es de solo lectura y la ve solo el propietario.',
    ],
  },
  administracion: {
    titulo: 'Configuración',
    texto: 'Los datos de la institución.',
    como: ['Revisá la información, el rol y los cupos.', 'Podés modificar todo menos el CUIT.'],
  },
};

/** Un paso por cada sección del menú de la institución, según los permisos de la cuenta en ella. */
function pasosDeInstitucion(institucion) {
  const base = `/app/instituciones/${institucion.idInstitucion}`;
  const secciones = institutionModules(institucion).flatMap((modulo) => (modulo.children ? modulo.children : [modulo]));
  return secciones.map((modulo) => {
    const textos = TEXTOS_MODULO[modulo.key] ?? { titulo: modulo.label, texto: '', como: [] };
    const ruta = modulo.to ? `${base}/${modulo.to}` : base;
    return { id: `seccion-${modulo.key}`, ruta, target: `menu:${ruta}`, titulo: textos.titulo, texto: textos.texto, como: textos.como };
  });
}

const INSTITUCIONAL_BASE = [
  BIENVENIDA,
  {
    id: 'inicio',
    ruta: '/app/inicio',
    target: 'menu:/app/inicio',
    titulo: 'Inicio',
    texto: 'Tu actividad reciente y el estado de tu cuenta institucional.',
    como: [
      'Si tu cuenta no tiene institución, un aviso amarillo muestra el plazo para tener una (30 días).',
    ],
  },
  {
    id: 'instituciones',
    ruta: '/app/instituciones',
    target: 'menu:/app/instituciones',
    titulo: 'Instituciones',
    texto: 'Desde acá se gestionan tus instituciones.',
    como: [
      'Aceptá o rechazá las invitaciones recibidas. Duran 7 días.',
      'Si sos propietario/a, creá una institución con nombre, tipo, CUIT y descripción. El CUIT no se puede modificar.',
      'Abrí una institución: su menú aparece en la barra lateral, con las secciones de tu rol.',
    ],
  },
];

const INSTITUCIONAL_SIN_INSTITUCION = {
  id: 'sin-institucion',
  ruta: '/app/instituciones',
  target: 'menu:/app/instituciones',
  titulo: 'Tu institución',
  texto: 'Todavía no abriste ninguna institución.',
  como: ['Aceptá una invitación o creá la tuya para ver las secciones que tu rol permite.'],
};

/**
 * Recorrido que corresponde a la cuenta. `permisos`: permisos de plataforma (`me.permisos`) o `null`.
 * `institucion`: la institución que se recorre (objeto de getMyInstitutions) o `null` si no tiene ninguna.
 * Devuelve { id, titulo, steps } o null si el tipo de cuenta no tiene recorrido.
 */
export function tourFor({ tipoCuenta, permisos = [], institucion = null }) {
  if (tipoCuenta === 'CONSUMIDOR_FINAL') {
    return { id: TOUR_TYPES.CLIENTE, titulo: 'Recorrido de tu cuenta', steps: CLIENTE_STEPS };
  }
  if (tipoCuenta === 'USUARIO_INSTITUCIONAL') {
    const seccionesInstitucion = institucion ? pasosDeInstitucion(institucion) : [INSTITUCIONAL_SIN_INSTITUCION];
    const steps = [...INSTITUCIONAL_BASE, ...seccionesInstitucion, NOTIFICACIONES_PASO, PERFIL_PASO, SEGURIDAD_PASO, AYUDA_PASO];
    return { id: TOUR_TYPES.INSTITUCIONAL, titulo: 'Recorrido institucional', steps };
  }
  if (tipoCuenta === 'ADMINISTRADOR_PLATAFORMA' || tipoCuenta === 'MODERADOR_PLATAFORMA') {
    const steps = PLATAFORMA_STEPS.filter((step) => !step.permiso || permisos?.includes(step.permiso));
    return { id: TOUR_TYPES.PLATAFORMA, titulo: 'Recorrido de administración', steps };
  }
  return null;
}

const PLATAFORMA_STEPS = [
  BIENVENIDA,
  {
    id: 'dashboard',
    ruta: '/plataforma/dashboard',
    target: 'menu:/plataforma/dashboard',
    titulo: 'Dashboard general',
    texto: 'Indicadores generales de la plataforma y del uso del sistema.',
    como: ['Desde el menú entrás a cada sección de administración, según tus permisos.'],
  },
  {
    id: 'instituciones',
    ruta: '/plataforma/instituciones',
    target: 'menu:/plataforma/instituciones',
    permiso: 'SUPERVISAR_INSTITUCIONES',
    titulo: 'Instituciones',
    texto: 'Supervisá las instituciones, su estado y sus equipos.',
    como: ['Buscá una institución y revisá su estado.'],
  },
  {
    id: 'dispositivos',
    ruta: '/plataforma/dispositivos',
    target: 'menu:/plataforma/dispositivos',
    permiso: 'CONSULTAR_DISPOSITIVOS_GLOBALES',
    titulo: 'Dispositivos globales',
    texto: 'El inventario de equipos GlucoLume y su asignación.',
    como: ['Consultá cada equipo y a qué institución está asignado.'],
  },
  {
    id: 'matrices',
    ruta: '/plataforma/matrices',
    target: 'menu:/plataforma/matrices',
    permiso: 'GESTIONAR_MATRICES_GLOBALES',
    titulo: 'Matrices globales',
    texto: 'Las reglas de estimación que usan las mediciones de todo el sistema.',
    como: ['Cualquier cambio en una matriz afecta a todas las cuentas que la usan.'],
  },
  {
    id: 'auditoria',
    ruta: '/plataforma/auditoria',
    target: 'menu:/plataforma/auditoria',
    permiso: 'CONSULTAR_AUDITORIA_GLOBAL',
    titulo: 'Auditoría y seguridad',
    texto: 'El registro de acciones y eventos de seguridad.',
    como: ['Usá los filtros para buscar un evento y abrí su detalle.'],
  },
  {
    id: 'moderadores',
    ruta: '/plataforma/moderadores',
    target: 'menu:/plataforma/moderadores',
    permiso: 'GESTIONAR_MODERADORES',
    titulo: 'Moderadores del sistema',
    texto: 'Alta y gestión de las cuentas moderadoras.',
    como: ['Las cuentas moderadoras se gestionan desde esta pantalla.'],
  },
  {
    id: 'notificaciones',
    ruta: '/plataforma/notificaciones',
    target: 'menu:/plataforma/notificaciones',
    titulo: 'Notificaciones',
    texto: 'Los avisos de la administración y de tu cuenta.',
    como: ['Marcá como leídos los avisos que ya revisaste.'],
  },
  {
    id: 'seguridad',
    ruta: '/plataforma/seguridad',
    target: 'menu:/plataforma/seguridad',
    titulo: 'Seguridad y MFA',
    texto: 'La verificación en dos pasos, obligatoria para usar las funciones administrativas.',
    como: ['Activá la verificación en dos pasos antes de operar datos.'],
  },
];
