// Recorrido de cada sección (pantalla). Se ofrece desde el encabezado de la página con «Recorrido de esta sección».
// Cada sección se reconoce por su ruta. Los pasos resaltan el encabezado (data-tour="pagina-titulo") y explican cómo se usa.
// Es función pura: no navega ni pulsa botones.

const SECCIONES = [
  // Cuenta individual
  {
    id: 'inicio', patron: /^\/app\/inicio$/, titulo: 'Inicio',
    texto: 'Tu resumen: la última medición y la evolución reciente.',
    como: ['Cambiá el período de los gráficos si no ves datos.', 'La vista general reúne frecuencia cardíaca, saturación, glucosa estimada e índice óptico.', 'Tocá una medición reciente para ver su detalle.'],
  },
  {
    id: 'mediciones', patron: /^\/app\/mediciones$/, titulo: 'Mis mediciones',
    texto: 'Tu historial y tus gráficos.',
    como: ['Filtrá el historial y revisá los gráficos por período.', 'Tocá una medición para ver su detalle.', 'Para medir, usá Nueva medición.'],
  },
  {
    id: 'nueva-medicion', patron: /^\/app\/mediciones\/nueva/, titulo: 'Nueva medición',
    texto: 'Medí con tu dispositivo GlucoLume.',
    como: [
      'Antes de medir: completá fecha de nacimiento y sexo en Perfil.',
      'Si falta la autorización para almacenar mediciones, te la pedimos ahí mismo antes de medir.',
      'Conectá el dispositivo y verificá que el estado sea Conectado.',
      'Elegí dispositivo, modo (Oximetría o Glucosa experimental) y alimentación.',
      'Tocá Iniciar medición, apoyá el dedo y esperá la señal estable. Después, Guardar medición o Cancelar.',
    ],
  },
  {
    id: 'grupo', patron: /^\/app\/grupo/, titulo: 'Grupo familiar',
    texto: 'Compartí, si querés, parte de tus mediciones con tu grupo.',
    como: ['Creá un grupo (nombre de al menos 2 caracteres) o aceptá una invitación. Solo podés tener un grupo a la vez.', 'Al unirte, todo lo que compartís arranca apagado.', 'En Mi privacidad elegís qué ven los demás. En Integrantes revisás quién comparte qué.'],
  },
  {
    id: 'notificaciones', patron: /^\/app\/notificaciones/, titulo: 'Notificaciones',
    texto: 'Los avisos de tu cuenta y de tus espacios de trabajo.',
    como: ['Filtrá por todas, sin leer o por categoría.', 'Tocá una notificación para marcarla como leída, o usá «Marcar todas como leídas».', 'En Preferencias elegís si recibís cada aviso en la aplicación, por correo o en ambos.'],
  },
  {
    id: 'perfil', patron: /^\/app\/perfil/, titulo: 'Perfil',
    texto: 'Tus datos personales.',
    como: ['Tocá Editar perfil y completá los datos que falten.', 'La fecha de nacimiento y el sexo se usan para la referencia de glucosa.', 'Guardá los cambios. El correo electrónico no se edita desde acá.'],
  },
  {
    id: 'seguridad', patron: /^\/app\/seguridad/, titulo: 'Seguridad',
    texto: 'Cómo entrás a tu cuenta y cómo la protegés.',
    como: ['Activá la verificación en dos pasos escaneando el QR con tu app autenticadora.', 'Guardá los códigos de recuperación: cada uno sirve una sola vez.', 'Cambiá la contraseña en el bloque Contraseña. Pide la actual.'],
  },
  {
    id: 'ayuda', patron: /^\/app\/ayuda/, titulo: 'Ayuda',
    texto: 'La guía de uso de tu tipo de cuenta, tema por tema.',
    como: ['Elegí la pestaña de tu tipo de cuenta.', 'Cada tema trae pasos, casos y una tabla de «Si algo no funciona».', 'Desde acá podés repetir el recorrido general.'],
  },
  // Cuenta institucional
  {
    id: 'instituciones', patron: /^\/app\/instituciones\/?$/, titulo: 'Instituciones',
    texto: 'Las instituciones con las que trabajás y tu rol en cada una.',
    como: ['Aceptá o rechazá las invitaciones recibidas. Duran 7 días.', 'Si sos propietario/a, creá una institución: el CUIT no se puede modificar.', 'Abrí una institución para ver sus secciones en el menú lateral.'],
  },
  {
    id: 'institucion-resumen', patron: /^\/app\/instituciones\/\d+(\/panel)?\/?$/, titulo: 'Resumen de la institución',
    texto: 'La actividad de la institución y tu trabajo en ella.',
    como: ['Las tarjetas y los accesos cambian según tu rol.'],
  },
  {
    id: 'institucion-personal', patron: /^\/app\/instituciones\/\d+\/personal/, titulo: 'Personal',
    texto: 'Quién trabaja en la institución y con qué rol.',
    como: ['Tocá agregar, elegí el rol (moderador u operador) e ingresá el correo.', 'La persona acepta la invitación desde Instituciones. Duran 7 días.', 'En Invitaciones podés ver el estado, reenviar o cancelar cada una.'],
  },
  {
    id: 'institucion-pacientes', patron: /^\/app\/instituciones\/\d+\/pacientes/, titulo: 'Pacientes',
    texto: 'Los pacientes que atiende la institución.',
    como: ['Agregá un paciente con nombre y apellido. Documento, nacimiento y sexo son opcionales.', 'Buscá y filtrá la lista. Editá los datos desde la ficha del paciente.', 'Solo el operador responsable del paciente ve el botón Medir.', 'Para cambiar de responsable, transferí el paciente; el destino lo acepta en Transferencias.'],
  },
  {
    id: 'institucion-supervision', patron: /^\/app\/instituciones\/\d+\/(supervision|actividad)/, titulo: 'Supervisión',
    texto: 'La actividad de la institución y de su equipo.',
    como: ['Revisá quién hizo qué dentro de la institución.'],
  },
  {
    id: 'institucion-dispositivos', patron: /^\/app\/instituciones\/\d+\/dispositivos/, titulo: 'Dispositivos',
    texto: 'Los equipos GlucoLume de la institución.',
    como: ['Solo ves los dispositivos que tu rol puede usar.'],
  },
  {
    id: 'institucion-matrices', patron: /^\/app\/instituciones\/\d+\/matrices/, titulo: 'Matrices de estimación',
    texto: 'Las reglas de referencia que usa la estimación de glucosa.',
    como: ['El propietario y el moderador las administran. El operador las consulta.'],
  },
  {
    id: 'institucion-conectar', patron: /^\/app\/instituciones\/\d+\/conectar-dispositivo/, titulo: 'Conectar dispositivo',
    texto: 'Vinculá tu equipo GlucoLume para medir a tus pacientes.',
    como: ['Verificá que el estado sea Conectado antes de medir.'],
  },
  {
    id: 'institucion-auditoria', patron: /^\/app\/instituciones\/\d+\/auditoria/, titulo: 'Auditoría',
    texto: 'El registro de lo que se hizo en la institución.',
    como: ['Resumen, filtros y detalle de cada registro, con los cambios antes y después.', 'Es de solo lectura y la ve solo el propietario.'],
  },
  {
    id: 'institucion-configuracion', patron: /^\/app\/instituciones\/\d+\/administracion/, titulo: 'Configuración',
    texto: 'Los datos de la institución.',
    como: ['Revisá la información, el rol y los cupos.', 'Podés modificar todo menos el CUIT.'],
  },
  // Administración de la plataforma
  {
    id: 'plataforma-dashboard', patron: /^\/plataforma\/dashboard/, titulo: 'Dashboard general',
    texto: 'Indicadores generales de la plataforma y del uso del sistema.',
    como: ['Desde el menú entrás a cada sección de administración, según tus permisos.'],
  },
  {
    id: 'plataforma-instituciones', patron: /^\/plataforma\/instituciones/, titulo: 'Instituciones',
    texto: 'Supervisá las instituciones, su estado y sus equipos.',
    como: ['Buscá una institución y revisá su estado.'],
  },
  {
    id: 'plataforma-dispositivos', patron: /^\/plataforma\/dispositivos/, titulo: 'Dispositivos globales',
    texto: 'El inventario de equipos GlucoLume y su asignación.',
    como: ['Consultá cada equipo y a qué institución está asignado.'],
  },
  {
    id: 'plataforma-matrices', patron: /^\/plataforma\/matrices/, titulo: 'Matrices globales',
    texto: 'Las reglas de estimación que usan las mediciones de todo el sistema.',
    como: ['Un cambio en una matriz afecta a todas las cuentas que la usan.'],
  },
  {
    id: 'plataforma-auditoria', patron: /^\/plataforma\/auditoria/, titulo: 'Auditoría y seguridad',
    texto: 'El registro de acciones y eventos de seguridad.',
    como: ['Usá los filtros para buscar un evento y abrí su detalle.'],
  },
  {
    id: 'plataforma-moderadores', patron: /^\/plataforma\/moderadores/, titulo: 'Moderadores del sistema',
    texto: 'Alta y gestión de las cuentas moderadoras.',
    como: ['Las cuentas moderadoras se gestionan desde esta pantalla.'],
  },
  {
    id: 'plataforma-transferencia', patron: /^\/plataforma\/transferencia/, titulo: 'Transferir administración',
    texto: 'Pasar la administración de la plataforma a otra cuenta.',
    como: ['Es una acción sensible: se confirma con la verificación en dos pasos.'],
  },
  {
    id: 'plataforma-notificaciones', patron: /^\/plataforma\/notificaciones/, titulo: 'Notificaciones',
    texto: 'Los avisos de la administración y de tu cuenta.',
    como: ['Marcá como leídos los avisos que ya revisaste.'],
  },
  {
    id: 'plataforma-seguridad', patron: /^\/plataforma\/seguridad/, titulo: 'Seguridad y MFA',
    texto: 'La verificación en dos pasos, obligatoria para usar las funciones administrativas.',
    como: ['Activá la verificación en dos pasos antes de operar datos.'],
  },
  {
    id: 'plataforma-cuenta', patron: /^\/plataforma\/(perfil|cambiar-contrasena)/, titulo: 'Mi cuenta',
    texto: 'Tus datos y tu contraseña de administrador.',
    como: ['Cambiar la contraseña cierra tus otras sesiones.'],
  },
];

