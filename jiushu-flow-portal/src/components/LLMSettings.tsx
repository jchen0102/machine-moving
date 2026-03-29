/**
 * LLM 设置面板
 */

import { useState, useEffect } from 'react';
import { llmService, isLLMConfigured } from '../services/llmService';

interface LLMSettingsProps {
  onConfigured?: () => void;
}

export function LLMSettings({ onConfigured }: LLMSettingsProps) {
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('gpt-4o-mini');
  const [saved, setSaved] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  useEffect(() => {
    // 从 localStorage 加载配置
    const savedConfig = localStorage.getItem('llm_config');
    if (savedConfig) {
      try {
        const config = JSON.parse(savedConfig);
        setBaseUrl(config.baseUrl || '');
        setApiKey(config.apiKey || '');
        setModel(config.model || 'gpt-4o-mini');
      } catch {
        // 忽略
      }
    }
  }, []);

  const handleSave = () => {
    llmService.configure({
      baseUrl: baseUrl.trim(),
      apiKey: apiKey.trim(),
      model,
    });

    localStorage.setItem('llm_config', JSON.stringify({
      baseUrl: baseUrl.trim(),
      apiKey: apiKey.trim(),
      model,
    }));

    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
    onConfigured?.();
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);

    try {
      llmService.configure({
        baseUrl: baseUrl.trim(),
        apiKey: apiKey.trim(),
        model,
      });

      // 简单测试：发送一个 ping 消息
      const response = await fetch(`${baseUrl.trim()}/models`, {
        headers: {
          ...(apiKey && { Authorization: `Bearer ${apiKey}` }),
        },
      });

      if (response.ok) {
        setTestResult('✅ 连接成功');
      } else {
        setTestResult(`❌ 连接失败: ${response.status}`);
      }
    } catch (err) {
      setTestResult(`❌ 连接失败: ${err}`);
    } finally {
      setTesting(false);
    }
  };

  const isConfigured = isLLMConfigured();

  return (
    <div className="w-full max-w-md mx-auto p-6 bg-zinc-900/80 backdrop-blur-md rounded-2xl ring-1 ring-zinc-700">
      <div className="flex items-center gap-3 mb-6">
        <span className="text-2xl">⚙️</span>
        <div>
          <h3 className="text-white font-medium">LLM API 配置</h3>
          <p className="text-zinc-500 text-xs">
            {isConfigured ? '已配置' : '配置大模型 API'}
          </p>
        </div>
        {isConfigured && (
          <span className="ml-auto text-green-500 text-sm">✓</span>
        )}
      </div>

      <div className="space-y-4">
        <div>
          <label className="block text-zinc-400 text-xs mb-1.5">API 地址</label>
          <input
            type="text"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="https://api.openai.com/v1"
            className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2
                       text-sm text-white placeholder-zinc-500
                       focus:outline-none focus:ring-2 focus:ring-zinc-600"
          />
        </div>

        <div>
          <label className="block text-zinc-400 text-xs mb-1.5">API Key</label>
          <input
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="sk-..."
            className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2
                       text-sm text-white placeholder-zinc-500
                       focus:outline-none focus:ring-2 focus:ring-zinc-600"
          />
        </div>

        <div>
          <label className="block text-zinc-400 text-xs mb-1.5">模型</label>
          <select
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2
                       text-sm text-white
                       focus:outline-none focus:ring-2 focus:ring-zinc-600"
          >
            <option value="gpt-4o">GPT-4o</option>
            <option value="gpt-4o-mini">GPT-4o Mini</option>
            <option value="gpt-4-turbo">GPT-4 Turbo</option>
            <option value="claude-3-5-sonnet">Claude 3.5 Sonnet</option>
            <option value="claude-3-haiku">Claude 3 Haiku</option>
          </select>
        </div>
      </div>

      <div className="flex gap-3 mt-6">
        <button
          onClick={handleTest}
          disabled={!baseUrl || testing}
          className="flex-1 py-2 bg-zinc-700 hover:bg-zinc-600 disabled:opacity-50
                     text-zinc-300 text-sm rounded-lg transition-colors"
        >
          {testing ? '测试中...' : '测试连接'}
        </button>
        <button
          onClick={handleSave}
          disabled={!baseUrl}
          className="flex-1 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50
                     text-white text-sm font-medium rounded-lg transition-colors"
        >
          {saved ? '已保存 ✓' : '保存配置'}
        </button>
      </div>

      {testResult && (
        <div className="mt-4 p-3 bg-zinc-800/50 rounded-lg">
          <p className="text-sm text-zinc-300">{testResult}</p>
        </div>
      )}
    </div>
  );
}
