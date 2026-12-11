# Julia Acosta (institucion3): histórico y 7/30/90 días, con el mismo corte en SQL y en el tablero (dashboard.operatorDashboard).
# No escribe nada: todo dentro de una transacción que se revierte.
# En el servidor (base que usa la pantalla):  docker compose exec -T backend python - < database/demo/validar_julia.py
# En una base local de prueba, desde backend/: python ../database/demo/validar_julia.py "mssql+pyodbc://..."
import sys
sys.stdout.reconfigure(encoding="utf-8")
from datetime import datetime, timedelta
from unittest import mock
from sqlalchemy import select, text
from app.models.user import User
from app.models.institution import Institution
from app.models.institutionUser import InstitutionUser
from app.services import dashboard
from app.utils import timeZone

SQL = text("""SELECT COUNT(*) FROM dbo.Medicion m
JOIN dbo.Auditoria a ON a.idRegistro = m.idMedicion AND a.tablaAfectada = 'Medicion' AND a.accion = 'INICIAR_MEDICION'
JOIN dbo.PerfilMedicion p ON p.idPerfilMedicion = m.idPerfilMedicion
WHERE a.idRelacionado = :rel AND p.idInstitucion = :inst AND m.fechaHoraInicio >= :desde AND m.fechaHoraInicio < :corte""")

def run(db):
    corte = timeZone.nowForDb().replace(microsecond=0)
    fijo = lambda: corte  # noqa: E731  el tablero y el SQL usan exactamente el mismo instante
    with mock.patch.object(dashboard, "nowForDb", fijo):
        print(f"Corte: {corte:%d/%m/%Y %H:%M:%S} (hora que guarda el sistema)")
        julia = db.scalar(select(User).where(User.usuario == "institucion3"))
        filas = db.execute(select(InstitutionUser, Institution).join(Institution, Institution.idInstitucion == InstitutionUser.idInstitucion)
                           .where(InstitutionUser.idUsuarioInvitado == julia.idUsuario, InstitutionUser.rolInstitucion == "OPERADOR")
                           .order_by(Institution.nombre)).all()
        for rel, inst in filas:
            owner = db.scalars(select(User).join(InstitutionUser, InstitutionUser.idUsuarioInvitado == User.idUsuario).where(
                InstitutionUser.idInstitucion == inst.idInstitucion, InstitutionUser.rolInstitucion == "PROPIETARIO")).first()
            n = lambda desde: db.execute(SQL, {"rel": rel.idInstitucionUsuario, "inst": inst.idInstitucion, "desde": desde, "corte": corte}).scalar()  # noqa: E731
            tab = {d: dashboard.operatorDashboard(db, owner, inst.idInstitucion, str(rel.idInstitucionUsuario), d) for d in (7, 30, 90)}
            t = lambda d: tab[d].medicionesEnPeriodo + tab[d].medicionesEnPeriodoDemo  # noqa: E731
            hist_t = tab[90].medicionesRealizadas + tab[90].medicionesRealizadasDemo
            print(f"{inst.nombre:<28} SQL: hist={n(datetime(2000, 1, 1))} 90d={n(corte - timedelta(days=90))} "
                  f"30d={n(corte - timedelta(days=30))} 7d={n(corte - timedelta(days=7))}   "
                  f"tablero: hist={hist_t} 90d={t(90)} 30d={t(30)} 7d={t(7)}")

if __name__ == "__main__":
    if len(sys.argv) > 1:  # base local de prueba
        from sqlalchemy import create_engine
        from sqlalchemy.orm import Session
        conn = create_engine(sys.argv[1]).connect()
        tx = conn.begin()
        db = Session(bind=conn, join_transaction_mode="create_savepoint")
    else:  # dentro del contenedor del backend: la base que usa la pantalla
        from app.db.session import getSessionFactory
        db = getSessionFactory()()
        tx = db
    try:
        run(db)
    finally:
        tx.rollback()
