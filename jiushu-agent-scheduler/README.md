# 九数算法中心 · 在离线算力流转 Agent 调度舱（纯前端 MVP）

- **React + Vite + TypeScript + Tailwind CSS**
- **Lucide Icons**（未引入完整 shadcn CLI，样式按 shadcn/Zinc 暗色体系手写）
- **PapaParse** 浏览器解析 CSV
- **无后端**：`calculateScores` 在 TS 中实现选机铁律与打分

## 运行

```bash
cd jiushu-agent-scheduler
npm install
npm run dev
```

## 数据文件

可使用仓库内真实样例：

- `agent-flow-demo/demodocs/00e67aae-0b24-4566-b456-44d98d9d75c5.csv`（节点）
- `agent-flow-demo/demodocs/3d0b96ce-71e2-42ff-81fb-710404b31657.csv`（Pod）

或点击界面 **「加载内置样例」** 快速体验。

## 模块

1. **ChatPanel**：Demo 意图 + 打字机回复，联动流转配置高亮  
2. **DataUploader**：双 CSV 上传  
3. **ScoreBoard**：CoT 展开 + 人工否决  
4. **TerminalModal**：Mock 执行日志 + 自主纠错剧情 + 成功态