// Recorrido del grupo según el rol de la persona en él. `grupo` = { idGrupo, miRol } (lo informa la página del grupo).
// Cada paso abre una pestaña del grupo (ruta) y la señala (target data-tour="grupo:<pestaña>"). Solo navega y lee.
function pasosGrupo(miRol, idGrupo) {
  const base = `/app/grupo/${idGrupo}`;
  const paso = (pestaña, titulo, texto, como) => ({
    id: `grupo-${pestaña || 'panel'}`,
    ruta: pestaña ? `${base}/${pestaña}` : base,
    target: `grupo:${pestaña || 'panel'}`,
    titulo,
    texto,
    como,
  });
  if (miRol === 'ADMINISTRADOR') {
    return {
      id: 'grupo-administrador',
      pasos: [
        { id: 'bienvenida', ruta: base, titulo: 'Administrás este grupo', texto: 'Desde acá invitás integrantes, decidís qué compartís y configurás el grupo.', como: [] },
        paso('integrantes', 'Integrantes', 'Invitá personas por correo. La invitación vence a los 7 días y no comparte ningún dato hasta que la persona la acepte.', [
          'Buscá la cuenta por su correo. Si todavía no tiene cuenta, la podés invitar por correo.',
          'En Invitaciones pendientes podés reenviar o cancelar cada una.',
        ]),
        paso('privacidad', 'Mi privacidad', 'Elegís qué comparte tu cuenta con el grupo. Todo arranca apagado.', [
          'Cada permiso es independiente: datos básicos, última medición, historial y aviso de medición.',
          'Podés cambiarlos cuando quieras.',
        ]),
        paso('configuracion', 'Configuración', 'Datos del grupo y designación de administrador.', [
          'Modificá el nombre y la descripción del grupo.',
          'Para dejar la administración, designá a otro integrante como administrador.',
          'Eliminar el grupo lo da de baja. No borra cuentas, perfiles ni mediciones.',
        ]),
      ],
    };
  }
  return {
    id: 'grupo-miembro',
    pasos: [
      paso('', 'Panel', 'El resumen del grupo: quiénes lo integran y quién comparte qué.', [
        'Revisá la cantidad de integrantes y quién administra el grupo.',
      ]),
      paso('integrantes', 'Integrantes', 'Mirá quiénes forman parte del grupo y qué comparte cada uno.', [
        'Tocá un integrante para ver los datos que compartió contigo.',
        'Solo ves lo que cada persona decidió compartir.',
      ]),
      paso('privacidad', 'Mi privacidad', 'Decidís qué ven los demás de tus datos.', [
        'Cada permiso es independiente y arranca apagado.',
        'Podés cambiarlo cuando quieras.',
      ]),
      paso('configuracion', 'Salirte del grupo', 'Desde Configuración podés abandonar el grupo.', [
        'Abandonar el grupo no borra tu cuenta, tu perfil ni tus mediciones.',
        'Si administrás el grupo, primero designá a otro integrante como administrador.',
      ]),
    ],
  };
}

