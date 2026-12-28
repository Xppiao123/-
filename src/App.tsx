import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { ControlDeck } from './components/ControlDeck';
import { GpuOrcaCanvas } from './components/GpuOrcaCanvas';
import { OperatorGuideModal } from './components/OperatorGuideModal';
import { PipelineBar } from './components/PipelineBar';
import {
  completeExternalStream,
  createInitialState,
  injectManualBang,
  injectUserPrompt,
  pushExternalToken,
  selectLifecycleStage,
  setTotalLayers,
  startFullLifecycleDemo,
  stepSimulation,
  switchAiProfile,
  toggleComputeStall,
  triggerKeystroke,
} from './sim/orcaGpuEngine';
import type {
  AiProfileId,
  InferenceSource,
  LifecycleStage,
  SimulationState,
  ViewMode,
} from './sim/types';

export default function App() {
  const [simState, setSimState] = useState<SimulationState>(() =>
    createInitialState('dense')
  );
  const [viewMode, setViewMode] = useState<ViewMode>('hardware');
  const [isRunning, setIsRunning] = useState(true);
  const [clockHz, setClockHz] = useState(11);
  const [promptInput, setPromptInput] = useState('');
  const [selectedCell, setSelectedCell] = useState<{ x: number; y: number }>({
    x: 28,
    y: 8,
  });
  const [inferenceSource, setInferenceSource] =
    useState<InferenceSource>('local');
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!isRunning) return;
    const intervalMs = Math.max(40, Math.round(1000 / clockHz));
    const timer = window.setInterval(() => {
      setSimState((prev) => stepSimulation(prev));
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isRunning, clockHz]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleKeystroke = useCallback((char: string) => {
    setSimState((prev) => triggerKeystroke(prev, char));
  }, []);

  const handleSelectStage = useCallback((stage: LifecycleStage) => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setStreamError(null);
    setIsRunning(true);
    setSimState((prev) => selectLifecycleStage(prev, stage, { autoDemo: false }));
  }, []);

  const handleStartFullDemo = useCallback(() => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setStreamError(null);
    setIsRunning(true);
    setSimState((prev) => startFullLifecycleDemo(prev));
  }, []);

  const handleInjectPrompt = useCallback(
    async (rawPrompt: string) => {
      const prompt = rawPrompt.trim();
      if (!prompt) return;

      abortRef.current?.abort();
      setStreamError(null);
      setIsRunning(true);

      if (inferenceSource === 'local') {
        setSimState((prev) =>
          injectUserPrompt(prev, prompt, { externalStream: false })
        );
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;
      setIsStreaming(true);

      const profileId = simState.profileId;
      setSimState((prev) =>
        injectUserPrompt(prev, prompt, { externalStream: true })
      );

      try {
        const res = await fetch('/api/pulse/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt, profileId }),
          signal: controller.signal,
        });

        if (!res.ok) {
          let message = `实时推理接口错误 (${res.status})`;
          try {
            const errJson = (await res.json()) as { error?: string };
            if (errJson.error) message = errJson.error;
          } catch {
            // Keep HTTP status message
          }
          setStreamError(message);
          setSimState((prev) => completeExternalStream(prev));
          return;
        }

        if (!res.body) {
          setStreamError('响应流不可用，请重试或切回本地模拟模式。');
          setSimState((prev) => completeExternalStream(prev));
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const chunks = buffer.split('\n\n');
          buffer = chunks.pop() ?? '';

          for (const chunk of chunks) {
            const line = chunk
              .split('\n')
              .find((l) => l.startsWith('data: '));
            if (!line) continue;
            const payload = JSON.parse(line.slice(6)) as {
              type: 'delta' | 'done' | 'error';
              text?: string;
              message?: string;
            };
            if (payload.type === 'delta' && payload.text) {
              setSimState((prev) => pushExternalToken(prev, payload.text!));
            } else if (payload.type === 'error') {
              setStreamError(payload.message ?? '流式推理中断');
            }
          }
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setStreamError(
            err instanceof Error
              ? err.message
              : '网络请求失败，可切回本地模拟模式体验。'
          );
        }
      } finally {
        setIsStreaming(false);
        setSimState((prev) => completeExternalStream(prev));
      }
    },
    [inferenceSource, simState.profileId]
  );

  const handleSelectProfile = useCallback((id: AiProfileId) => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setStreamError(null);
    setSimState((prev) => switchAiProfile(prev, id));
  }, []);

  const handleReset = useCallback(() => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setStreamError(null);
    setSimState((prev) => createInitialState(prev.profileId, prev.totalLayers));
  }, []);

  const handleStepOnce = useCallback(() => {
    setIsRunning(false);
    setSimState((prev) => stepSimulation(prev));
  }, []);

  const handleToggleStall = useCallback(() => {
    setSimState((prev) => toggleComputeStall(prev));
  }, []);

  const handleLayersChange = useCallback((layers: number) => {
    setSimState((prev) => setTotalLayers(prev, layers));
  }, []);

  const handleCellClick = useCallback((x: number, y: number) => {
    setSimState((prev) => injectManualBang(prev, x, y));
  }, []);

  return (
    <div className="min-h-screen bg-[#0C1017] text-[#E6EDF5] flex flex-col">
      {/* Strict 3-Zone Top Bar */}
      <header className="border-b border-[#222D3E] bg-[#0F141D]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-pixel text-base sm:text-lg tracking-wide text-[#F1F5F9] whitespace-nowrap shrink-0"
          >
            脉冲硅片
          </a>

          <nav
            aria-label="视图模式切换"
            className="hidden md:flex items-center gap-6 text-sm"
          >
            {(
              [
                { id: 'hardware', label: '全机硬件实体' },
                { id: 'signal', label: '纯电子流视图' },
              ] as Array<{ id: ViewMode; label: string }>
            ).map((item) => {
              const active = viewMode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setViewMode(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-amber-400 text-[#F8FAFC] font-medium'
                      : 'border-transparent text-[#8B9EB7] hover:text-[#E2E8F0]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="py-1 border-b-2 border-transparent text-[#8B9EB7] hover:text-[#E2E8F0] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              物理链路说明
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setIsRunning((r) => !r)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold border border-[#33445C] bg-[#182230] text-[#F1F5F9] hover:border-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isRunning ? (
                <>
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>暂停时钟</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>继续时钟</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Two-Zone Interactive Sandbox */}
      <main
        id="top"
        className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-4"
      >
        {/* Mobile View Switcher */}
        <nav
          aria-label="移动端视图切换"
          className="md:hidden grid grid-cols-3 gap-1.5 mb-3"
        >
          {(
            [
              { id: 'hardware', label: '全机硬件实体' },
              { id: 'signal', label: '纯电子流视图' },
            ] as Array<{ id: ViewMode; label: string }>
          ).map((item) => {
            const active = viewMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setViewMode(item.id)}
                className={`py-2 px-1 text-xs text-center border transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'border-amber-400 bg-[#1B2534] text-[#F8FAFC] font-medium'
                    : 'border-[#243041] bg-[#111722] text-[#8B9EB7]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            className="py-2 px-1 text-xs text-center border border-[#243041] bg-[#111722] text-[#8B9EB7] whitespace-nowrap cursor-pointer"
          >
            物理链路说明
          </button>
        </nav>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Dominant Full-System Pixel Hardware Canvas + 6-Stage Lifecycle + Keystroke Microscope */}
          <div className="lg:col-span-8 min-w-0">
            <GpuOrcaCanvas
              simState={simState}
              viewMode={viewMode}
              selectedCell={selectedCell}
              onSelectCell={(pos) => {
                if (pos) setSelectedCell(pos);
              }}
              onCellClick={handleCellClick}
            />

            <PipelineBar
              simState={simState}
              promptInput={promptInput}
              onPromptInputChange={setPromptInput}
              onKeystroke={handleKeystroke}
              onSelectStage={handleSelectStage}
              onStartFullDemo={handleStartFullDemo}
              onInjectPrompt={handleInjectPrompt}
              isStreaming={isStreaming}
            />
          </div>

          {/* Right AI Entity & Physical Electron Telemetry Deck */}
          <div className="lg:col-span-4 min-w-0">
            <ControlDeck
              simState={simState}
              clockHz={clockHz}
              inferenceSource={inferenceSource}
              streamError={streamError}
              selectedCell={selectedCell}
              onSelectProfile={handleSelectProfile}
              onClockHzChange={setClockHz}
              onLayersChange={handleLayersChange}
              onStepOnce={handleStepOnce}
              onToggleStall={handleToggleStall}
              onReset={handleReset}
              onInferenceSourceChange={(src) => {
                setStreamError(null);
                setInferenceSource(src);
              }}
            />
          </div>
        </div>
      </main>

      <OperatorGuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
      />
    </div>
  );
}
