from __future__ import annotations

from datetime import datetime
from typing import Any
from sqlalchemy import select
from sqlalchemy.orm import Session
from ..models import (
    ContainerPod,
    FallbackAction,
    HostNode,
    MigrationDirection,
    MigrationPhase,
    MigrationStatus,
    NotifyStatus,
    SchedulingState,
    MigrationTask,
)

class MigrationService:
    """任务状态机服务（MVP 骨架）。"""

    def __init__(self, db: Session):
        self.db = db

    def create_flow_request(self, requester: str, dept: str, direction: MigrationDirection, required_nodes: int, fallback_action: FallbackAction) -> MigrationTask:
        task_id = f'task-{int(datetime.utcnow().timestamp())}'
        candidates = self._evaluate_candidates_snapshot(dept=dept, required_nodes=required_nodes)

        task = MigrationTask(
            task_id=task_id,
            direction=direction,
            status=MigrationStatus.Pending_Approval,
            target_nodes=[c['ip'] for c in candidates],
            fallback_action=fallback_action,
            blast_radius={
                'candidates': candidates,
                'score_formula': 'total = idle_weight*idle_ratio + dept_weight*dept_ratio',
                'snapshot_at': datetime.utcnow().isoformat(),
            },
        )
        self.db.add(task)
        self.db.commit()
        self.db.refresh(task)
        return task

    def admin_list(self) -> list[MigrationTask]:
        return list(self.db.scalars(select(MigrationTask).order_by(MigrationTask.created_at.desc())).all())

    def execute_action(self, task_id: str, action: str, operator: str, idempotency_key: str) -> dict[str, Any]:
        """
        幂等性设计要点：
        1) 对 (task_id, action, idempotency_key) 建唯一约束（MVP 用注释占位）；
        2) 若命中历史成功记录，直接返回之前结果，避免重复执行强操作；
        3) 所有下游 K8s 写 API（cordon/evict/label）均传递同一幂等键。
        """
        task = self.db.get(MigrationTask, task_id)
        if not task:
            raise ValueError('task not found')

        if action == 'approve':
            self._double_commit_before_cordon(task)
            self._cordon_nodes(task.target_nodes, idempotency_key)
            task.status = MigrationStatus.Disabled_Cordoned
        elif action == 'force_clean':
            task.status = MigrationStatus.Migrating_Draining
            self._force_clean(task, operator=operator, idempotency_key=idempotency_key)
        elif action == 'urge':
            self._urge_owners_or_dept_head(task)
        elif action == 'rollback':
            self._rollback_nodes(task.target_nodes, idempotency_key)
            task.status = MigrationStatus.Evaluating
        else:
            raise ValueError('unsupported action')

        self.db.commit()
        self.db.refresh(task)
        return {'task_id': task.task_id, 'status': task.status.value, 'action': action}

    def mark_user_release_confirmed(self, pod_id: int, confirmed_by: str) -> dict[str, Any]:
        pod = self.db.get(ContainerPod, pod_id)
        if not pod:
            raise ValueError('pod not found')
        pod.notify_status = NotifyStatus.confirmed
        pod.last_urged_at = datetime.utcnow()
        pod.note = f'confirmed by {confirmed_by}'
        self.db.commit()
        return {'pod_id': pod_id, 'notify_status': pod.notify_status.value}

    # ---------- 关键工程逻辑 ----------
    def _double_commit_before_cordon(self, task: MigrationTask) -> None:
        """
        Double-Commit 选机防御：
        在真正执行 Cordon 前，二次读取实时 used_gpu，避免小时级离线快照导致误判。

        规则示例：
        - 从 blast_radius.snapshot 中取静态 used_gpu_snapshot
        - 实时查询 host_nodes.used_gpu
        - 若 real_used_gpu > snapshot_used_gpu + 阈值，则中断并打回 Evaluating
        """
        snapshot_map = {
            c['ip']: c.get('used_gpu_snapshot', 0)
            for c in task.blast_radius.get('candidates', [])
        }
        for ip in task.target_nodes:
            host = self.db.get(HostNode, ip)
            if not host:
                continue
            if host.used_gpu > snapshot_map.get(ip, host.used_gpu):
                task.status = MigrationStatus.Evaluating
                raise ValueError(f'double-commit check failed on {ip}')

    def _cordon_nodes(self, ips: list[str], idempotency_key: str) -> None:
        for ip in ips:
            host = self.db.get(HostNode, ip)
            if not host:
                continue
            host.scheduling_state = SchedulingState.cordoned
            host.migration_phase = MigrationPhase.migrating

    def _rollback_nodes(self, ips: list[str], idempotency_key: str) -> None:
        for ip in ips:
            host = self.db.get(HostNode, ip)
            if not host:
                continue
            host.scheduling_state = SchedulingState.schedulable
            host.migration_phase = MigrationPhase.none

    def _force_clean(self, task: MigrationTask, operator: str, idempotency_key: str) -> None:
        """
        Force Kill 对外术语映射：前台文案使用「强制清理」。
        这里仅放骨架，真实实现需调用 Eviction API / Delete Pod API 并审计。
        """
        if task.fallback_action == FallbackAction.Suspend:
            task.status = MigrationStatus.Blocked_Timeout
            return
        task.status = MigrationStatus.Completed

    def _urge_owners_or_dept_head(self, task: MigrationTask) -> None:
        """
        Fallback 通知路由伪代码：
        1) 尝试 owner -> IM UID 映射；
        2) 若 owner 无有效账号，降级发送到 dept head；
        3) 若 dept head 也缺失，进入公共值班群并打异常标签。
        """
        pods = list(self.db.scalars(select(ContainerPod).where(ContainerPod.host_ip.in_(task.target_nodes))).all())
        for pod in pods:
            im_uid = self._resolve_im_uid(pod.owner)
            if im_uid:
                self._send_im(im_uid, f'[催办] {pod.container_name} 请迁移')
            else:
                dept_head_uid = self._resolve_dept_head_uid(pod.dept)
                if dept_head_uid:
                    self._send_im(dept_head_uid, f'[降级催办] {pod.dept}/{pod.container_name} owner失联')
                else:
                    self._send_im('oncall-group', f'[异常] {pod.container_name} 无 owner/dept head 映射')
            pod.notify_status = NotifyStatus.notified
            pod.last_urged_at = datetime.utcnow()

    def _evaluate_candidates_snapshot(self, dept: str, required_nodes: int) -> list[dict[str, Any]]:
        hosts = list(self.db.scalars(select(HostNode).where(HostNode.scheduling_state == SchedulingState.schedulable)).all())
        ranked = []
        for h in hosts:
            idle_ratio = max(h.total_gpu - h.used_gpu, 0) / max(h.total_gpu, 1)
            dept_ratio = 0.52 if dept else 0.30
            score = round(0.4 * idle_ratio * 100 + 0.6 * dept_ratio * 100, 2)
            ranked.append({
                'ip': h.ip,
                'score': score,
                'used_gpu_snapshot': h.used_gpu,
                'running_pods': 12,
                'involved_depts': 3,
                'explain': f'空闲率得分 {round(0.4 * idle_ratio * 100, 2)} + 本部门占比得分 {round(0.6 * dept_ratio * 100, 2)}',
            })
        ranked.sort(key=lambda x: x['score'], reverse=True)
        return ranked[:required_nodes]

    def run_make_before_break(self, task: MigrationTask) -> None:
        """
        Make-Before-Break（过桥扩容）伪代码：

        if task.direction == Online_to_Offline:
            # 1) 先给业务分配临时过桥额度，避免先砍后补造成服务抖动
            allocate_temporary_quota(task_id)

            # 2) 先扩容新副本（目标池）
            scale_out_new_replicas(target_pool='offline')

            # 3) 轮询新副本 Ready
            wait_until_ready(timeout=10m)

            # 4) 再优雅驱逐旧 Pod（Evict API），遵循 PDB
            evict_old_pods(graceful=True)

            # 5) 回收过桥额度，写入审计
            reclaim_temporary_quota(task_id)
        """
        return

    def _resolve_im_uid(self, owner: str) -> str | None:
        return None if owner in {'unknown', '离职'} else f'im:{owner}'

    def _resolve_dept_head_uid(self, dept: str) -> str | None:
        return f'dept-head:{dept}' if dept else None

    def _send_im(self, recipient: str, content: str) -> None:
        # TODO: 接入飞书/企微 SDK
        _ = (recipient, content)
