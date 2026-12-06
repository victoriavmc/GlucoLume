-- GlucoLume - Vencimiento de los datos personales de cada paciente institucional (un año desde el alta).
-- Se aplica sobre una base instalada con el esquema v5 (DEC-02).
--
-- Qué hace (una transacción, sin borrar ni modificar ninguna fila existente salvo la nueva columna):
--   1. PerfilMedicion: agrega fechaVencimientoDatosPersonales (DATETIME2(3), NULL).
--   2. Completa la columna en los pacientes institucionales que ya existen: última medición (fechaUltimaMedicion) o,
--      si no tienen ninguna, el alta (fechaCreacion), más 1 año. Desde ahí, cada medición completada la renueva.
--
-- Distinto de fechaExpiracionDatosPersonales: esa columna marca la BAJA (fin de la conservación de 12 meses tras la baja).
-- Esta solo informa cuándo vencen los datos personales cargados, sin cambiar el estado ni la depuración de los pacientes.
--
-- Idempotente. Requiere permiso de DDL (lo aplica quien administra la base).
--   sqlcmd -S <servidor> -d <base> -I -i GlucoLume_vencimiento_datos_paciente.sql -v CONFIRMAR="ACTUALIZAR_VENCIMIENTO_DATOS"
-- Antes: respaldo restaurable (BACKUP ... WITH CHECKSUM) y, si hay dudas, probar el script en una copia restaurada.
-- Reversión: ALTER TABLE dbo.PerfilMedicion DROP COLUMN fechaVencimientoDatosPersonales (la columna no la usa ningún otro proceso).
-- Mientras no se aplique, el alta de pacientes falla al guardar la fecha: aplicar antes de desplegar el backend nuevo.

:on error exit

IF N'$(CONFIRMAR)' <> N'ACTUALIZAR_VENCIMIENTO_DATOS'
   OR OBJECT_ID(N'dbo.PerfilMedicion', N'U') IS NULL
   OR COL_LENGTH(N'dbo.PerfilMedicion', N'fechaExpiracionDatosPersonales') IS NULL
BEGIN
    RAISERROR(N'Falta -v CONFIRMAR="ACTUALIZAR_VENCIMIENTO_DATOS" o la base no tiene el esquema v5 de PerfilMedicion: no se hizo nada.', 16, 1);
    SET NOEXEC ON;
END
GO

SET XACT_ABORT ON;
GO

-- Lote aparte: SQL Server valida las columnas de un lote al compilarlo, así que la columna nueva tiene que existir antes del UPDATE.
IF COL_LENGTH(N'dbo.PerfilMedicion', N'fechaVencimientoDatosPersonales') IS NULL
    ALTER TABLE dbo.PerfilMedicion ADD fechaVencimientoDatosPersonales DATETIME2(3) NULL;
GO

BEGIN TRANSACTION;

UPDATE dbo.PerfilMedicion
   SET fechaVencimientoDatosPersonales = DATEADD(YEAR, 1, COALESCE(fechaUltimaMedicion, fechaCreacion))
 WHERE tipoPerfil = N'INSTITUCIONAL'
   AND fechaVencimientoDatosPersonales IS NULL;

COMMIT TRANSACTION;
GO
