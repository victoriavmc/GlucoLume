/*
  DEMO GlucoLume: 9 cuentas individuales (individuo1..individuo9) con datos de mediciones.
  - individuo1: cuenta individual SIN grupo.
  - individuo2: propietario/creador del grupo «Grupo familiar DEMO» (no comparte nada).
  - individuo3..individuo9: integrantes del grupo con distintos permisos de compartición.
  - Un solo dispositivo para todas las cuentas (@CodigoDispositivo). Al conectar el dispositivo real,
    cambiar codigoDispositivo por el código real (ver README de database/demo).
  - Mediciones: OXIMETRIA y GLUCOSA_EXPERIMENTAL. La glucosa lleva condicionComida
    AYUNO (antes de comer), POSTPRANDIAL (después de comer) o NO_INFORMADA.
  - Todos los datos son sintéticos. Los correos de las cuentas son individuoN@example.com,
    salvo el del propietario (@CorreoPropietario).

  Antes de ejecutar:
  1) Generar el hash de la contraseña común con el mismo algoritmo de la aplicación (desde la carpeta del repo):
       docker compose run --rm backend python -c "from app.core.security import hashPassword; print(hashPassword('TU_CONTRASEÑA'))"
     y pegar la salida (empieza con $argon2) en @HashPassword.
  2) Hacer respaldo de la base.
  3) Ejecutar:
       sqlcmd -S <servidor> -d GlucoLume -E -C -I -b -f 65001 -i 04_demo_individuos_y_grupo.sql
  Si ya existen individuo1..9 o el dispositivo, el script se detiene (THROW) y no cambia nada.
*/

SET NOCOUNT ON;
SET XACT_ABORT ON;

-- ===================== PARÁMETROS (editar) =====================
DECLARE @HashPassword      nvarchar(255) = N'PEGAR_HASH_ARGON2_AQUI';
DECLARE @CodigoDispositivo nvarchar(100) = N'DEMO-DISP-UNICO';
DECLARE @CorreoPropietario nvarchar(254) = N'victoriavmcortitrabajos@gmail.com';
DECLARE @Ancla             datetime2(3)  = '2026-11-30T13:00:00';   -- última medición de cada cuenta
DECLARE @Dias              int           = DATEDIFF(day, '2022-01-01', '2026-11-30'); -- historial desde 01/01/2022
DECLARE @Ahora             datetime2(3)  = SYSDATETIME();

-- ===================== VALIDACIONES =====================
IF @HashPassword NOT LIKE N'$argon2%'
    THROW 50001, N'Falta el hash de la contraseña en @HashPassword (ver README: generar con el backend).', 1;

IF EXISTS (SELECT 1 FROM dbo.Usuario WHERE usuario LIKE N'individuo[1-9]')
    THROW 50002, N'Ya existen cuentas individuo1..individuo9. No se carga nada.', 1;

IF EXISTS (SELECT 1 FROM dbo.Dispositivo WHERE codigoDispositivo = @CodigoDispositivo)
    THROW 50003, N'Ya existe un dispositivo con ese código. Elegir otro @CodigoDispositivo.', 1;

IF EXISTS (SELECT 1 FROM dbo.Usuario WHERE correoElectronico IN (@CorreoPropietario, N'individuo1@example.com'))
    THROW 50004, N'Ya existe una cuenta con uno de los correos del script.', 1;

-- ===================== CUENTAS =====================
-- clave: referencia interna. grupoRol NULL = sin grupo. Permisos: perfil, ultimaMedicion, historial, avisos.
DECLARE @Cuentas TABLE (
    orden            int           NOT NULL PRIMARY KEY,
    usuario          nvarchar(50)  NOT NULL,
    nombre           nvarchar(100) NOT NULL,
    apellido         nvarchar(100) NOT NULL,
    correo           nvarchar(254) NOT NULL,
    sexo             nvarchar(30)  NULL,
    nacimiento       date          NULL,
    grupoRol         nvarchar(30)  NULL,
    comparteperfil   bit NOT NULL,
    comparteUltima   bit NOT NULL,
    comparteHist     bit NOT NULL,
    notifica         bit NOT NULL,
    baseFc           int NOT NULL,
    cadencia         int NOT NULL,   -- 0 = todos los días (2-3 mediciones); n = cada n días (1-3 mediciones)
    idUsuario        uniqueidentifier NOT NULL,
    idPerfil         uniqueidentifier NOT NULL
);

