/**
 * 动态执行轨组件
 * 展示调度执行的 4 个步骤，带 Loading 动画和打勾动画
 */

import { useEffect, useState } from 'react';

interface LiveStep {
  id: string;
  text: string;
  status: 'pending' | 'running' | 'done' | 'error';
}

interface LiveTimelineProps {
  steps: LiveStep[];
  onStepChange?: (steps: LiveStep[]) => void;
}

const STEP_DELAYS = [1500, 1000, 2500, 1500];

export function LiveTimeline({ steps: initialSteps, onStepChange }: LiveTimelineProps) {
  const [steps, setSteps] = useState<LiveStep[]>(initialSteps);
  const [currentStep, setCurrentStep] = useState(0);

  useEffect(() => {
    setSteps(initialSteps);
    setCurrentStep(0);
  }, [initialSteps]);

  useEffect(() => {
    if (currentStep >= steps.length) {
      return;
    }

    const step = steps[currentStep];
    if (step.status === 'pending') {
      const updatedSteps = steps.map((s, i) =>
        i === currentStep ? { ...s, status: 'running' as const } : s
      );
      setSteps(updatedSteps);
      onStepChange?.(updatedSteps);

      const delay = STEP_DELAYS[currentStep] || 1500;
      const timer = setTimeout(() => {
        const nextUpdatedSteps = steps.map((s, i) =>
          i === currentStep ? { ...s, status: 'done' as const } : s
        );
        setSteps(nextUpdatedSteps);
        onStepChange?.(nextUpdatedSteps);
        setCurrentStep((prev) => prev + 1);
      }, delay);

      return () => clearTimeout(timer);
    }
  }, [currentStep, steps, onStepChange]);

  const getStepIcon = (step: LiveStep) => {
    switch (step.status) {
      case 'done':
        return <span className="text-green-500">✓</span>;
      case 'running':
        return <span className="text-blue-500 animate-spin">⟳</span>;
      case 'error':
        return <span className="text-red-500">✗</span>;
      default:
        return <span className="text-zinc-300">○</span>;
    }
  };

  const getStatusColor = (status: LiveStep['status']) => {
    switch (status) {
      case 'done':
        return 'bg-green-50 border-green-200 text-green-800';
      case 'running':
        return 'bg-blue-50 border-blue-200 text-blue-800';
      case 'error':
        return 'bg-red-50 border-red-200 text-red-800';
      default:
        return 'bg-zinc-50 border-zinc-200 text-zinc-500';
    }
  };

  return (
    <div className="flex flex-col gap-2 py-2">
      {steps.map((step, index) => (
        <div
          key={step.id}
          className={`flex items-center gap-3 px-4 py-3 rounded-xl border transition-all duration-300 ${getStatusColor(step.status)}`}
        >
          <div className="w-6 h-6 flex items-center justify-center text-sm font-medium">
            {getStepIcon(step)}
          </div>
          <span className="flex-1 text-sm">{step.text}</span>
          <span className="text-xs opacity-70">
            {step.status === 'done' && '已完成'}
            {step.status === 'running' && '执行中'}
            {step.status === 'pending' && '待执行'}
          </span>
        </div>
      ))}

      {steps.every((s) => s.status === 'done') && (
        <div className="mt-2 px-4 py-2 bg-green-50 rounded-xl text-center">
          <span className="text-sm text-green-600 font-medium">
            ✓ 所有步骤已完成，调度指令已下发
          </span>
        </div>
      )}
    </div>
  );
}
