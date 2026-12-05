-- GlucoLume - Correos electrónicos en minúsculas (datos existentes)
--
-- Desde ahora, normalizeEmail (backend/app/utils/normalizers.py) guarda todo correo en minúsculas. Este script lleva los
-- correos ya guardados al mismo formato. Solo cambia la capitalización: no borra ni agrega filas.
-- Idempotente: la segunda corrida no encuentra nada para cambiar.
--
-- Si dos cuentas quedaran iguales en minúsculas, el índice único UX_Usuario_correoElectronico (collation CI por defecto)
-- ya lo impediría; en ese caso el UPDATE falla y la transacción se revierte entera.
--
-- Reversión: no hay (no se conserva la capitalización original). Respaldo previo recomendado.
--   sqlcmd -S <servidor> -d <base> -I -i GlucoLume_correos_minusculas.sql -v CONFIRMAR="CORREOS_MINUSCULAS"

:on error exit

IF N'$(CONFIRMAR)' <> N'CORREOS_MINUSCULAS' OR OBJECT_ID(N'dbo.Usuario') IS NULL
BEGIN
    RAISERROR(N'Falta -v CONFIRMAR="CORREOS_MINUSCULAS" o la base no tiene dbo.Usuario: no se hizo nada.', 16, 1);
    SET NOEXEC ON;
END
GO

SET XACT_ABORT ON;
BEGIN TRANSACTION;

-- Comparación binaria (BIN): con la collation por defecto (CI), «A» = «a» y el filtro no encontraría nada.
UPDATE dbo.Usuario
   SET correoElectronico = LOWER(correoElectronico)
 WHERE correoElectronico IS NOT NULL
   AND correoElectronico COLLATE Latin1_General_BIN <> LOWER(correoElectronico) COLLATE Latin1_General_BIN;

-- Correo al que se envían los resultados de un perfil de medición (mismo formato que el resto).
IF OBJECT_ID(N'dbo.PerfilMedicion', N'U') IS NOT NULL
    UPDATE dbo.PerfilMedicion
       SET correoResultados = LOWER(correoResultados)
     WHERE correoResultados IS NOT NULL
       AND correoResultados COLLATE Latin1_General_BIN <> LOWER(correoResultados) COLLATE Latin1_General_BIN;

COMMIT TRANSACTION;
GO
