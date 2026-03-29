# 九数算法中心 - 在离线算力流转系统 MVP

全栈骨架：FastAPI + React(TS) + Tailwind + Ant Design。

## 目录
- `backend/`: API、状态机服务、ORM 模型
- `frontend/`: User/Admin 双视图

## 后端启动
```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8788
```

## 前端启动
```bash
cd frontend
npm install
npm run dev
```