/** Sección que corresponde a la ruta actual, o null si no tiene recorrido propio. `grupo`: { idGrupo, miRol } o null. */
export function seccionParaRuta(pathname = '', grupo = null) {
  const ruta = pathname.replace(/\/+$/, '') || '/';
  const encontrada = SECCIONES.find((seccion) => seccion.patron.test(ruta));
  if (!encontrada) return null;
  // Con grupo, el recorrido de la sección depende del rol: administrador o integrante.
  if (encontrada.id === 'grupo' && grupo?.miRol) {
    const id = grupo.miRol === 'ADMINISTRADOR' ? 'grupo-administrador' : 'grupo-miembro';
    return { id, titulo: encontrada.titulo };
  }
  return { id: encontrada.id, titulo: encontrada.titulo };
}

// Cómo configurar los avisos: recorre la bandeja y Preferencias, marcando cada control del camino. Cada paso abre su pantalla
// (ruta) y señala su elemento (data-tour). Solo navega y lee: no cambia ninguna preferencia.
function pasosNotificaciones() {
  const bandeja = '/app/notificaciones';
  const preferencias = '/app/notificaciones/preferencias';
  return [
    {
      id: 'bandeja', ruta: bandeja, target: 'pagina-titulo', titulo: 'Tus avisos',
      texto: 'Acá llegan los avisos de tu cuenta, tu grupo y tus recordatorios. Ahora vamos a elegir qué querés recibir.',
    },
    {
      id: 'abrir-preferencias', ruta: bandeja, target: 'notif:preferencias', titulo: 'Preferencias',
      texto: 'Tocá Preferencias. Ahí se configuran los avisos.',
      como: ['Cada aviso se configura por separado para la aplicación y para el correo.'],
    },
    {
      id: 'seguridad', ruta: preferencias, target: 'notif:bloque:SEGURIDAD', titulo: 'Seguridad',
      texto: 'Alertas sobre tu cuenta. Cada aviso tiene En la aplicación y Por correo.',
      como: ['«Intentos de ingreso» solo tiene la opción en la aplicación.'],
    },
    {
      id: 'grupo', ruta: preferencias, target: 'notif:bloque:GRUPO', titulo: 'Grupo familiar',
      texto: 'Invitaciones, incorporaciones o salidas del grupo, y mediciones del grupo.',
      como: ['Las mediciones del grupo respetan lo que cada integrante decidió compartir y nunca incluyen el resultado.'],
    },
    {
      id: 'recordatorios', ruta: preferencias, target: 'notif:bloque:RECORDATORIO', titulo: 'Recordatorios de medición',
      texto: 'Elegí por dónde recibir el recordatorio para medirte: en la aplicación, por correo o en ambos.',
    },
    {
      id: 'horario', ruta: preferencias, target: 'notif:horario', titulo: 'Horario para medirme',
      texto: 'Elegí cuándo te recordamos.',
      como: ['No recordarme, Cada cierto tiempo o A horas específicas.', 'Después tocá Guardar horario.'],
    },
    {
      id: 'mediciones', ruta: preferencias, target: 'notif:bloque:MEDICION', titulo: 'Mediciones',
      texto: 'Avisos sobre el envío del resultado y sobre tu última medición.',
      como: ['El correo del envío del resultado no incluye el resultado.', 'Por correo, la última medición incluye datos de salud: activalo solo si lo querés.'],
    },
    {
      id: 'volver', ruta: preferencias, target: 'notif:volver', titulo: 'Listo',
      texto: 'Los cambios se guardan al tocar cada interruptor. Para volver a la bandeja, tocá «Volver a la bandeja».',
    },
  ];
}

/** Recorrido de una sección: { id, titulo, pasos } o null. El primer paso señala el encabezado; el segundo explica cómo se usa. */
export function recorridoDeSeccion(id, grupo = null) {
  if ((id === 'grupo-administrador' || id === 'grupo-miembro') && grupo?.idGrupo) {
    const miRol = id === 'grupo-administrador' ? 'ADMINISTRADOR' : 'MIEMBRO';
    return { id, titulo: 'Recorrido del grupo', pasos: pasosGrupo(miRol, grupo.idGrupo).pasos };
  }
  if (id === 'notificaciones') {
    return { id, titulo: 'Cómo configurar tus notificaciones', pasos: pasosNotificaciones() };
  }
  const seccion = SECCIONES.find((item) => item.id === id);
  if (!seccion) return null;
  return {
    id,
    titulo: 'Recorrido de la sección',
    pasos: [
      { id: 'que-es', target: 'pagina-titulo', titulo: seccion.titulo, texto: seccion.texto },
      { id: 'como-se-usa', titulo: 'Cómo se usa', texto: 'Lo principal de esta sección:', como: seccion.como },
    ],
  };
}
