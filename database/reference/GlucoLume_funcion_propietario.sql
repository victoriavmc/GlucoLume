-- GlucoLume - Función profesional «Propietario/a» (informada). Idempotente: vuelve a crear la restricción de funcionProfesional
-- con la nueva opción PROPIETARIO. No cambia datos ni permisos. Uso (sqlcmd -I -b, con respaldo previo):
--   sqlcmd -S <servidor> -E -C -I -b -d GlucoLume -i GlucoLume_funcion_propietario.sql
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_InstitucionUsuario_funcionProfesional')
    ALTER TABLE dbo.InstitucionUsuario DROP CONSTRAINT CK_InstitucionUsuario_funcionProfesional;
GO
ALTER TABLE dbo.InstitucionUsuario WITH CHECK ADD CONSTRAINT CK_InstitucionUsuario_funcionProfesional CHECK
  (([funcionProfesional] IS NULL OR [funcionProfesional]=N'OPERADOR' OR [funcionProfesional]=N'ENFERMERO'
    OR [funcionProfesional]=N'MEDICO' OR [funcionProfesional]=N'PROPIETARIO'));
GO
