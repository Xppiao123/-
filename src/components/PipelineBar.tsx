import React from 'react';
import { Play, Send } from 'lucide-react';
import { LIFECYCLE_STAGES, PRESET_PROMPTS } from '../sim/aiProfiles';
import type {
  KeystrokePhysics,
  LifecycleStage,
  SimulationState,
} from '../sim/types';

interface PipelineBarProps {
  simState: SimulationState;
  promptInput: string;
  onPromptInputChange: (val: string) => void;
  onKeystroke: (char: string) => void;
  onSelectStage: (stage: LifecycleStage) => void;
  onStartFullDemo: () => void;
  onInjectPrompt: (prompt: string) => void;
  isStreaming: boolean;
}

const STAGE_ORDER: LifecycleStage[] = [
  'coding',
  'installing',
  'loading',
  'forward',
  'backprop',
  'inference',
];

const KeystrokeOscilloscope: React.FC<{ data: KeystrokePhysics | null }> = ({
  data,
}) => {
  if (!data) {
    return (
      <div
        data-testid="keystroke-waveform"
        className="flex flex-wrap items-center justify-between gap-2 border border-[#222D3E] bg-[#0B0F16] px-3 py-2 text-xs text-[#7E92AB]"
      >
        <span>
          单键电子显微：在下方任意键入字符，实时观测触点闭合生成的 8-bit 电平波形与内存电容写入
        </span>
        <span className="font-mono-tech text-[11px] text-[#5D7089]">
          等待按键脉冲
        </span>
      </div>
    );
  }

  return (
    <div
      data-testid="keystroke-waveform"
      className="flex flex-wrap items-center justify-between gap-3 border border-amber-500/40 bg-[#141311] px-3 py-2 text-xs"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="font-pixel inline-flex items-center justify-center px-2 h-6 bg-amber-400 text-[#120D02] text-xs shrink-0">
          {data.char}
        </span>
        <div className="font-mono-tech text-[11px] text-amber-200 whitespace-nowrap shrink-0">
          {data.hex} · {data.transitions}次翻转 · {data.highBits}电容充能
        </div>
      </div>

      {/* Crisp 8-bit voltage square-wave pixel readout */}
      <div
        className="flex items-end gap-1 shrink-0"
        aria-label={`8位电平波形 ${data.bits.join('')}`}
      >
        {data.bits.map((bit, idx) => (
          <div key={idx} className="flex flex-col items-center gap-0.5">
            <div
              className={`w-3.5 transition-colors ${
                bit === 1
                  ? 'h-4 bg-amber-400 border-t-2 border-amber-100'
                  : 'h-1.5 bg-[#243041] mt-2.5'
              }`}
            />
            <span className="font-mono-tech text-[10px] text-[#9FB0C7]">
              {bit}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const PipelineBar: React.FC<PipelineBarProps> = ({
  simState,
  promptInput,
  onPromptInputChange,
  onKeystroke,
  onSelectStage,
  onStartFullDemo,
  onInjectPrompt,
  isStreaming,
}) => {
  const activeIdx = STAGE_ORDER.indexOf(simState.stage);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = promptInput.trim();
    if (!clean) return;

    // Route shell/training commands naturally to their physical stage, or run inference prompt
    if (clean.toLowerCase().includes('pip install') || clean.toLowerCase().includes('cuda')) {
      onSelectStage('installing');
    } else if (clean.toLowerCase().includes('backward') || clean.toLowerCase().includes('train.py')) {
      onSelectStage('forward');
    } else {
      onInjectPrompt(clean);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextVal = e.target.value;
    if (nextVal.length > promptInput.length) {
      const added = nextVal.slice(promptInput.length);
      const lastChar = Array.from(added)[added.length - 1];
      if (lastChar) {
        onKeystroke(lastChar);
      }
    }
    onPromptInputChange(nextVal);
  };

  return (
    <section aria-label="训练与推理全链路电子控制" className="mt-3 space-y-3">
      {/* 6-Stage Full Lifecycle Selector (Coding -> Install -> Load -> Forward -> Backprop -> Inference) */}
      <div className="border border-[#263244] bg-[#131922] px-3.5 py-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-medium text-[#CBD5E1]">
            模型从零到训练推理 · 全过程电子演变（点击任意阶段切换）
          </div>
          <button
            type="button"
            onClick={onStartFullDemo}
            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold bg-[#1E2B3D] border border-amber-400/70 text-amber-200 hover:bg-amber-400 hover:text-[#120D02] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3 h-3" aria-hidden="true" />
            <span>{simState.autoDemo ? '全流程演示中' : '一键演示全流程'}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5">
          {LIFECYCLE_STAGES.map((item, idx) => {
            const isCurrent = simState.stage === item.id;
            const isDone = idx < activeIdx;
            const isBackpropActive = isCurrent && item.id === 'backprop';
            const isInstallActive = isCurrent && item.id === 'installing';
            const isInferenceActive = isCurrent && item.id === 'inference';

            const activeClasses = isBackpropActive
              ? 'border-rose-400 bg-rose-950/45 text-rose-100'
              : isInstallActive
                ? 'border-sky-400 bg-sky-950/45 text-sky-100'
                : isInferenceActive
                  ? 'border-emerald-400 bg-emerald-950/40 text-emerald-100'
                  : 'border-amber-400 bg-amber-950/35 text-amber-100';

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectStage(item.id)}
                aria-pressed={isCurrent}
                className={`text-left px-2.5 py-2 border transition-colors cursor-pointer ${
                  isCurrent
                    ? activeClasses
                    : isDone
                      ? 'border-[#2D4540] bg-[#101A1A] text-[#9BC9B9] hover:border-[#3D635B]'
                      : 'border-[#222D3E] bg-[#0D121A] text-[#8498B2] hover:border-[#384A63] hover:text-[#D1DCE8]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono-tech text-[10px] opacity-75">
                    {item.step}
                  </span>
                  <span className="text-[10px] opacity-80 whitespace-nowrap">
                    {isCurrent ? '运行中' : isDone ? '已历经' : '切换'}
                  </span>
                </div>
                <div className="mt-0.5 text-xs font-semibold truncate">
                  {item.title}
                </div>
              </button>
            );
          })}
        </div>

        <p
          data-testid="phase-message"
          className="text-xs text-[#A5B6CC] leading-relaxed"
        >
          {simState.lastEventMessage}
        </p>
      </div>

      {/* Live Keystroke Electron Microscope + Terminal / Prompt Injector */}
      <form
        onSubmit={handleSubmit}
        className="border border-[#263244] bg-[#131922] p-3.5 space-y-2.5"
      >
        <KeystrokeOscilloscope data={simState.lastKeystroke} />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="signal-prompt-input"
            className="text-xs font-medium text-[#CBD5E1]"
          >
            实时键盘输入（每敲一个字立即发射物理电子脉冲）
          </label>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            {PRESET_PROMPTS.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  onPromptInputChange(item.prompt);
                  const lastCh = Array.from(item.prompt)[item.prompt.length - 1];
                  if (lastCh) onKeystroke(lastCh);
                  if (item.stage === 'installing') {
                    onSelectStage('installing');
                  } else if (item.stage === 'coding') {
                    onSelectStage('coding');
                  } else {
                    onInjectPrompt(item.prompt);
                  }
                }}
                className="text-[#8DA2BD] hover:text-amber-300 underline underline-offset-4 decoration-[#33445C] hover:decoration-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            id="signal-prompt-input"
            type="text"
            value={promptInput}
            onChange={handleInputChange}
            placeholder="敲击任意代码、pip install torch 或向训练好的 AI 提问..."
            className="flex-1 min-w-0 bg-[#0B0F16] border border-[#2D3B50] px-3 py-2 text-sm text-[#EEF3F8] placeholder:text-[#5B6D85] focus:outline-none focus:border-amber-400 transition-colors"
          />
          <button
            type="submit"
            disabled={!promptInput.trim() || isStreaming}
            className="inline-flex items-center justify-center gap-2 px-5 py-2 text-sm font-semibold bg-amber-400 text-[#120D02] hover:bg-amber-300 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            <span>{isStreaming ? '流式计算中' : '发射电信号'}</span>
          </button>
        </div>
      </form>
    </section>
  );
};
