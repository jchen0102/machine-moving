from __future__ import annotations

import enum
from datetime import datetime
from sqlalchemy import Boolean, DateTime, Enum, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column
from .db import Base

class MigrationDirection(str, enum.Enum):
    Online_to_Offline = 'Online_to_Offline'
    Offline_to_Online = 'Offline_to_Online'

class MigrationStatus(str, enum.Enum):
    Evaluating = 'Evaluating'
    Pending_Approval = 'Pending_Approval'
    Disabled_Cordoned = 'Disabled_Cordoned'
    Migrating_Draining = 'Migrating_Draining'
    Blocked_Timeout = 'Blocked_Timeout'
    Completed = 'Completed'

class FallbackAction(str, enum.Enum):
    Suspend = 'Suspend'
    ForceKill = 'ForceKill'

class SchedulingState(str, enum.Enum):
    schedulable = 'schedulable'
    cordoned = 'cordoned'

class MigrationPhase(str, enum.Enum):
    none = 'none'
    migrating = 'migrating'
    cleaning = 'cleaning'

class TargetPool(str, enum.Enum):
    online = 'online'
    offline = 'offline'

class NotifyStatus(str, enum.Enum):
    unnotified = 'unnotified'
    notified = 'notified'
    confirmed = 'confirmed'

class MigrationTask(Base):
    __tablename__ = 'migration_tasks'

    task_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    direction: Mapped[MigrationDirection] = mapped_column(Enum(MigrationDirection), nullable=False)
    status: Mapped[MigrationStatus] = mapped_column(Enum(MigrationStatus), nullable=False, default=MigrationStatus.Evaluating)
    target_nodes: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    fallback_action: Mapped[FallbackAction] = mapped_column(Enum(FallbackAction), nullable=False, default=FallbackAction.Suspend)
    blast_radius: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class HostNode(Base):
    __tablename__ = 'host_nodes'

    ip: Mapped[str] = mapped_column(String(64), primary_key=True)
    total_gpu: Mapped[int] = mapped_column(Integer, nullable=False)
    used_gpu: Mapped[int] = mapped_column(Integer, nullable=False)
    gpu_type: Mapped[str] = mapped_column(String(32), nullable=False)
    scheduling_state: Mapped[SchedulingState] = mapped_column(Enum(SchedulingState), nullable=False, default=SchedulingState.schedulable)
    migration_phase: Mapped[MigrationPhase] = mapped_column(Enum(MigrationPhase), nullable=False, default=MigrationPhase.none)
    target_pool: Mapped[TargetPool] = mapped_column(Enum(TargetPool), nullable=False)
    bound_task_id: Mapped[str | None] = mapped_column(String(64), ForeignKey('migration_tasks.task_id'), nullable=True)

class ContainerPod(Base):
    __tablename__ = 'container_pods'

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    host_ip: Mapped[str] = mapped_column(String(64), ForeignKey('host_nodes.ip'), index=True)
    container_name: Mapped[str] = mapped_column(String(128), nullable=False)
    owner: Mapped[str] = mapped_column(String(64), nullable=False)
    dept: Mapped[str] = mapped_column(String(64), nullable=False)
    gpu_used: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    notify_status: Mapped[NotifyStatus] = mapped_column(Enum(NotifyStatus), nullable=False, default=NotifyStatus.unnotified)
    last_urged_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    deadline: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    is_bridging: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
