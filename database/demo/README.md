# Demo: datos genéricos de GlucoLume

Carpeta para cargar datos ficticios en una base de GlucoLume. Todo lo que aparece aquí es de prueba: nombres, correos y mediciones son inventados.

## Orden de ejecución

Hacer un respaldo de la base antes de cada paso.

1. **Matriz de referencia (unificada)**: `01_matriz_completa.sql`. Agrega las columnas `referenciaBase` y `urlReferencia` a `dbo.Matriz` (si faltan) y carga la matriz global ADA. Ejecutar con `-I` y la confirmación.
   ```powershell
   sqlcmd -S <servidor> -d GlucoLume -E -C -I -b -f 65001 -v CONFIRMAR="ACTUALIZAR_MATRIZ_REFERENCIA" -i 01_matriz_completa.sql
   ```
2. **Administrador del sistema**: `02_crear_administrador.ps1`. Crea la invitación del primer administrador. No define contraseña: la persona recibe un enlace de un solo uso y elige su usuario y contraseña. Solo se puede crear uno; si ya existe un administrador activo, el comando se niega.
   ```powershell
   .\02_crear_administrador.ps1 -Nombre "<nombre>" -Apellido "<apellido>" -Correo "<correo>"
   ```
3. **Datos demo**: `04_demo_individuos_y_grupo.sql`. Carga 9 cuentas individuales (`individuo1` a `individuo9`), un grupo familiar y un dispositivo demo único, con historial de mediciones. Antes de ejecutarlo hay que generar el hash de la contraseña común en `@HashPassword` (ver el encabezado del script). Si ya existen las cuentas o el dispositivo, se detiene sin cambiar nada.
   ```powershell
   sqlcmd -S <servidor> -d GlucoLume -E -C -I -b -f 65001 -i 04_demo_individuos_y_grupo.sql
   ```
