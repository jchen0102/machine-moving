from fastapi import FastAPI
from .api.routes import router
from .db import Base, SessionLocal, engine
from .models import ContainerPod, HostNode, MigrationPhase, NotifyStatus, SchedulingState, TargetPool

app = FastAPI(title='Jiushu AI Infra MVP', version='0.1.0')
app.include_router(router)

@app.on_event('startup')
def startup_seed():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        if db.query(HostNode).count() == 0:
            db.add_all([
                HostNode(ip='10.1.1.10', total_gpu=8, used_gpu=3, gpu_type='H800', scheduling_state=SchedulingState.schedulable, migration_phase=MigrationPhase.none, target_pool=TargetPool.online),
                HostNode(ip='10.1.1.11', total_gpu=8, used_gpu=5, gpu_type='H800', scheduling_state=SchedulingState.schedulable, migration_phase=MigrationPhase.none, target_pool=TargetPool.online),
                HostNode(ip='10.1.1.12', total_gpu=8, used_gpu=2, gpu_type='H800', scheduling_state=SchedulingState.schedulable, migration_phase=MigrationPhase.none, target_pool=TargetPool.offline),
            ])
        if db.query(ContainerPod).count() == 0:
            db.add_all([
                ContainerPod(host_ip='10.1.1.10', container_name='recsys-v2-pod-a', owner='alice', dept='推荐', gpu_used=1, notify_status=NotifyStatus.unnotified, is_bridging=True),
                ContainerPod(host_ip='10.1.1.11', container_name='recsys-v2-pod-b', owner='unknown', dept='推荐', gpu_used=1, notify_status=NotifyStatus.notified, is_bridging=True),
            ])
        db.commit()
    finally:
        db.close()

@app.get('/healthz')
def healthz():
    return {'ok': True}
