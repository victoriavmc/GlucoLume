# Demo: datos genéricos de GlucoLume

Carpeta para cargar datos ficticios en una base de GlucoLume. Todo lo que aparece aquí es de prueba: nombres, correos y mediciones son inventados (salvo los correos que la persona responsable indicó para algunas cuentas).

## Script único: `cargar_datos_demo.sql`

Carga en una sola ejecución:

1. **Matriz de referencia ADA** (`dbo.Matriz` y `dbo.ReglaMatriz`).
2. **Administrador del sistema**: `glucolume` (tipo `ADMINISTRADOR_PLATAFORMA`).
3. **Cuentas individuales**: `individuo1` a `individuo9`, con un grupo familiar (`individuo2` propietario) y mediciones desde el alta escalonada de cada perfil (2022 a oct/2026) hasta el 16/12/2026 13:40, para los 59 perfiles con mediciones: antes de 2026, 1 o 2 por mes; del 1/1 al 31/10/2026, 1 a 3 por semana; del 1/11 al 16/12/2026, 2 o 3 por día, todos los días.
4. **Cuentas institucionales** (`institucion1` a `institucion12`):
   - Institución 1 (1,5 años): propietario `institucion1`, moderador `institucion4`, operadores `institucion3`, `6`, `7` y `8`.
   - Institución 2 (1 año): propietario `institucion2`, moderador `institucion5`, operadores `institucion9`, `10`, `11` y `12`.
   - Cada operador tiene de 5 a 8 pacientes, con 1 a 9 mediciones por paciente. Los moderadores no tienen pacientes.

Todas las cuentas usan **una sola contraseña**, cargada en `@HashPassword` (ver abajo).

El listado de cuentas, instituciones y pacientes está en `cuentas_datos_demo.xlsx`.

### Antes de ejecutar

1. Hacer un respaldo de la base.
2. Generar el hash de la contraseña común con el backend (desde la carpeta del repo) y pegar la salida (empieza con `$argon2`) en `@HashPassword`, dentro de `cargar_datos_demo.sql`:
   ```powershell
   docker compose run --rm backend python -c "from app.core.security import hashPassword; print(hashPassword('TU_CONTRASEÑA'))"
   ```

### Limpieza de cargas anteriores

Antes de cargar, el script borra los datos demo de cargas anteriores (variable `@LimpiarDemoAnterior = 1`, activa por defecto):

- Cuentas `individuo1..9`, `institucion1..12`, `demo-prop-*`, `demo-mod-*`, `demo-op-*` y cualquier cuenta con correo `demo.*@example.com`.
- Instituciones demo (por CUIT o por nombre `Institución Demo`, `Consultorio DEMO`, `Clínica DEMO`, `Laboratorio DEMO`).
- Dispositivos `DEMO-DISP-*` y el grupo `Grupo familiar DEMO`.
- Todo lo que depende de esos datos: vínculos, perfiles, mediciones, suscripciones y **la auditoría asociada a esas cuentas e instituciones**.

No borra el administrador `glucolume` ni cuentas reales. Si no hay datos anteriores, no borra nada. Todo corre en una sola transacción: si algo falla, no se borra ni se carga nada.

Antes de ejecutar: respaldo completo de la base (la auditoría borrada no se recupera salvo desde el respaldo).

### Ejecución

```powershell
sqlcmd -S <servidor> -d GlucoLume -E -C -I -b -f 65001 -v CONFIRMAR="ACTUALIZAR_MATRIZ_REFERENCIA" -i cargar_datos_demo.sql
```

La variable `CONFIRMAR` habilita la carga de la matriz. Si ya existen cuentas `glucolume`, `individuo1..9`, `institucion1..12`, instituciones o dispositivos de esta carga, el script se detiene sin cambiar nada (`THROW`).
