# Cuentas de demostración: inventario sin contraseñas

Generado por `app/demo/seeder.py`. Todas las cuentas son sintéticas: los correos usan el dominio reservado `example.com` (salvo las cuentas con correo personalizado), los documentos llevan el prefijo `DEMO` y los dispositivos son `DEMO-DISP-*`. Las contraseñas están solo en el archivo privado de credenciales (fuera del repositorio).

## Usuarios individuales

| Clave | Nombre | Correo de acceso | Tipo de cuenta | Rol | Institución o grupo | Privacidad (grupo) | Escenario que demuestra |
|---|---|---|---|---|---|---|---|
| `individual-a` | Valeria Soto | `demo.individual-a@example.com` | Individual (CONSUMIDOR_FINAL) | Individual sin grupo | Sin grupo familiar | No aplica | A: perfil propio con mediciones, estadísticas, historial y última medición. Sin grupo familiar. |

## Integrantes del grupo familiar

| Clave | Nombre | Correo de acceso | Tipo de cuenta | Rol | Institución o grupo | Privacidad (grupo) | Escenario que demuestra |
|---|---|---|---|---|---|---|---|
| `grupo-admin` | Tomás Herrera | `demo.grupo-admin@example.com` | Individual (CONSUMIDOR_FINAL) | Individual - administrador de grupo familiar | Grupo familiar DEMO (administrador) | Sus datos no se comparten con el grupo (todas en no) | B: administra el grupo. Sus propios datos no están compartidos: el grupo no los ve. |
| `grupo-integrante-1` | Sofía Castro | `demo.grupo-integrante-1@example.com` | Individual (CONSUMIDOR_FINAL) | Integrante del grupo familiar 1 | Grupo familiar DEMO (integrante) | Datos básicos: sí · Última medición: no · Historial: no · Avisos: no | B - Integrante 1: solo datos básicos (edad y sexo). |
| `grupo-integrante-2` | Nicolás Vega | `victoriavmcortitrabajos@gmail.com` | Individual (CONSUMIDOR_FINAL) | Integrante del grupo familiar 2 | Grupo familiar DEMO (integrante) | Datos básicos: no · Última medición: sí · Historial: no · Avisos: no | B - Integrante 2: solo la última medición. |
| `grupo-integrante-3` | Julieta Pardo | `demo.grupo-integrante-3@example.com` | Individual (CONSUMIDOR_FINAL) | Integrante del grupo familiar 3 | Grupo familiar DEMO (integrante) | Datos básicos: no · Última medición: no · Historial: sí · Avisos: no | B - Integrante 3: solo el historial (incluye gráficos y estadísticas). |
| `grupo-integrante-4` | Mateo Ríos | `demo.grupo-integrante-4@example.com` | Individual (CONSUMIDOR_FINAL) | Integrante del grupo familiar 4 | Grupo familiar DEMO (integrante) | Datos básicos: no · Última medición: no · Historial: no · Avisos: sí | B - Integrante 4: solo avisos (fecha y hora de cada medición, nunca valores). |
| `grupo-integrante-5` | Carla Núñez | `demo.grupo-integrante-5@example.com` | Individual (CONSUMIDOR_FINAL) | Integrante del grupo familiar 5 | Grupo familiar DEMO (integrante) | Datos básicos: sí · Última medición: sí · Historial: sí · Avisos: sí | B - Integrante 5: comparte datos básicos, última medición, historial y avisos. |
| `grupo-integrante-6` | Lucas Ferrari | `demo.grupo-integrante-6@example.com` | Individual (CONSUMIDOR_FINAL) | Integrante del grupo familiar 6 | Grupo familiar DEMO (integrante) | Datos básicos: sí · Última medición: sí · Historial: sí · Avisos: sí | B - Integrante 6: comparte datos básicos, última medición, historial y avisos. |
| `grupo-integrante-7` | Julia Bravo | `demo.grupo-integrante-7@example.com` | Individual (CONSUMIDOR_FINAL) | Integrante del grupo familiar 7 | Grupo familiar DEMO (integrante) | Datos básicos: sí · Última medición: sí · Historial: sí · Avisos: sí | B - Integrante 7: comparte datos básicos, última medición, historial y avisos. |

## Cuentas institucionales

| Clave | Nombre | Correo de acceso | Tipo de cuenta | Rol | Institución o grupo | Privacidad (grupo) | Escenario que demuestra |
|---|---|---|---|---|---|---|---|
| `institucion1` | Carmen Ruiz | `demo.institucion1@example.com` | Institucional (USUARIO_INSTITUCIONAL) | PROPIETARIO | Institución Demo 1 (propietario) | No aplica | Cuenta institucional (propietario) de Institución Demo 1. |
| `institucion2` | Héctor Ibáñez | `demo.institucion2@example.com` | Institucional (USUARIO_INSTITUCIONAL) | PROPIETARIO | Institución Demo 2 (propietario) | No aplica | Cuenta institucional (propietario) de Institución Demo 2. |
| `institucion3` | Ignacio Quiroga | `demo.institucion3@example.com` | Institucional (USUARIO_INSTITUCIONAL) | OPERADOR | Institución Demo 1 (operador) | No aplica | Cuenta institucional (operador) de Institución Demo 1. |
| `institucion4` | Laura Benítez | `demo.institucion4@example.com` | Institucional (USUARIO_INSTITUCIONAL) | MODERADOR | Institución Demo 1 (moderador) | No aplica | Cuenta institucional (moderador) de Institución Demo 1. |
| `institucion5` | Esteban Cabrera | `demo.institucion5@example.com` | Institucional (USUARIO_INSTITUCIONAL) | MODERADOR | Institución Demo 2 (moderador) | No aplica | Cuenta institucional (moderador) de Institución Demo 2. |
| `institucion6` | Florencia Navarro | `demo.institucion6@example.com` | Institucional (USUARIO_INSTITUCIONAL) | OPERADOR | Institución Demo 1 (operador) | No aplica | Cuenta institucional (operador) de Institución Demo 1. |
| `institucion7` | Gonzalo Herrera | `demo.institucion7@example.com` | Institucional (USUARIO_INSTITUCIONAL) | OPERADOR | Institución Demo 1 (operador) | No aplica | Cuenta institucional (operador) de Institución Demo 1. |
| `institucion8` | Ana Vidal | `demo.institucion8@example.com` | Institucional (USUARIO_INSTITUCIONAL) | OPERADOR | Institución Demo 1 (operador) | No aplica | Cuenta institucional (operador) de Institución Demo 1. |
| `institucion9` | Mariano Ortega | `demo.institucion9@example.com` | Institucional (USUARIO_INSTITUCIONAL) | OPERADOR | Institución Demo 2 (operador) | No aplica | Cuenta institucional (operador) de Institución Demo 2. |
| `institucion10` | Natalia Suárez | `demo.institucion10@example.com` | Institucional (USUARIO_INSTITUCIONAL) | OPERADOR | Institución Demo 2 (operador) | No aplica | Cuenta institucional (operador) de Institución Demo 2. |
| `institucion11` | Rodrigo Fernández | `demo.institucion11@example.com` | Institucional (USUARIO_INSTITUCIONAL) | OPERADOR | Institución Demo 2 (operador) | No aplica | Cuenta institucional (operador) de Institución Demo 2. |
| `institucion12` | Verónica Lima | `demo.institucion12@example.com` | Institucional (USUARIO_INSTITUCIONAL) | OPERADOR | Institución Demo 2 (operador) | No aplica | Cuenta institucional (operador) de Institución Demo 2. |