INSERT INTO @Cuentas (orden, usuario, nombre, apellido, correo, sexo, nacimiento, grupoRol,
                      comparteperfil, comparteUltima, comparteHist, notifica, baseFc, cadencia, idUsuario, idPerfil)
SELECT v.orden, v.usuario, v.nombre, v.apellido, v.correo, v.sexo, v.nacimiento, v.grupoRol,
       v.p, v.u, v.h, v.n, v.baseFc, v.cadencia,
       CAST(HASHBYTES('MD5', CONCAT(N'usuario|', v.usuario)) AS uniqueidentifier),
       CAST(HASHBYTES('MD5', CONCAT(N'perfil|', v.usuario)) AS uniqueidentifier)
FROM (VALUES
    (1, N'individuo1', N'Valeria',  N'Soto',    N'individuo1@example.com',       N'FEMENINO',  '1990-03-14', NULL,          0,0,0,0, 72, 0),
    (2, N'individuo2', N'Victoria', N'MC',      @CorreoPropietario,              NULL,         NULL,         N'PROPIETARIO', 0,0,0,0, 70, 0),
    (3, N'individuo3', N'Sofía',    N'Castro',  N'individuo3@example.com',       N'FEMENINO',  '2001-11-20', N'MIEMBRO',    1,0,0,0, 68, 1),
    (4, N'individuo4', N'Nicolás',  N'Vega',    N'individuo4@example.com',       N'MASCULINO', '1975-01-09', N'MIEMBRO',    0,1,0,0, 75, 2),
    (5, N'individuo5', N'Julieta',  N'Pardo',   N'individuo5@example.com',       N'FEMENINO',  '1968-05-30', N'MIEMBRO',    0,0,1,0, 70, 3),
    (6, N'individuo6', N'Mateo',    N'Ríos',    N'individuo6@example.com',       N'MASCULINO', '1996-02-25', N'MIEMBRO',    0,0,0,1, 66, 2),
    (7, N'individuo7', N'Carla',    N'Núñez',   N'individuo7@example.com',       N'FEMENINO',  '1959-12-04', N'MIEMBRO',    1,1,1,1, 74, 0),
    (8, N'individuo8', N'Lucas',    N'Ferrari', N'individuo8@example.com',       N'MASCULINO', '1989-08-17', N'MIEMBRO',    1,1,1,1, 71, 0),
    (9, N'individuo9', N'Julia',    N'Bravo',   N'individuo9@example.com',       N'FEMENINO',  '1973-04-22', N'MIEMBRO',    1,1,1,1, 69, 0)
) AS v(orden, usuario, nombre, apellido, correo, sexo, nacimiento, grupoRol, p, u, h, n, baseFc, cadencia);

-- Grupo y dispositivo: identificadores fijos
DECLARE @IdGrupo       uniqueidentifier = CAST(HASHBYTES('MD5', N'grupo|Grupo familiar DEMO') AS uniqueidentifier);
DECLARE @IdDispositivo uniqueidentifier = CAST(HASHBYTES('MD5', CONCAT(N'dispositivo|', @CodigoDispositivo)) AS uniqueidentifier);

BEGIN TRANSACTION;

-- 1) Dispositivo único (lo usan todas las cuentas)
INSERT INTO dbo.Dispositivo (idDispositivo, codigoDispositivo, nombre, modelo, modeloSensor, versionFirmware, estado,
                             idInstitucionAsignada, idInstitucionUsuarioResponsable, fechaRegistro, fechaAsignacionInstitucional)
VALUES (@IdDispositivo, @CodigoDispositivo, N'Dispositivo DEMO único (sintético)', N'GlucoLume DEMO', N'MAX30100', N'demo-1.0',
        N'OPERATIVO', NULL, NULL, @Ahora, NULL);

-- 2) Usuarios
INSERT INTO dbo.Usuario (idUsuario, nombre, apellido, correoElectronico, usuario, tipoCuenta, estado,
                         fechaCreacion, fechaActualizacion, fechaEliminacion, fechaNacimiento, sexo,
                         notificarNuevoInicioSesion, fechaInicioGracia, fechaVencimientoGracia)
