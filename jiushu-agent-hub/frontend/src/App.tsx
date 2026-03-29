import { useState } from 'react';
import { Shield, UserRound } from 'lucide-react';
import { RequesterChatPortal } from '@/pages/RequesterChatPortal';
import { AdminChatConsole } from '@/pages/AdminChatConsole';
import { readLocalJson, writeLocalJson } from '@/lib/storage';

type Role = 'requester' | 'admin';
const LS_ROLE_KEY = 'jiushu-agent-hub.role.v1';

function RoleShell() {
  const [role, setRole] = useState<Role>(() => {
    const parsed = readLocalJson<Role>(LS_ROLE_KEY);
    return parsed === 'requester' || parsed === 'admin' ? parsed : 'requester';
  });

  const select = (next: Role) => {
    setRole(next);
    writeLocalJson(LS_ROLE_KEY, next);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[hsl(var(--background))] text-[hsl(var(--foreground))]">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-[hsl(var(--border))] bg-white px-4 shadow-sm">
        <div className="flex min-w-0 items-center gap-6">
          <span className="truncate text-sm font-semibold text-gray-900">九数算法中台</span>
          <button
            type="button"
            className="hidden shrink-0 rounded border border-gray-200 bg-white px-3 py-1 text-xs text-gray-600 shadow-sm hover:bg-gray-50 sm:inline-flex"
          >
            请选择工作空间 ▾
          </button>
        </div>
        <div className="flex shrink-0 items-center gap-3 text-xs text-gray-500">
          <span>中文</span>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-56 shrink-0 flex-col border-r border-[hsl(var(--border))] bg-white shadow-sm">
          <div className="border-b border-[hsl(var(--border))] px-3 py-2.5">
            <p className="text-[10px] font-medium uppercase tracking-wide text-gray-400">导航</p>
          </div>
          <nav className="flex flex-col gap-0.5 p-2">
            <button
              type="button"
              onClick={() => select('requester')}
              className={`flex items-center gap-2 rounded-md px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                role === 'requester'
                  ? 'bg-[hsl(var(--primary))] text-white shadow-sm'
                  : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              <UserRound className="h-4 w-4 shrink-0 opacity-90" />
              智能助理
            </button>
            <button
              type="button"
              onClick={() => select('admin')}
              className={`flex items-center gap-2 rounded-md px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                role === 'admin'
                  ? 'bg-[hsl(var(--primary))] text-white shadow-sm'
                  : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              <Shield className="h-4 w-4 shrink-0 opacity-90" />
              调度指挥中心
            </button>
          </nav>
        </aside>

        <main className="min-h-0 min-w-0 flex-1 overflow-auto p-4">
          {role === 'admin' ? <AdminChatConsole /> : <RequesterChatPortal />}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return <RoleShell />;
}
