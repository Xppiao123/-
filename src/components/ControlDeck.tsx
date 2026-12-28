import React from 'react';
import { Lock, RotateCcw, StepForward, Unlock } from 'lucide-react';
import { AI_PROFILES } from '../sim/aiProfiles';
import { getZoneAt } from '../sim/orcaGpuEngine';
import type {
  AiProfileId,
  InferenceSource,
  SimulationState,
} from '../sim/types';

interface ControlDeckProps {
  simState: SimulationState;
  clockHz: number;
  inferenceSource: InferenceSource;
  streamError: string | null;
  selectedCell: { x: number; y: number };
  onSelectProfile: (id: AiProfileId) => void;
  onClockHzChange: (hz: number) => void;
  onLayersChange: (layers: number) => void;
  onStepOnce: () => void;
  onToggleStall: () => void;
  onReset: () => void;
  onInferenceSourceChange: (src: InferenceSource) => void;
}

const PROFILE_ORDER: AiProfileId[] = ['dense', 'reasoner', 'moe'];

export const ControlDeck: React.FC<ControlDeckProps> = ({
  simState,
  clockHz,
  inferenceSource,
  streamError,
  selectedCell,
  onSelectProfile,
  onClockHzChange,
  onLayersChange,
  onStepOnce,
  onToggleStall,
  onReset,
  onInferenceSourceChange,
}) => {
  const activeProfile = AI_PROFILES[simState.profileId];
  const inspectedCell =
    simState.cells[selectedCell.y]?.[selectedCell.x] ?? simState.cells[8][28];
  const inspectedZone = getZoneAt(inspectedCell.x, inspectedCell.y);

  const avgSmLoad = Math.round(
    simState.stats.smLoads.reduce((a, b) => a + b, 0) / 4
  );

  return (
    <aside
      aria-label="AI 实体与电子控制台"
      className="border border-[#263244] bg-[#131922] divide-y divide-[#222D3E] flex flex-col"
    >
      {/* 1. AI Entity Selector & Physical Training Telemetry */}
      <div className="p-4 space-y-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#E8EEF5]">
            AI 实体电信号团
          </h2>
          <span className="text-xs text-[#7E92AB]">切换显卡拓扑</span>
        </div>

        <div className="space-y-1.5" role="radiogroup" aria-label="选择 AI 实体架构">
          {PROFILE_ORDER.map((id) => {
            const p = AI_PROFILES[id];
            const selected = simState.profileId === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onSelectProfile(id)}
                className={`w-full text-left px-3 py-2 border transition-colors cursor-pointer ${
                  selected
                    ? 'border-[#4B6384] bg-[#1A2433] text-[#F1F5F9]'
                    : 'border-[#202A3A] bg-[#0F141D] text-[#94A3B8] hover:border-[#344660] hover:text-[#CBD5E1]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-xs font-semibold whitespace-nowrap truncate">
                    <span
                      className="inline-block w-2.5 h-2.5 shrink-0"
                      style={{ backgroundColor: p.aiColor }}
                      aria-hidden="true"
                    />
                    <span>{p.name}</span>
                  </span>
                  <span className="font-mono-tech text-[11px] text-[#8DA2BD] shrink-0">
                    {p.defaultLayers} 层
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[#8295AE] leading-snug">
                  {p.subtitle}
                </p>
              </button>
            );
          })}
        </div>

        {/* Clean unboxed physical memory & training state metrics */}
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-1 text-xs font-mono-tech text-[#9FB0C7]">
          <span>SSD 浮栅 {simState.stats.ssdFillPct}%</span>
          <span aria-hidden="true">·</span>
          <span>RAM 电容 {simState.stats.ramFillPct}%</span>
          <span aria-hidden="true">·</span>
          <span>Loss {simState.stats.trainingLoss.toFixed(2)}</span>
          <span aria-hidden="true">·</span>
          <span>权重有序 {simState.stats.weightOrderPct}%</span>
        </div>
      </div>

      {/* 2. Live Electron Execution Log & Inference Output Stream */}
      <div className="p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#E8EEF5]">
            电子轨迹与解码输出
          </h2>
          <div
            className="inline-flex border border-[#2A3648] bg-[#0C1017] p-0.5 text-[11px]"
            role="group"
            aria-label="推理数据源"
          >
            <button
              type="button"
              onClick={() => onInferenceSourceChange('local')}
              className={`px-2 py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                inferenceSource === 'local'
                  ? 'bg-[#223044] text-[#F1F5F9] font-medium'
                  : 'text-[#7F93AC] hover:text-[#CBD5E1]'
              }`}
            >
              本地模拟
            </button>
            <button
              type="button"
              onClick={() => onInferenceSourceChange('gemini')}
              className={`px-2 py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                inferenceSource === 'gemini'
                  ? 'bg-[#223044] text-[#F1F5F9] font-medium'
                  : 'text-[#7F93AC] hover:text-[#CBD5E1]'
              }`}
            >
              实时 Gemini
            </button>
          </div>
        </div>

        {streamError && (
          <div
            role="alert"
            className="border border-rose-500/60 bg-rose-950/40 px-2.5 py-2 text-xs text-rose-200 leading-relaxed"
          >
            {streamError}
          </div>
        )}

        <div
          data-testid="decoded-output"
          className="min-h-[124px] max-h-[176px] overflow-y-auto border border-[#243041] bg-[#0B0F16] p-3 text-xs leading-relaxed space-y-2"
        >
          {simState.stage === 'inference' && simState.promptText ? (
            <>
              <div className="text-[11px] text-amber-300/90 border-b border-[#1E2837] pb-1.5">
                输入提问：{simState.promptText}
              </div>
              {simState.emittedText ? (
                <p className="text-emerald-200 whitespace-pre-wrap">
                  {simState.emittedText}
                  {simState.inferencePhase === 'emitting' && (
                    <span className="inline-block w-1.5 h-3.5 bg-emerald-400 ml-0.5 align-middle" />
                  )}
                </p>
              ) : (
                <p className="text-[#889BB3]">
                  {simState.stalled
                    ? '电信号正锁定在 GPU SM 张量核心与 L2 环路内高频振荡，等待解除阻塞后收敛输出...'
                    : `电信号正在第 ${Math.max(1, simState.currentLayer)}/${simState.totalLayers} 层张量矩阵中穿梭计算，尚未到达采样门...`}
                </p>
              )}
            </>
          ) : (
            <div className="space-y-1.5">
              {simState.logs.map((entry) => {
                const colorClass =
                  entry.tone === 'amber'
                    ? 'text-amber-300'
                    : entry.tone === 'cyan'
                      ? 'text-sky-300'
                      : entry.tone === 'orange'
                        ? 'text-orange-300'
                        : entry.tone === 'rose'
                          ? 'text-rose-300'
                          : entry.tone === 'emerald'
                            ? 'text-emerald-300'
                            : 'text-[#8498B2]';
                return (
                  <p key={entry.id} className={`${colorClass} leading-snug`}>
                    {entry.text}
                  </p>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 3. Clock, Stall & Layer Controls */}
      <div className="p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onStepOnce}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#2E3C52] bg-[#0F151F] text-[#DCE6F2] hover:border-[#4A6182] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <StepForward className="w-3.5 h-3.5" aria-hidden="true" />
            <span>单步推进</span>
          </button>

          <button
            type="button"
            onClick={onToggleStall}
            aria-pressed={simState.stalled}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              simState.stalled
                ? 'border-rose-400 bg-rose-950/50 text-rose-100 hover:bg-rose-900/60'
                : 'border-[#2E3C52] bg-[#0F151F] text-[#DCE6F2] hover:border-amber-400/70'
            }`}
          >
            {simState.stalled ? (
              <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{simState.stalled ? '解除运算阻塞' : '模拟运算阻塞'}</span>
          </button>

          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-[#2E3C52] bg-[#0F151F] text-[#9FB0C7] hover:text-[#EEF3F8] hover:border-[#4A6182] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>重置</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="clock-hz-slider" className="text-[#9FB0C7]">
                时钟频率
              </label>
              <span className="font-mono-tech text-[#E6EDF5]">{clockHz} Hz</span>
            </div>
            <input
              id="clock-hz-slider"
              type="range"
              min={4}
              max={24}
              step={1}
              value={clockHz}
              onChange={(e) => onClockHzChange(Number(e.target.value))}
              className="pixel-slider w-full"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="layer-depth-slider" className="text-[#9FB0C7]">
                网络层数
              </label>
              <span className="font-mono-tech text-[#E6EDF5]">
                {simState.totalLayers} 层
              </span>
            </div>
            <input
              id="layer-depth-slider"
              type="range"
              min={2}
              max={12}
              step={1}
              value={simState.totalLayers}
              onChange={(e) => onLayersChange(Number(e.target.value))}
              className="pixel-slider w-full"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-1 text-xs text-[#8DA2BD] font-mono-tech">
          <span>
            层 {simState.currentLayer}/{simState.totalLayers}
          </span>
          <span aria-hidden="true">·</span>
          <span>电子团 {simState.stats.activeSignals}</span>
          <span aria-hidden="true">·</span>
          <span>SM 均值 {avgSmLoad}%</span>
          <span aria-hidden="true">·</span>
          <span>Tick {simState.stats.tick}</span>
        </div>
      </div>

      {/* 4. Electron Legend & Selected Hardware Component Inspector */}
      <div className="p-4 space-y-2.5">
        <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
          <div className="flex items-center gap-2 text-[#CBD5E1]">
            <span
              className="inline-block w-2.5 h-2.5 shrink-0 bg-amber-400"
              aria-hidden="true"
            />
            <span>键盘 / 输入脉冲</span>
          </div>
          <div className="flex items-center gap-2 text-[#CBD5E1]">
            <span
              className="inline-block w-2.5 h-2.5 shrink-0 bg-sky-400"
              aria-hidden="true"
            />
            <span>网卡安装包电子</span>
          </div>
          <div className="flex items-center gap-2 text-[#CBD5E1]">
            <span
              className="inline-block w-2.5 h-2.5 shrink-0"
              style={{ backgroundColor: activeProfile.aiColor }}
              aria-hidden="true"
            />
            <span>显存 / 权重电荷</span>
          </div>
          <div className="flex items-center gap-2 text-[#CBD5E1]">
            <span
              className="inline-block w-2.5 h-2.5 shrink-0 bg-orange-400"
              aria-hidden="true"
            />
            <span>GPU 前向运算</span>
          </div>
          <div className="flex items-center gap-2 text-[#CBD5E1]">
            <span
              className="inline-block w-2.5 h-2.5 shrink-0 bg-rose-500"
              aria-hidden="true"
            />
            <span>反向梯度逆流</span>
          </div>
          <div className="flex items-center gap-2 text-[#CBD5E1]">
            <span
              className="inline-block w-2.5 h-2.5 shrink-0 bg-emerald-400"
              aria-hidden="true"
            />
            <span>推理输出解码</span>
          </div>
        </div>

        <div className="pt-2 border-t border-[#1F2A3A] text-xs space-y-1">
          <div className="flex items-center justify-between gap-2 text-[#E2E8F0]">
            <span className="font-medium truncate">
              {inspectedZone ? inspectedZone.label : '主板 / 硅片基板'}
            </span>
            <span className="font-mono-tech text-[11px] text-amber-300 shrink-0">
              {inspectedZone ? inspectedZone.shortLabel : 'PCB'} · [
              {inspectedCell.x},{inspectedCell.y}]
            </span>
          </div>
          <p className="text-[11px] text-[#8498B2] leading-relaxed">
            {inspectedZone
              ? `${inspectedZone.electronRole}：${inspectedZone.description}`
              : '承载芯片供电与高速铜线差分传输路径。'}
          </p>
        </div>
      </div>
    </aside>
  );
};