SELECT c.idUsuario, c.nombre, c.apellido, c.correo, c.usuario, N'CONSUMIDOR_FINAL', N'ACTIVO',
       @Ahora, @Ahora, NULL, c.nacimiento, c.sexo, 0, NULL, NULL
FROM @Cuentas c;

-- 3) Credenciales (contraseña común, hash generado por el backend)
INSERT INTO dbo.CredencialLocal (idCredencialLocal, idUsuario, passwordHash, requiereCambioPassword,
                                 intentosFallidosConsecutivos, fechaUltimoIntentoFallido, bloqueadoHasta,
                                 fechaUltimoCambioPassword, fechaCreacion, fechaActualizacion)
SELECT CAST(HASHBYTES('MD5', CONCAT(N'credencial|', c.usuario)) AS uniqueidentifier), c.idUsuario, @HashPassword, 0,
       0, NULL, NULL, @Ahora, @Ahora, @Ahora
FROM @Cuentas c;

-- 4) Consentimientos (política de privacidad y datos experimentales), versiones vigentes del backend
INSERT INTO dbo.ConsentimientoUsuario (idConsentimiento, idUsuario, tipo, version, estado, fechaHora)
SELECT CAST(HASHBYTES('MD5', CONCAT(N'consentimiento|', c.usuario, N'|', t.tipo)) AS uniqueidentifier),
       c.idUsuario, t.tipo, t.version, N'ACEPTADO', @Ahora
FROM @Cuentas c
CROSS JOIN (VALUES (N'POLITICA_PRIVACIDAD', N'1.3'), (N'DATOS_EXPERIMENTALES', N'1.0')) AS t(tipo, version);

-- 5) Grupo familiar y vínculos (propietario + 7 integrantes; individuo1 queda sin grupo)
INSERT INTO dbo.Grupo (idGrupo, nombre, descripcion, estado, fechaCreacion, fechaActualizacion)
VALUES (@IdGrupo, N'Grupo familiar DEMO', N'Grupo familiar sintético de demostración académica.', N'ACTIVO', @Ahora, @Ahora);

INSERT INTO dbo.GrupoUsuario (idGrupoUsuario, idGrupo, idUsuario, rolGrupo, estadoRelacion, nivelComparticion,
                              fechaInvitacion, fechaIncorporacion, fechaBaja, visualiza,
                              compartePerfil, comparteUltimaMedicion, comparteHistorial, notificaMedicion)
SELECT CAST(HASHBYTES('MD5', CONCAT(N'vinculo-grupo|', c.usuario)) AS uniqueidentifier), @IdGrupo, c.idUsuario,
       c.grupoRol, N'ACTIVO', N'NINGUNA',
       '2021-12-29T00:00:00', '2021-12-30T00:00:00', NULL, 1,
       c.comparteperfil, c.comparteUltima, c.comparteHist, c.notifica
FROM @Cuentas c
WHERE c.grupoRol IS NOT NULL;

-- 6) Vínculo de cada cuenta con el dispositivo único
INSERT INTO dbo.VinculoCuentaDispositivo (idVinculo, idUsuario, idDispositivo, fechaVinculo)
SELECT CAST(HASHBYTES('MD5', CONCAT(N'vinculo|', c.usuario)) AS uniqueidentifier), c.idUsuario, @IdDispositivo,
       '2022-01-01T00:00:00'
FROM @Cuentas c;

-- 7) Perfiles de medición (consumidor final)
INSERT INTO dbo.PerfilMedicion (idPerfilMedicion, tipoPerfil, idUsuario, idInstitucionUsuarioResponsable,
                                identificadorPseudonimo, nombre, apellido, dni, fechaNacimiento, edadDeclarada,
                                sexoModelo, fechaCreacion, fechaUltimaMedicion, fechaExpiracionDatosPersonales,
                                fechaDepuracionDatosPersonales, correoResultados, fechaAutorizacionCorreo,
                                fechaExpiracionCorreo, idInstitucion)
SELECT c.idPerfil, N'CONSUMIDOR_FINAL', c.idUsuario, NULL,
       NULL, c.nombre, c.apellido, NULL, c.nacimiento, NULL,
       c.sexo, @Ahora, NULL, NULL,
       NULL, NULL, NULL,
       NULL, NULL
FROM @Cuentas c;

