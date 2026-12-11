# Demo: datos de demostración de GlucoLume

Todo lo que carga esta carpeta es ficticio: nombres, documentos y mediciones son inventados. Los correos son genéricos (`@example.com`), salvo los tres que la persona responsable pidió para `individuo2`, `institucion1` e `institucion3`.

## Seeder único: `cargar_datos_demo.sql`

Es la única carga demo del proyecto (el seeder en Python `app/demo/seeder.py` y su CLI `demoSeed` se retiraron). En una sola ejecución carga:

1. **Matriz de referencia ADA v1** (`dbo.Matriz`, `dbo.ReglaMatriz` y `dbo.usp_GlucoLume_CompararGlucosa`), vigente de 2020 a 2028.
2. **Administrador del sistema** `glucolume`.
3. **Cuentas individuales** `individuo1` a `individuo9` y **grupos familiares**:

   | Cuenta | Grupo y rol | Permisos habilitados |
   |---|---|---|
   | individuo1 | Sin grupo | No aplica |
   | individuo2 | Grupo A, administrador | Ninguno |
   | individuo3 | Grupo A, miembro | Solo datos básicos del perfil |
   | individuo4 | Grupo A, miembro | Solo última medición |
   | individuo5 | Grupo A, miembro | Solo historial de mediciones |
   | individuo6 | Grupo A, miembro | Solo aviso de medición |
   | individuo7 | Grupo A, miembro | Los cuatro permisos |
   | individuo8 | Grupo B, administrador | Ninguno |
   | individuo9 | Grupo B, miembro | Solo última medición |

4. **Cuentas institucionales** `institucion1` a `institucion12` e **instituciones**:

   | Institución | Alta | Propietario | Moderadores | Operadores (pacientes) |
   |---|---|---|---|---|
   | A · Centro de Salud Demo Norte | 09/06/2025 | institucion1 | institucion2, institucion8 | institucion3 (4), institucion4 (3), institucion5 (4) |
   | B · Clínica Demo Central | 09/12/2025 | institucion1 | institucion9, institucion10 | institucion3 (3), institucion6 (5) |
   | C · Consultorios Demo Sur | 09/09/2025 | institucion2 | institucion11, institucion12 | institucion4 (3), institucion7 (6) |

   28 pacientes con 3 o 9 mediciones cada uno (168 en total: Norte 69, Central 48, Sur 51), desde su alta y en fechas distintas.
   Con 3 mediciones, 1 es anterior al 02/10/2026 y 2 caen entre el 02/10 y el 22/12; con 9, son 3 y 6. Las fechas recientes se
   escalonan entre los pacientes de cada operador e institución, así cada operador tiene actividad en varios días de los últimos
   30 y en la última semana para cualquier corte entre el 09/12 y el 22/12.

5. **Mediciones individuales** de cada cuenta, con horarios variados:
   - del 20/01/2024 al 01/10/2026: 1 o 2 por día con registros, cada 2 o 3 días;
   - del 02/10/2026 al 22/12/2026: 2 o 3 por día con registros, días seguidos o con un solo día sin mediciones entre medio.
   - El miércoles 09/12/2026 hay mediciones a las 13:00 y a las 13:45 (hora de Formosa), repartidas entre cuentas individuales y un paciente de cada operador.

Las altas de las 22 cuentas están en días distintos de enero de 2024, en el orden que piden las relaciones (cuentas → grupos → instituciones → roles → pacientes → mediciones).

**Mediciones desde la matriz.** El plan de mediciones no trae valores de glucosa: para cada medición, el script elige la matriz activa y vigente (la de la institución o, si no tiene, la global) y la regla que corresponde por sexo, edad, comida y minutos desde la comida, igual que `app/services/matrix.py`. La glucosa sale del rango de esa regla (`glucosaMinReferencia`–`glucosaMaxReferencia`), y la medición queda con su `idMatriz` e `idReglaMatriz`. Son mediciones de origen `DEMO` (como el firmware de prueba): la app las muestra identificadas como prueba y no las suma a los indicadores experimentales.

**Fechas.** Se guardan en hora de Argentina (UTC−3), la convención de `app/utils/timeZone.py`; Formosa usa la misma hora. La auditoría se guarda en UTC, como hace la app. Las mediciones posteriores a la fecha actual no se muestran hasta que llega su fecha.

