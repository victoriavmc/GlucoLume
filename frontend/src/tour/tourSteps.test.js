import { describe, expect, it } from 'vitest';

import { isTourCompleted, markTourCompleted, tourStorageKey } from './tourStorage.js';
import { recorridoDeSeccion, seccionParaRuta } from './sectionTours.js';
import { TOUR_TYPES, tourFor } from './tourSteps.js';

const INSTITUCION = {
  idInstitucion: 7,
  nombre: 'Clínica de prueba',
  estado: 'ACTIVA',
  rolInstitucion: 'MODERADOR',
  permisos: ['CONSULTAR_PACIENTES', 'GESTIONAR_DISPOSITIVOS', 'CONSULTAR_AUDITORIA'],
};

describe('recorridos por rol', () => {
  it('la cuenta individual recibe su recorrido con la bienvenida y una pantalla por sección', () => {
    const tour = tourFor({ tipoCuenta: 'CONSUMIDOR_FINAL' });
    expect(tour.id).toBe(TOUR_TYPES.CLIENTE);
    expect(tour.steps[0].id).toBe('bienvenida');
    expect(tour.steps.map((step) => step.target)).toContain('menu:/app/mediciones');
    expect(tour.steps.map((step) => step.target)).not.toContain('menu:/app/dispositivos');
  });

  it('cada paso con pantalla indica la ruta que abre y cómo se usa', () => {
    const tour = tourFor({ tipoCuenta: 'CONSUMIDOR_FINAL' });
    const conRuta = tour.steps.filter((step) => step.id !== 'bienvenida');
    for (const step of conRuta) {
      expect(step.ruta, step.id).toMatch(/^\/app\//);
      expect(step.como.length, step.id).toBeGreaterThan(0);
    }
  });

  it('la cuenta institucional recorre cada sección del menú de su institución', () => {
    const tour = tourFor({ tipoCuenta: 'USUARIO_INSTITUCIONAL', institucion: INSTITUCION });
    expect(tour.id).toBe(TOUR_TYPES.INSTITUCIONAL);
    const rutas = tour.steps.map((step) => step.ruta);
    expect(rutas).toContain(`/app/instituciones/7/pacientes`);
    expect(rutas).toContain(`/app/instituciones/7/dispositivos`);
    expect(rutas).toContain(`/app/instituciones/7/auditoria`);
    // Sin permiso de matrices ni de personal, esas secciones no se recorren.
    expect(rutas).not.toContain(`/app/instituciones/7/matrices`);
    expect(rutas).not.toContain(`/app/instituciones/7/personal`);
  });

  it('sin institución, el paso institucional orienta a aceptar una invitación o crear una', () => {
    const tour = tourFor({ tipoCuenta: 'USUARIO_INSTITUCIONAL', institucion: null });
    const paso = tour.steps.find((step) => step.id === 'sin-institucion');
    expect(paso.como.join(' ')).toMatch(/invitación/);
  });

  it('la administración solo recorre las secciones que el permiso habilita', () => {
    const sinPermisos = tourFor({ tipoCuenta: 'MODERADOR_PLATAFORMA', permisos: [] });
    expect(sinPermisos.id).toBe(TOUR_TYPES.PLATAFORMA);
    expect(sinPermisos.steps.map((step) => step.id)).not.toContain('instituciones');

    const conPermiso = tourFor({ tipoCuenta: 'ADMINISTRADOR_PLATAFORMA', permisos: ['SUPERVISAR_INSTITUCIONES'] });
    expect(conPermiso.steps.map((step) => step.id)).toContain('instituciones');
    expect(conPermiso.steps.map((step) => step.id)).toContain('dashboard');
  });

  it('un tipo de cuenta sin recorrido devuelve null', () => {
    expect(tourFor({ tipoCuenta: 'DESCONOCIDO' })).toBeNull();
  });
});

describe('recorrido de cada sección', () => {
  it('reconoce la sección por la ruta, también en las subrutas de una institución', () => {
    expect(seccionParaRuta('/app/mediciones')?.id).toBe('mediciones');
    expect(seccionParaRuta('/app/mediciones/nueva')?.id).toBe('nueva-medicion');
    expect(seccionParaRuta('/app/instituciones/7/personal')?.id).toBe('institucion-personal');
    expect(seccionParaRuta('/app/instituciones/7/administracion/datos')?.id).toBe('institucion-configuracion');
    expect(seccionParaRuta('/plataforma/auditoria')?.id).toBe('plataforma-auditoria');
  });

  it('una ruta sin recorrido propio no ofrece sección', () => {
    expect(seccionParaRuta('/app/no-existe')).toBeNull();
    expect(seccionParaRuta('/login')).toBeNull();
  });

  it('cada sección tiene dos pasos: el encabezado y cómo se usa', () => {
    const recorrido = recorridoDeSeccion('grupo');
    expect(recorrido.pasos.map((paso) => paso.id)).toEqual(['que-es', 'como-se-usa']);
    expect(recorrido.pasos[0].target).toBe('pagina-titulo');
    expect(recorrido.pasos[1].como.length).toBeGreaterThan(0);
    expect(recorridoDeSeccion('no-existe')).toBeNull();
  });
});

describe('recorrido de notificaciones', () => {
  it('reconoce la sección en la bandeja y en Preferencias', () => {
    expect(seccionParaRuta('/app/notificaciones')?.id).toBe('notificaciones');
    expect(seccionParaRuta('/app/notificaciones/preferencias')?.id).toBe('notificaciones');
  });

  it('marca el camino: de la bandeja a Preferencias, cada bloque, el horario y volver', () => {
    const pasos = recorridoDeSeccion('notificaciones').pasos;
    expect(pasos.map((paso) => paso.target)).toEqual([
      'pagina-titulo',
      'notif:preferencias',
      'notif:bloque:SEGURIDAD',
      'notif:bloque:GRUPO',
      'notif:bloque:RECORDATORIO',
      'notif:horario',
      'notif:bloque:MEDICION',
      'notif:volver',
    ]);
    expect(pasos[0].ruta).toBe('/app/notificaciones');
    expect(pasos[2].ruta).toBe('/app/notificaciones/preferencias');
    expect(new Set(pasos.map((paso) => paso.id)).size).toBe(pasos.length);
  });
});

describe('recorrido del grupo según el rol', () => {
  const ADMIN = { idGrupo: 9, miRol: 'ADMINISTRADOR' };
  const MIEMBRO = { idGrupo: 9, miRol: 'MIEMBRO' };

  it('sin grupo, la sección ofrece el recorrido general de crear o unirse', () => {
    expect(seccionParaRuta('/app/grupo')?.id).toBe('grupo');
    expect(recorridoDeSeccion('grupo').pasos.map((paso) => paso.id)).toEqual(['que-es', 'como-se-usa']);
  });

  it('el administrador recorre invitar, privacidad y configuración', () => {
    expect(seccionParaRuta('/app/grupo/9/integrantes', ADMIN)?.id).toBe('grupo-administrador');
    const pasos = recorridoDeSeccion('grupo-administrador', ADMIN).pasos;
    expect(pasos.map((paso) => paso.target)).toEqual([undefined, 'grupo:integrantes', 'grupo:privacidad', 'grupo:configuracion']);
    expect(pasos.map((paso) => paso.ruta)).toEqual([
      '/app/grupo/9', '/app/grupo/9/integrantes', '/app/grupo/9/privacidad', '/app/grupo/9/configuracion',
    ]);
  });

  it('el integrante recorre panel, integrantes, privacidad y cómo salirse', () => {
    expect(seccionParaRuta('/app/grupo/9', MIEMBRO)?.id).toBe('grupo-miembro');
    const pasos = recorridoDeSeccion('grupo-miembro', MIEMBRO).pasos;
    expect(pasos.map((paso) => paso.target)).toEqual(['grupo:panel', 'grupo:integrantes', 'grupo:privacidad', 'grupo:configuracion']);
    expect(pasos[3].como.join(' ')).toMatch(/abandonar/i);
  });

  it('sin id de grupo no hay recorrido por rol', () => {
    expect(recorridoDeSeccion('grupo-miembro')).toBeNull();
  });
});

describe('persistencia por usuario', () => {
  it('guarda la finalización por usuario y por recorrido', () => {
    expect(isTourCompleted('usuario-a', 'cliente')).toBe(false);
    markTourCompleted('usuario-a', 'cliente');
    expect(isTourCompleted('usuario-a', 'cliente')).toBe(true);
    expect(isTourCompleted('usuario-b', 'cliente')).toBe(false);
    expect(isTourCompleted('usuario-a', 'plataforma')).toBe(false);
    expect(tourStorageKey('usuario-a', 'cliente')).toContain('usuario-a');
  });

  it('si el navegador no deja escribir, no rompe y no figura como visto', () => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error('bloqueado');
    };
    try {
      expect(() => markTourCompleted('usuario-c', 'cliente')).not.toThrow();
    } finally {
      Storage.prototype.setItem = original;
    }
    expect(isTourCompleted('usuario-c', 'cliente')).toBe(false);
  });
});
