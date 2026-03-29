/**
 * 思考链指示器组件
 * 逐步展开显示 AI 思考过程
 */

import { useEffect, useState } from 'react';

interface ThinkingIndicatorProps {
  thoughts: string[];
  isThinking?: boolean;
}

export function ThinkingIndicator({ thoughts, isThinking }: ThinkingIndicatorProps) {
  const [visibleThoughts, setVisibleThoughts] = useState<string[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);

  useEffect(() => {
    if (thoughts.length === 0) return;

    if (currentIndex < thoughts.length) {
      const timer = setTimeout(() => {
        setVisibleThoughts((prev) => [...prev, thoughts[currentIndex]]);
        setCurrentIndex((prev) => prev + 1);
      }, 800);

      return () => clearTimeout(timer);
    }
  }, [thoughts, currentIndex]);

  useEffect(() => {
    if (thoughts.length > 0) {
      setVisibleThoughts([]);
      setCurrentIndex(0);
    }
  }, [thoughts]);

  if (thoughts.length === 0 && !isThinking) {
    return null;
  }

  return (
    <div className="space-y-3">
      {/* 思考过程标题 */}
      <div className="flex items-center gap-2 text-sm">
        <span className={`text-lg ${isThinking || currentIndex < thoughts.length ? 'animate-pulse' : ''}`}>
          💭
        </span>
        <span className="font-medium" style={{ color: '#6366f1' }}>
          {isThinking || currentIndex < thoughts.length ? '思考中...' : '思考完成'}
        </span>
      </div>

      {/* 思考链 */}
      {visibleThoughts.length > 0 && (
        <div
          className="rounded-xl p-4 space-y-2"
          style={{ background: '#f8fafc', border: '1px solid #e2e8f0' }}
        >
          {visibleThoughts.map((thought, index) => (
            <div
              key={index}
              className="flex gap-3 animate-fade-in"
            >
              <span
                className="flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-xs font-medium"
                style={{ background: '#6366f1', color: '#ffffff' }}
              >
                {index + 1}
              </span>
              <span className="text-sm text-zinc-700 leading-relaxed">
                {thought}
              </span>
            </div>
          ))}

          {/* 正在输入的省略号 */}
          {(isThinking || currentIndex < thoughts.length) && (
            <div className="flex gap-3 opacity-60">
              <span className="flex-shrink-0 w-6 h-6" />
              <span className="text-sm text-zinc-400">
                {'.'.repeat(Math.min(currentIndex + 1, 3))}
              </span>
            </div>
          )}
        </div>
      )}

      {/* 加载动画（当没有思考内容时） */}
      {thoughts.length === 0 && isThinking && (
        <div
          className="rounded-xl p-4"
          style={{ background: '#f8fafc', border: '1px solid #e2e8f0' }}
        >
          <div className="flex items-center gap-2">
            <div className="flex gap-1">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="w-2 h-2 rounded-full animate-bounce"
                  style={{
                    background: '#6366f1',
                    animationDelay: `${i * 150}ms`,
                  }}
                />
              ))}
            </div>
            <span className="text-sm text-zinc-500">AI 正在思考...</span>
          </div>
        </div>
      )}
    </div>
  );
}
