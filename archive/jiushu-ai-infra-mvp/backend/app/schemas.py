from __future__ import annotations

from datetime import datetime
from pydantic import BaseModel, Field
from .models import FallbackAction, MigrationDirection, MigrationStatus

class FlowRequestCreate(BaseModel):
    requester: str
    dept: str
    direction: MigrationDirection
    required_nodes: int = Field(ge=1, le=200)
    fallback_action: FallbackAction = FallbackAction.Suspend

class FlowTaskAdminItem(BaseModel):
    task_id: str
    direction: MigrationDirection
    status: MigrationStatus
    target_nodes: list[str]
    blast_radius: dict

class TaskExecuteRequest(BaseModel):
    action: str  # approve | force_clean | urge | rollback
    operator: str
    idempotency_key: str

class NotifyConfirmRequest(BaseModel):
    pod_id: int
    confirmed_by: str
    confirmed_at: datetime | None = None
