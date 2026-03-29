# Agent 在离线流转控制台 · 前端 Demo

对应文档：

- `../基于Agent的集群节点在离线自动化流转系统设计文档.md`
- `../基于Agent的集群节点在离线自动化流转-UI与信息架构设计.md`

## 运行

```bash
cd agent-flow-console
npm install
npm run dev
```

技术栈：Vite · React 18 · TypeScript · Tailwind CSS · Ant Design 5。

## 包含界面

- **工作台**：Phase 管线、进行中/卡点统计、任务速览  
- **流转需求**：需求单列表 + **新建流转需求** Modal（NL + 结构化字段）  
- **选机与算力画像**：数据健康度条、Cost Model 排名表（Mock）  
- **任务编排**：任务表 + **编排详情** 抽屉（四阶段 Timeline + Tools）  
- **触达与协同**：IM 记录表  

数据均为 Mock，无后端。