-- 8) Mediciones: días y ranuras por cuenta; ranura 9 = medición de cierre a las 13:00 del último día
;WITH Dias AS (
    SELECT TOP (@Dias + 1) CAST(ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) - 1 AS int) AS d
    FROM sys.all_objects a CROSS JOIN sys.all_objects b
),
Ranuras AS (
    SELECT v AS s FROM (VALUES (1), (2), (3), (9)) AS x(v)
),
Base AS (
    SELECT c.orden, c.usuario, c.idPerfil, c.nombre, c.apellido, c.sexo, c.nacimiento, c.baseFc, c.cadencia,
           dd.d, rr.s,
           ABS(CAST(CAST(SUBSTRING(HASHBYTES('MD5', CONCAT(c.usuario,'|',dd.d,'|',rr.s,'|a')),1,4) AS int) AS bigint)) AS ha,
           ABS(CAST(CAST(SUBSTRING(HASHBYTES('MD5', CONCAT(c.usuario,'|',dd.d,'|',rr.s,'|b')),1,4) AS int) AS bigint)) AS hb,
           ABS(CAST(CAST(SUBSTRING(HASHBYTES('MD5', CONCAT(c.usuario,'|',dd.d,'|',rr.s,'|c')),1,4) AS int) AS bigint)) AS hc,
           ABS(CAST(CAST(SUBSTRING(HASHBYTES('MD5', CONCAT(c.usuario,'|',dd.d,'|',rr.s,'|d')),1,4) AS int) AS bigint)) AS hd,
           ABS(CAST(CAST(SUBSTRING(HASHBYTES('MD5', CONCAT(c.usuario,'|',dd.d,'|',rr.s,'|e')),1,4) AS int) AS bigint)) AS he,
           ABS(CAST(CAST(SUBSTRING(HASHBYTES('MD5', CONCAT(c.usuario,'|',dd.d,'|',rr.s,'|f')),1,4) AS int) AS bigint)) AS hf,
           ABS(CAST(CAST(SUBSTRING(HASHBYTES('MD5', CONCAT(c.usuario,'|',dd.d,'|',rr.s,'|g')),1,4) AS int) AS bigint)) AS hg,
           ABS(CAST(CAST(SUBSTRING(HASHBYTES('MD5', CONCAT(c.usuario,'|',dd.d,'|',rr.s,'|h')),1,4) AS int) AS bigint)) AS hh,
           ABS(CAST(CAST(SUBSTRING(HASHBYTES('MD5', CONCAT(c.usuario,'|',dd.d,'|',rr.s,'|i')),1,4) AS int) AS bigint)) AS hi,
           ABS(CAST(CAST(SUBSTRING(HASHBYTES('MD5', CONCAT(c.usuario,'|',dd.d,'|',rr.s,'|j')),1,4) AS int) AS bigint)) AS hj,
           ABS(CAST(CAST(SUBSTRING(HASHBYTES('MD5', CONCAT(c.usuario,'|',dd.d,'|',rr.s,'|k')),1,4) AS int) AS bigint)) AS hk
    FROM @Cuentas c
    CROSS JOIN Dias dd
    CROSS JOIN Ranuras rr
    WHERE (rr.s = 9 AND dd.d = 0)
       OR (rr.s < 9 AND (c.cadencia = 0 OR dd.d % NULLIF(c.cadencia, 0) = 0))
),
Ocurrencias AS (
    -- Cuántas mediciones de ranura normal tiene ese día (la ranura 9 siempre existe en el día 0)
    SELECT b.*,
           CASE WHEN b.cadencia = 0
                THEN CASE WHEN b.d = 0 THEN 1 + b.hc % 2 ELSE 2 + b.hc % 2 END
                ELSE CASE WHEN b.d = 0 THEN b.hc % 3 ELSE 1 + b.hc % 3 END
           END AS nNormales
    FROM Base b
),
Filas AS (
    SELECT o.*,
           CASE
               WHEN o.s = 9 THEN N'COMPLETADA'
               WHEN o.hd % 100 < 2 THEN N'INVALIDA'
               WHEN o.hd % 100 < 6 THEN N'CANCELADA'
               ELSE N'COMPLETADA'
           END AS estado,
           CASE WHEN o.ha % 10 < 6 THEN N'GLUCOSA_EXPERIMENTAL' ELSE N'OXIMETRIA' END AS modo
    FROM Ocurrencias o
    WHERE o.s = 9 OR o.s <= o.nNormales
),
Cond AS (
    SELECT f.*,
           CASE WHEN f.modo = N'GLUCOSA_EXPERIMENTAL'
                THEN CHOOSE(1 + CAST(f.hb % 3 AS int), N'AYUNO', N'POSTPRANDIAL', N'NO_INFORMADA')
                ELSE N'NO_INFORMADA' END AS condicion
    FROM Filas f
),
Tiempos AS (
    SELECT q.*,
           DATEADD(minute,
                   CASE WHEN q.s = 9 THEN 0 ELSE CAST(q.hf % 60 AS int) END,
                   DATEADD(hour,
                           CASE WHEN q.s = 9 THEN 13
                                WHEN q.d = 0 THEN 7 + CAST(q.he % 6 AS int)
                                ELSE 7 + CAST(q.he % 16 AS int) END,
                           DATEADD(day, -q.d, CAST(CAST(@Ancla AS date) AS datetime2(3))))) AS inicio,
           CASE WHEN q.condicion = N'AYUNO' THEN 480 + CAST(q.hg % 241 AS int)
                WHEN q.condicion = N'POSTPRANDIAL' THEN 45 + CAST(q.hg % 136 AS int)
                ELSE NULL END AS minutosComida
    FROM Cond q
),
Valores AS (
    SELECT t.*,
           CAST(CASE WHEN t.estado = N'COMPLETADA' AND t.modo = N'GLUCOSA_EXPERIMENTAL' THEN 1 ELSE 0 END AS bit) AS esGlucosa,
           (CASE WHEN t.condicion = N'AYUNO' THEN 78
                 WHEN t.condicion = N'POSTPRANDIAL' THEN 118 ELSE 92 END) AS rangoBajo,
           (CASE WHEN t.condicion = N'AYUNO' THEN 104
                 WHEN t.condicion = N'POSTPRANDIAL' THEN 172 ELSE 138 END) AS rangoAlto
    FROM Tiempos t
),
Glucosa AS (
    SELECT v.*,
           CASE WHEN v.hf % 100 < 10 THEN 55
                WHEN v.hf % 100 < 22 THEN CASE WHEN v.condicion = N'AYUNO' THEN 108
                                               WHEN v.condicion = N'POSTPRANDIAL' THEN 176 ELSE 142 END
                ELSE v.rangoBajo END AS glucBaja,
           CASE WHEN v.hf % 100 < 10 THEN 70
                WHEN v.hf % 100 < 22 THEN CASE WHEN v.condicion = N'AYUNO' THEN 140
                                               WHEN v.condicion = N'POSTPRANDIAL' THEN 235 ELSE 190 END
                ELSE v.rangoAlto END AS glucAlta
    FROM Valores v
),
Final AS (
    SELECT g.*,
           CASE WHEN g.esGlucosa = 1
                THEN CAST((g.glucBaja * 10 + CAST(g.hj % ((g.glucAlta - g.glucBaja) * 10 + 1) AS int)) / 10.0 AS decimal(8,2))
                ELSE NULL END AS glucosa,
           CASE WHEN g.estado = N'COMPLETADA'
                THEN CASE WHEN g.baseFc - 8 + CAST(g.hh % 23 AS int) < 52 THEN 52
                          WHEN g.baseFc - 8 + CAST(g.hh % 23 AS int) > 110 THEN 110
                          ELSE g.baseFc - 8 + CAST(g.hh % 23 AS int) END
                ELSE NULL END AS fc,
           CASE WHEN g.estado = N'COMPLETADA' THEN CAST((950 + CAST(g.hi % 46 AS int)) / 10.0 AS decimal(5,2)) END AS spo2,
           CASE WHEN g.estado = N'COMPLETADA' THEN CAST(0.720 + CAST(g.hc % 27 AS int) / 100.0 AS decimal(6,3)) END AS calidad,
           CASE WHEN g.estado = N'COMPLETADA' THEN CAST(1.8 + CAST(g.hk % 1100 AS int) / 1000.0 AS decimal(10,5)) END AS indice,
           CASE WHEN g.estado = N'COMPLETADA' THEN 8 + CAST(g.hb % 18 AS int) END AS lecturas,
           CASE WHEN g.nacimiento IS NULL THEN NULL
                ELSE DATEDIFF(year, g.nacimiento, CAST(g.inicio AS date))
                     - CASE WHEN DATEADD(year, DATEDIFF(year, g.nacimiento, CAST(g.inicio AS date)), g.nacimiento)
                                 > CAST(g.inicio AS date) THEN 1 ELSE 0 END
           END AS edad
    FROM Glucosa g
)
INSERT INTO dbo.Medicion (
    idMedicion, idPerfilMedicion, idDispositivo, idMatriz, modoMedicion, estadoMedicion,
    fechaHoraInicio, fechaHoraFin, fechaHoraUltimaComida, condicionComida, edadAlMomento, sexoModelo,
    versionFirmwareAlMomento, modeloSensorAlMomento, versionAlgoritmo, calidadSenal, spo2, frecuenciaCardiaca,
    glucosaEstimada, observacion, origenGlucosa, glucosaDispositivo, unidadGlucosa, indiceOptico,
    lecturasEstabilizadas, idReglaMatriz, fechaVencimientoRetencion
)
SELECT CAST(HASHBYTES('MD5', CONCAT(N'medicion|', f.usuario, N'|', f.d, N'|', f.s)) AS uniqueidentifier),
       f.idPerfil, @IdDispositivo, NULL, f.modo, f.estado,
       f.inicio, DATEADD(minute, 2, f.inicio),
       CASE WHEN f.minutosComida IS NULL THEN NULL ELSE DATEADD(minute, -f.minutosComida, f.inicio) END,
       f.condicion, f.edad, f.sexo,
       CASE WHEN f.estado = N'COMPLETADA' THEN N'demo-1.0' END,
       N'MAX30100',
       CASE WHEN f.estado = N'COMPLETADA' THEN N'firmware-glucolume-max30100-v1' END,
       f.calidad, f.spo2, f.fc,
       NULL,
       N'DEMO - medición sintética de demostración académica. No es un dato médico ni un resultado validado.',
       CASE WHEN f.glucosa IS NOT NULL THEN N'DEMO' END,
       f.glucosa,
       CASE WHEN f.glucosa IS NOT NULL THEN N'mg/dL' END,
       f.indice, f.lecturas, NULL, NULL
