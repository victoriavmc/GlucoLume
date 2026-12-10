# Datos de demostración (sintéticos) para la defensa académica

La carga de datos demo de GlucoLume es **un único script SQL**: [`database/demo/cargar_datos_demo.sql`](../database/demo/cargar_datos_demo.sql). Qué carga, cómo se ejecuta, cómo se repite y qué controla está en [`database/demo/README.md`](../database/demo/README.md). El listado de lo cargado (cuentas, correos, altas, roles, permisos, pacientes y recuentos) está en [`database/demo/GlucoLume_Datos_Demo.xlsx`](../database/demo/GlucoLume_Datos_Demo.xlsx).

> **Ningún dato corresponde a personas, instituciones ni dispositivos reales.** Los nombres son ficticios, los correos son genéricos (`example.com`, salvo los tres pedidos por la persona responsable), los documentos llevan el prefijo `DEMO`, los dispositivos son `DEMO-DISP-*` y las mediciones tienen origen `DEMO`, que la aplicación muestra como prueba y deja fuera de los indicadores experimentales.

## Resumen

- 22 cuentas: el administrador `glucolume`, `individuo1` a `individuo9` e `institucion1` a `institucion12`, con altas en días distintos de enero de 2024.
- Grupos familiares A (`individuo2` administrador, cinco miembros con permisos distintos) y B (`individuo8` administrador, `individuo9` miembro). `individuo1` no tiene grupo.
- Instituciones A, B y C, cinco operadores (dos de ellos en dos instituciones) y 28 pacientes con 168 mediciones.
- Mediciones individuales del 20/01/2024 al 22/12/2026. Todas las mediciones toman su matriz, su regla y su glucosa de la matriz activa (ADA v1).
- Una sola contraseña para todas las cuentas: el script recibe su hash Argon2 (el de `app/core/security.py`) en la variable `HASH_CONTRASENA_DEMO`.

## Qué se retiró

El seeder en Python (`backend/app/demo/seeder.py`, la CLI `python -m app.cli.demoSeed`, sus pruebas `test_demo_seed.py`), el inventario `docs/DATOS_DEMO_INVENTARIO.md` y los scripts que solo servían a ese seeder (`GlucoLume_demo_permisos.sql`, `GlucoLume_demo_reset_auditoria.sql`, `GlucoLume_demo_validacion.sql`), con las variables `DB_DEMO_USER` y `DB_DEMO_PASSWORD`. Cargaban las mismas cuentas por otro camino. El script SQL hace su propia limpieza de cargas anteriores y sus propios controles.