**Desde 2022.** La matriz cubre la referencia general 2022–2026. Del historial anterior no se conserva ninguna medición de 2022 o 2023: las cuentas se crean en enero de 2024 y ninguna medición puede ser anterior a su cuenta, a su institución, al vínculo del operador o al alta del paciente.

El listado de lo que efectivamente quedó cargado (cuentas, correos, altas, roles, permisos, pacientes y recuentos) está en `GlucoLume_Datos_Demo.xlsx`. La contraseña no figura en la planilla.

## Contraseña común: un solo parámetro

Todas las cuentas usan la misma contraseña. El script recibe su hash en la variable `HASH_CONTRASENA_DEMO`, generado con el mecanismo de GlucoLume (`hashPassword` de `app/core/security.py`, Argon2). Desde `backend/` (pide la contraseña sin mostrarla):

```powershell
python -c "import getpass; from app.core.security import hashPassword; print(hashPassword(getpass.getpass('Contraseña demo: ')))"
```

Con Docker, desde la carpeta del repo:

```powershell
docker compose run --rm backend python -c "import getpass; from app.core.security import hashPassword; print(hashPassword(getpass.getpass('Contraseña demo: ')))"
```

## Ejecución

1. Hacer un respaldo de la base.
2. Pasar el hash como variable de entorno (con comillas simples en PowerShell; `sqlcmd -v` no sirve porque corta el valor en los `=` del hash) y ejecutar en la base elegida con `-d`:

```powershell
$env:HASH_CONTRASENA_DEMO = '<hash $argon2...>'
```

```powershell
sqlcmd -S <servidor> -d <base> -E -C -I -b -f 65001 -i cargar_datos_demo.sql
```

```powershell
Remove-Item Env:HASH_CONTRASENA_DEMO
```

En SSMS: activar **Consulta > Modo SQLCMD** y agregar como primera línea `:setvar HASH_CONTRASENA_DEMO "<hash $argon2...>"` (sin guardar el archivo con el hash).

## Repetir la carga

El script se puede ejecutar varias veces. Antes de cargar borra los datos demo de cargas anteriores: las cuentas `glucolume`, `individuo1..9`, `institucion1..12` (y las de cargas viejas `demo-*` o `demo.*@example.com`), sus instituciones, grupos, dispositivos `DEMO-DISP-*`, perfiles, mediciones, suscripciones y la auditoría de esas cuentas e instituciones. Después vuelve a cargar con los mismos identificadores, así que los registros quedan únicos e iguales en cada ejecución.

No borra cuentas reales. Si ya existe otro administrador del sistema, o una cuenta que no es demo usa alguno de los correos de la carga, se detiene sin cambiar nada. Todo corre en una transacción.

## Autocontroles

Antes de confirmar, el script comprueba y, si algo no coincide, revierte todo:

- 22 cuentas (1 administrador, 9 individuales, 12 institucionales) con la contraseña común y altas en 22 días distintos de enero de 2024;
- cada cuenta individual con su dispositivo operativo vinculado;
- grupos y permisos de cada miembro con las columnas que lee `app/services/group.py`, e `individuo1` sin grupo;
- 3 instituciones, 16 roles activos, 28 pacientes y de 4 a 7 pacientes por operador (5 operadores);
- 168 mediciones institucionales, 3 o 9 por paciente, en fechas distintas y desde el alta; un tercio antes del 02/10/2026 y dos
  tercios del 02/10 al 22/12; 69, 48 y 51 por institución; cada una iniciada por el operador responsable del paciente;
- mediciones individuales del 20/01/2024 al 22/12/2026 con la frecuencia de cada tramo;
- mediciones del 09/12/2026 a las 13:00 y a las 13:45;
- todas las mediciones con matriz, regla de esa matriz y glucosa igual al rango de la regla.

## Comprobar el tablero contra la base

`validar_julia.py` cuenta las mediciones de Julia Acosta (`institucion3`) en Norte y en Central: el histórico y los últimos 7, 30 y 90 días,
con una consulta SQL y con la misma función que arma el tablero del operador, fijando el mismo corte para las dos. No escribe nada.

```bash
docker compose exec -T backend python - < database/demo/validar_julia.py
```