FROM Final f
OPTION (MAXRECURSION 0);

-- 9) Última medición completada de cada perfil (como la aplicación)
UPDATE p
SET p.fechaUltimaMedicion = x.ultima
FROM dbo.PerfilMedicion p
CROSS APPLY (
    SELECT MAX(m.fechaHoraFin) AS ultima
    FROM dbo.Medicion m
    WHERE m.idPerfilMedicion = p.idPerfilMedicion AND m.estadoMedicion = N'COMPLETADA'
) x
WHERE p.idPerfilMedicion IN (SELECT idPerfil FROM @Cuentas);

COMMIT TRANSACTION;

-- ===================== RESUMEN =====================
SELECT c.orden, c.usuario, c.nombre + N' ' + c.apellido AS persona,
       ISNULL(c.grupoRol, N'SIN GRUPO') AS grupo,
       CASE WHEN c.grupoRol IS NULL THEN N'-'
            ELSE CONCAT(CASE WHEN c.comparteperfil = 1 THEN N'Básicos ' ELSE N'' END,
                        CASE WHEN c.comparteUltima = 1 THEN N'Última ' ELSE N'' END,
                        CASE WHEN c.comparteHist = 1 THEN N'Historial ' ELSE N'' END,
                        CASE WHEN c.notifica = 1 THEN N'Avisos' ELSE N'' END) END AS compartido,
       (SELECT COUNT(*) FROM dbo.Medicion m WHERE m.idPerfilMedicion = c.idPerfil) AS mediciones,
       (SELECT COUNT(*) FROM dbo.Medicion m WHERE m.idPerfilMedicion = c.idPerfil AND m.modoMedicion = N'GLUCOSA_EXPERIMENTAL') AS glucosa,
       (SELECT COUNT(*) FROM dbo.Medicion m WHERE m.idPerfilMedicion = c.idPerfil AND m.modoMedicion = N'OXIMETRIA') AS oximetria
FROM @Cuentas c
ORDER BY c.orden;
