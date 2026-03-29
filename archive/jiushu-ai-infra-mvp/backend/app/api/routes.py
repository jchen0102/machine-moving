from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from ..db import get_db
from ..schemas import FlowRequestCreate, FlowTaskAdminItem, NotifyConfirmRequest, TaskExecuteRequest
from ..services.migration_service import MigrationService

router = APIRouter(prefix='/api/v1', tags=['flow'])

@router.post('/flow-requests')
def create_flow_request(payload: FlowRequestCreate, db: Session = Depends(get_db)):
    service = MigrationService(db)
    task = service.create_flow_request(
        requester=payload.requester,
        dept=payload.dept,
        direction=payload.direction,
        required_nodes=payload.required_nodes,
        fallback_action=payload.fallback_action,
    )
    return {'task_id': task.task_id, 'status': task.status.value}

@router.get('/flow-tasks/admin-list', response_model=list[FlowTaskAdminItem])
def get_admin_list(db: Session = Depends(get_db)):
    service = MigrationService(db)
    return service.admin_list()

@router.post('/flow-tasks/{task_id}/execute')
def execute_task(task_id: str, payload: TaskExecuteRequest, db: Session = Depends(get_db)):
    service = MigrationService(db)
    try:
        return service.execute_action(task_id=task_id, action=payload.action, operator=payload.operator, idempotency_key=payload.idempotency_key)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post('/notifications/confirm-release')
def confirm_release(payload: NotifyConfirmRequest, db: Session = Depends(get_db)):
    service = MigrationService(db)
    try:
        return service.mark_user_release_confirmed(payload.pod_id, payload.confirmed_by)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
