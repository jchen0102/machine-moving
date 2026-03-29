/**
 * UserCanvas 组件 - 业务方视角的资源释放确认
 */

interface ReleaseItem {
  hostIp: string;
  appName: string;
  containerId: string;
}

interface UserCanvasProps {
  releaseItems: ReleaseItem[];
  onConfirm: () => Promise<void>;
  loading?: boolean;
}

export function UserCanvas({ releaseItems, onConfirm, loading = false }: UserCanvasProps) {
  return (
    <div className="flex flex-col gap-4">
      {/* 头部提示 */}
      <div className="mx-5 mt-5 px-4 py-3 rounded-xl border" style={{ background: '#fef3c7', borderColor: '#fcd34d' }}>
        <div className="flex items-center gap-2">
          <span className="text-lg">⏳</span>
          <span className="text-sm font-medium" style={{ color: '#92400e' }}>等待您释放资源</span>
        </div>
        <p className="text-xs mt-1" style={{ color: '#a16207' }}>
          以下宿主机上的应用需要腾挪，请在确认已释放资源后点击下方按钮
        </p>
      </div>

      {/* 释放清单 */}
      <div className="px-5 space-y-3">
        {releaseItems.length === 0 ? (
          <div className="text-center py-8 text-zinc-500 text-sm">暂无待释放资源</div>
        ) : (
          releaseItems.map((item, index) => (
            <div
              key={item.containerId || index}
              className="card p-4"
              style={{ background: '#fff', border: '1px solid #e4e4e7' }}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-lg flex items-center justify-center text-lg"
                    style={{ background: '#fef3c7' }}
                  >
                    🖥️
                  </div>
                  <div>
                    <div className="font-mono text-sm font-medium" style={{ color: '#18181b' }}>
                      {item.hostIp}
                    </div>
                    <div className="flex items-center gap-1 mt-0.5">
                      <span className="text-xs text-zinc-500">📦</span>
                      <span className="text-xs text-zinc-500">{item.appName}</span>
                    </div>
                  </div>
                </div>
                <span
                  className="text-xs px-2 py-1 rounded-full font-medium"
                  style={{ background: '#fef3c7', color: '#92400e' }}
                >
                  待腾挪
                </span>
              </div>
            </div>
          ))
        )}
      </div>

      {/* 巨大的绿色确认按钮 */}
      <div className="px-5 pb-5 pt-2">
        <button
          onClick={onConfirm}
          disabled={releaseItems.length === 0 || loading}
          className={`w-full py-4 rounded-xl font-semibold text-lg transition-all flex items-center justify-center gap-2 ${
            releaseItems.length === 0 || loading
              ? 'bg-zinc-200 text-zinc-400 cursor-not-allowed'
              : 'bg-green-600 hover:bg-green-500 text-white shadow-lg shadow-green-600/30'
          }`}
        >
          {loading ? (
            <>
              <span className="animate-spin">⟳</span>
              <span>处理中...</span>
            </>
          ) : (
            <>
              <span className="text-xl">✓</span>
              <span>确认我已释放资源</span>
            </>
          )}
        </button>
      </div>

      {/* 底部提示 */}
      <div className="text-center text-xs text-zinc-400 px-5 pb-5">
        确认后系统将自动完成调度流程
      </div>
    </div>
  );
}
