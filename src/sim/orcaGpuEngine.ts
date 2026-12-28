import {
  AI_PROFILES,
  GRID_HEIGHT,
  GRID_WIDTH,
  HARDWARE_ZONES,
  buildLocalSimulationResponse,
} from './aiProfiles';
import type {
  AiProfileId,
  Direction,
  ElectronPacket,
  HardwareCell,
  HardwareZoneKind,
  HardwareZoneRect,
  KeystrokePhysics,
  LifecycleStage,
  SignalKind,
  SimulationState,
  TerminalLogEntry,
} from './types';

export function getZoneAt(x: number, y: number): HardwareZoneRect | null {
  for (const zone of HARDWARE_ZONES) {
    if (
      x >= zone.x &&
      x < zone.x + zone.w &&
      y >= zone.y &&
      y < zone.y + zone.h
    ) {
      return zone;
    }
  }
  return null;
}

export function getZoneKindAt(x: number, y: number): HardwareZoneKind {
  return getZoneAt(x, y)?.id ?? 'pcb';
}

/**
 * Translates any single keyboard character into its real physical electrical representation:
 * UTF-8 bytes -> 8-bit binary high/low voltage sequence -> voltage transitions & DRAM capacitor writes.
 */
export function encodeKeystrokeElectron(char: string): KeystrokePhysics {
  const safeChar = Array.from(char)[0] ?? ' ';
  const encoder = new TextEncoder();
  const bytes = encoder.encode(safeChar);
  const firstByte = bytes[0] ?? 0x20;
  const bits: number[] = [];
  for (let i = 7; i >= 0; i--) {
    bits.push((firstByte >> i) & 1);
  }
  let highBits = 0;
  let transitions = 0;
  for (let i = 0; i < bits.length; i++) {
    if (bits[i] === 1) highBits++;
    if (i > 0 && bits[i] !== bits[i - 1]) transitions++;
  }

  const hexBytes = Array.from(bytes)
    .map((b) => `0x${b.toString(16).toUpperCase().padStart(2, '0')}`)
    .join(' ');
  const displayChar = safeChar === ' ' ? 'Space' : safeChar;

  return {
    char: displayChar,
    codePoint: safeChar.codePointAt(0) ?? 32,
    hex: hexBytes,
    bits,
    byteCount: bytes.length,
    highBits,
    transitions,
    summary: `按键 '${displayChar}' → 触点闭合产生 ${bytes.length * 8}-bit 电压序列（首字节 ${bits.join('')}，${transitions} 次电平翻转）→ USB 差分线触发 CPU IRQ 中断 → 写入 DDR 内存 ${highBits} 颗高电位电容。`,
  };
}

function buildCells(): HardwareCell[][] {
  return Array.from({ length: GRID_HEIGHT }, (_, y) =>
    Array.from({ length: GRID_WIDTH }, (_, x) => {
      const zone = getZoneKindAt(x, y);
      const isHbm = zone === 'hbm_top' || zone === 'hbm_bottom';
      return {
        x,
        y,
        zone,
        sparkTimer: 0,
        energy: isHbm ? 0.22 : 0.04,
        lastKind: 'storage',
        chargeLevel: isHbm ? ((x * 7 + y * 13) % 10) / 10 : 0,
      };
    })
  );
}

function spawnStandingAiPackets(
  profileId: AiProfileId,
  startId: number
): { packets: ElectronPacket[]; nextId: number } {
  const profile = AI_PROFILES[profileId];
  const packets: ElectronPacket[] = [];
  let nextId = startId;

  const anchors: Array<{ x: number; y: number; dir: Direction }> = [
    // HBM Top & Bottom standing weight cloud
    { x: 26, y: 3, dir: 'E' },
    { x: 31, y: 3, dir: 'E' },
    { x: 37, y: 3, dir: 'W' },
    { x: 27, y: 22, dir: 'E' },
    { x: 34, y: 22, dir: 'W' },
    { x: 39, y: 22, dir: 'W' },
    // SM-0..3 standing resting pulses
    { x: 27, y: 8, dir: 'E' },
    { x: 30, y: 9, dir: 'S' },
    { x: 35, y: 8, dir: 'E' },
    { x: 38, y: 9, dir: 'W' },
    { x: 27, y: 17, dir: 'E' },
    { x: 30, y: 18, dir: 'N' },
    { x: 35, y: 17, dir: 'E' },
    { x: 38, y: 18, dir: 'W' },
    // L2 Ring resting circulation
    { x: 27, y: 12, dir: 'E' },
    { x: 36, y: 12, dir: 'E' },
    { x: 35, y: 13, dir: 'W' },
    { x: 28, y: 13, dir: 'W' },
    { x: 29, y: 7, dir: 'S' },
    { x: 36, y: 16, dir: 'N' },
  ];

  const count = Math.min(profile.standingCount, anchors.length);
  for (let i = 0; i < count; i++) {
    const a = anchors[i];
    packets.push({
      id: nextId++,
      kind: 'storage',
      x: a.x,
      y: a.y,
      dir: a.dir,
      energy: 0.7,
      age: i * 2,
      ttl: 999999,
      trail: [],
    });
  }

  return { packets, nextId };
}

function getActiveSmMask(
  profileId: AiProfileId,
  tick: number,
  layer: number
): [boolean, boolean, boolean, boolean] {
  if (profileId === 'moe') {
    const pair = (layer + Math.floor(tick / 12)) % 4;
    const second = (pair + 2) % 4;
    return [
      pair === 0 || second === 0,
      pair === 1 || second === 1,
      pair === 2 || second === 2,
      pair === 3 || second === 3,
    ];
  }
  return [true, true, true, true];
}

function appendLog(
  logs: TerminalLogEntry[],
  nextLogId: number,
  stage: LifecycleStage,
  text: string,
  tone: TerminalLogEntry['tone']
): { logs: TerminalLogEntry[]; nextLogId: number } {
  const next = [...logs, { id: nextLogId, stage, text, tone }].slice(-10);
  return { logs: next, nextLogId: nextLogId + 1 };
}

function computeStats(state: {
  packets: ElectronPacket[];
  tick: number;
  currentLayer: number;
  totalLayers: number;
  activeSmMask: [boolean, boolean, boolean, boolean];
  stage: LifecycleStage;
  inferencePhase: SimulationState['inferencePhase'];
  ssdFillPct: number;
  ramFillPct: number;
  trainingStep: number;
  trainingTotalSteps: number;
  trainingLoss: number;
  weightOrderPct: number;
}): SimulationState['stats'] {
  const smCounts: [number, number, number, number] = [0, 0, 0, 0];
  for (const p of state.packets) {
    const zone = getZoneKindAt(p.x, p.y);
    if (zone === 'sm_0') smCounts[0]++;
    else if (zone === 'sm_1') smCounts[1]++;
    else if (zone === 'sm_2') smCounts[2]++;
    else if (zone === 'sm_3') smCounts[3]++;
  }

  const busyBoost =
    state.stage === 'forward' ||
    state.stage === 'backprop' ||
    state.inferencePhase === 'computing'
      ? 32
      : state.stage === 'loading' || state.inferencePhase === 'coupling'
        ? 16
        : 0;

  const smLoads = [0, 1, 2, 3].map((idx) => {
    const active = state.activeSmMask[idx];
    const base = active ? 10 + smCounts[idx] * 14 + busyBoost : 4 + smCounts[idx] * 4;
    return Math.min(99, Math.max(2, Math.round(base)));
  }) as [number, number, number, number];

  return {
    tick: state.tick,
    activeSignals: state.packets.length,
    smLoads,
    currentLayer: state.currentLayer,
    totalLayers: state.totalLayers,
    ssdFillPct: Math.round(state.ssdFillPct),
    ramFillPct: Math.round(state.ramFillPct),
    trainingStep: state.trainingStep,
    trainingTotalSteps: state.trainingTotalSteps,
    trainingLoss: Number(state.trainingLoss.toFixed(2)),
    weightOrderPct: Math.round(state.weightOrderPct),
  };
}

export function createInitialState(
  profileId: AiProfileId = 'dense',
  totalLayers?: number
): SimulationState {
  const profile = AI_PROFILES[profileId];
  const layers = totalLayers ?? profile.defaultLayers;
  const cells = buildCells();
  const { packets, nextId } = spawnStandingAiPackets(profileId, 1);
  const activeSmMask = getActiveSmMask(profileId, 0, 0);

  const initialLogs: TerminalLogEntry[] = [
    {
      id: 1,
      stage: 'coding',
      text: '系统上电就绪：尝试在下方敲击任意键，或点击“一键演示全流程”观察从写码到训练的完整电子变动。',
      tone: 'slate',
    },
  ];

  const base = {
    width: GRID_WIDTH,
    height: GRID_HEIGHT,
    profileId,
    stage: 'coding' as LifecycleStage,
    autoDemo: false,
    stageTick: 0,
    inferencePhase: 'idle' as const,
    tick: 0,
    cells,
    packets,
    nextPacketId: nextId,
    lastKeystroke: null,
    activeKeyCell: null,
    promptText: '',
    pendingInputTokens: [],
    pendingOutputTokens: [],
    emittedText: '',
    totalLayers: layers,
    currentLayer: 0,
    layerTicks: 0,
    stalled: false,
    externalStreamActive: false,
    externalStreamDone: false,
    activeSmMask,
    ssdFillPct: 12,
    ramFillPct: 18,
    trainingStep: 0,
    trainingTotalSteps: 6,
    trainingLoss: 3.42,
    weightOrderPct: 15,
    cudaInstalled: false,
    modelTrained: false,
    logs: initialLogs,
    nextLogId: 2,
    lastEventMessage: `${profile.name} 待机中：敲击键盘即可追踪单个字符的物理电子脉冲，或启动全流程训练演示。`,
  };

  return {
    ...base,
    stats: computeStats(base),
  };
}

export function switchAiProfile(
  state: SimulationState,
  profileId: AiProfileId
): SimulationState {
  return createInitialState(profileId, AI_PROFILES[profileId].defaultLayers);
}

export function setTotalLayers(
  state: SimulationState,
  layers: number
): SimulationState {
  const clamped = Math.max(2, Math.min(12, Math.round(layers)));
  return {
    ...state,
    totalLayers: clamped,
    stats: {
      ...state.stats,
      totalLayers: clamped,
    },
  };
}

export function toggleComputeStall(
  state: SimulationState,
  force?: boolean
): SimulationState {
  const nextStalled = force !== undefined ? force : !state.stalled;
  return {
    ...state,
    stalled: nextStalled,
    lastEventMessage: nextStalled
      ? '已锁定运算共振：电信号将在 GPU 张量核心与 L2 环形总线内持续规律振荡。'
      : '已解除运算阻塞：GPU 运算恢复正常推进与收敛。',
  };
}

/**
 * Fires physical electrons for EVERY SINGLE KEYSTROKE typed on the keyboard:
 * KEYBD switch closes -> USB D+/D- 8-bit pulses -> CPU IRQ decode -> DDR RAM capacitor charge!
 */
export function triggerKeystroke(
  state: SimulationState,
  char: string
): SimulationState {
  const physics = encodeKeystrokeElectron(char);
  const keyX = 2 + (physics.codePoint % 4);
  const keyY = 4 + (Math.floor(physics.codePoint / 4) % 4);

  const cells = state.cells.map((row) => row.map((c) => ({ ...c })));
  if (cells[keyY]?.[keyX]) {
    cells[keyY][keyX].sparkTimer = 4;
    cells[keyY][keyX].energy = 1;
    cells[keyY][keyX].lastKind = 'keystroke';
  }

  // Charge a DRAM capacitor cell corresponding to this character's bit pattern
  const ramX = 10 + ((physics.codePoint + state.tick) % 6);
  const ramY = 16 + ((physics.highBits + state.tick) % 6);
  if (cells[ramY]?.[ramX]) {
    cells[ramY][ramX].chargeLevel = Math.min(1, cells[ramY][ramX].chargeLevel + 0.55);
    cells[ramY][ramX].energy = 0.9;
    cells[ramY][ramX].lastKind = 'keystroke';
  }

  let nextId = state.nextPacketId;
  const burst: ElectronPacket[] = [
    {
      id: nextId++,
      kind: 'keystroke',
      x: keyX,
      y: keyY,
      dir: 'E',
      energy: 1,
      age: 0,
      ttl: 34,
      routeTarget: 'ram',
      trail: [],
    },
    {
      id: nextId++,
      kind: 'keystroke',
      x: 6,
      y: Math.min(7, Math.max(4, keyY)),
      dir: 'E',
      energy: 0.95,
      age: 0,
      ttl: 30,
      routeTarget: 'cpu',
      trail: [],
    },
  ];

  const packets = [...state.packets, ...burst].slice(-96);
  const ramFillPct = Math.min(88, state.ramFillPct + 1.5);

  const next = {
    ...state,
    cells,
    packets,
    nextPacketId: nextId,
    lastKeystroke: physics,
    activeKeyCell: { x: keyX, y: keyY, timer: 6 },
    ramFillPct,
    lastEventMessage: physics.summary,
  };

  return {
    ...next,
    stats: computeStats(next),
  };
}

/**
 * Switches to a specific stage of the end-to-end AI model training & inference electron lifecycle.
 */
export function selectLifecycleStage(
  state: SimulationState,
  stage: LifecycleStage,
  options?: { autoDemo?: boolean }
): SimulationState {
  const autoDemo = options?.autoDemo ?? false;
  let nextId = state.nextPacketId;
  const aiPackets = state.packets.filter((p) => p.kind === 'storage' && p.x >= 24);
  const added: ElectronPacket[] = [];
  let message = state.lastEventMessage;
  let logText = '';
  let logTone: TerminalLogEntry['tone'] = 'slate';

  if (stage === 'coding') {
    message = '阶段 1 [敲码写程序]：键盘触点闭合生成 8-bit 电压波，经 USB 触发 CPU 中断并写入 DDR 内存电容。';
    logText = '$ vim train.py — 键盘电子脉冲 → USB D+/D- → CPU 译码 → DDR 电容锁存代码';
    logTone = 'amber';
    for (let i = 0; i < 4; i++) {
      added.push({
        id: nextId++,
        kind: 'keystroke',
        x: 2 + (i % 3),
        y: 4 + i,
        dir: 'E',
        energy: 1,
        age: 0,
        ttl: 44,
        routeTarget: 'ram',
        trail: [],
      });
    }
  } else if (stage === 'installing') {
    message = '阶段 2 [安装 CUDA & PyTorch]：网卡 PHY 接收海量二进制包，经 CPU 解压并高压隧穿写入 NVMe 闪存浮栅。';
    logText = '$ pip install torch --index-url cu124 — NIC 光电收包 → CPU 解压 → NVMe 浮栅充能';
    logTone = 'cyan';
    for (let i = 0; i < 6; i++) {
      added.push({
        id: nextId++,
        kind: 'network',
        x: 1 + (i % 2),
        y: 11 + (i % 4),
        dir: 'E',
        energy: 1,
        age: 0,
        ttl: 56,
        routeTarget: 'ssd',
        trail: [],
      });
    }
  } else if (stage === 'loading') {
    message = '阶段 3 [加载数据集与权重]：电子从 SSD 浮栅读出，经内存整理为 Batch 穿过 PCIe 金手指注入 GPU HBM3 显存。';
    logText = '$ python train.py — SSD 浮栅读取 → DDR Batch → PCIe Gen5 DMA → GPU HBM3';
    logTone = 'cyan';
    for (let i = 0; i < 6; i++) {
      added.push({
        id: nextId++,
        kind: 'storage',
        x: 3 + (i % 3),
        y: 18 + (i % 4),
        dir: 'E',
        energy: 1,
        age: 0,
        ttl: 70,
        routeTarget: 'hbm_top',
        trail: [],
      });
    }
  } else if (stage === 'forward') {
    message = '阶段 4 [GPU 前向矩阵运算]：输入 Batch 与 HBM 权重电子在 4 组 SM 张量核心与 L2 环路高速乘加振荡，计算 Loss。';
    logText = `Step ${state.trainingStep + 1}/${state.trainingTotalSteps} [Forward] — SM 张量核心并行 GEMM 乘加振荡中...`;
    logTone = 'orange';
    for (let i = 0; i < 10; i++) {
      added.push({
        id: nextId++,
        kind: 'compute',
        x: 20 + (i % 3),
        y: 9 + (i % 7),
        dir: 'E',
        energy: 1,
        age: 0,
        ttl: 120,
        trail: [],
      });
    }
  } else if (stage === 'backprop') {
    message = '阶段 5 [反向传播与权重重写]：误差梯度电子从右端逆流冲回 SM 求导，再涌入 HBM3 显存改写权重电荷分布！';
    logText = `Step ${Math.min(state.trainingTotalSteps, state.trainingStep + 1)}/${state.trainingTotalSteps} [Backprop] — 误差梯度逆流 → Adam 优化器重写 HBM 权重电荷`;
    logTone = 'rose';
    for (let i = 0; i < 10; i++) {
      added.push({
        id: nextId++,
        kind: 'gradient',
        x: 42 + (i % 2),
        y: 9 + (i % 7),
        dir: 'W',
        energy: 1,
        age: 0,
        ttl: 110,
        trail: [],
      });
    }
  } else if (stage === 'inference') {
    message = '阶段 6 [推理对话阶段]：输入问题即可将用户电信号经键盘与 PCIe 注入已训练的 GPU 权重云，收敛后逐字解码输出。';
    logText = '模型推理就绪：等待输入问题电信号 → GPU 共振运算 → 翠绿 Token 解码输出。';
    logTone = 'emerald';
  }

  const logResult = logText
    ? appendLog(state.logs, state.nextLogId, stage, logText, logTone)
    : { logs: state.logs, nextLogId: state.nextLogId };

  const packets = [...aiPackets, ...added];
  const next = {
    ...state,
    stage,
    autoDemo,
    stageTick: 0,
    inferencePhase: stage === 'inference' ? state.inferencePhase : ('idle' as const),
    packets,
    nextPacketId: nextId,
    currentLayer: stage === 'forward' || stage === 'backprop' ? 1 : state.currentLayer,
    layerTicks: 0,
    logs: logResult.logs,
    nextLogId: logResult.nextLogId,
    lastEventMessage: message,
  };

  return {
    ...next,
    stats: computeStats(next),
  };
}

export function startFullLifecycleDemo(state: SimulationState): SimulationState {
  const fresh = createInitialState(state.profileId, state.totalLayers);
  const started = selectLifecycleStage(fresh, 'coding', { autoDemo: true });
  return triggerKeystroke(started, 'p');
}

export function injectUserPrompt(
  state: SimulationState,
  prompt: string,
  options?: { externalStream?: boolean }
): SimulationState {
  const trimmed = prompt.trim();
  if (!trimmed) {
    return state;
  }

  const externalStream = options?.externalStream ?? false;
  const inputChars = Array.from(trimmed).slice(0, 28);
  const localOutput = externalStream
    ? []
    : Array.from(
        buildLocalSimulationResponse(
          trimmed,
          state.profileId,
          state.totalLayers,
          state.trainingStep
        )
      );

  const aiPackets = state.packets.filter((p) => p.kind === 'storage' && p.x >= 24);
  let nextId = state.nextPacketId;

  // Inject initial keystroke/user pulses starting from Keyboard -> PCIe into GPU
  const newPackets: ElectronPacket[] = [];
  const lanes = [9, 11, 12, 14, 16];
  for (let i = 0; i < Math.min(5, Math.max(3, inputChars.length)); i++) {
    newPackets.push({
      id: nextId++,
      kind: 'keystroke',
      x: i < 2 ? 4 : 19 + (i % 2),
      y: i < 2 ? 5 + i : lanes[i % lanes.length],
      dir: 'E',
      energy: 1,
      age: 0,
      ttl: 180,
      routeTarget: 'sm_0',
      trail: [],
    });
  }

  const remainingInput = inputChars.slice(Math.min(5, inputChars.length));
  const packets = [...aiPackets, ...newPackets];
  const lastCharPhysics = encodeKeystrokeElectron(inputChars[inputChars.length - 1] ?? ' ');

  const logResult = appendLog(
    state.logs,
    state.nextLogId,
    'inference',
    `注入提问电信号：「${trimmed.slice(0, 26)}${trimmed.length > 26 ? '…' : ''}」→ 键盘/PCIe → GPU 推理`,
    'amber'
  );

  const next = {
    ...state,
    stage: 'inference' as LifecycleStage,
    autoDemo: false,
    inferencePhase: 'injecting' as const,
    packets,
    nextPacketId: nextId,
    lastKeystroke: lastCharPhysics,
    promptText: trimmed,
    pendingInputTokens: remainingInput,
    pendingOutputTokens: localOutput,
    emittedText: '',
    currentLayer: 0,
    layerTicks: 0,
    externalStreamActive: externalStream,
    externalStreamDone: !externalStream,
    logs: logResult.logs,
    nextLogId: logResult.nextLogId,
    lastEventMessage: '用户提问已由键盘电位编码为琥珀色电信号团，经 PCIe 总线注入 GPU 张量核心。',
  };

  return {
    ...next,
    stats: computeStats(next),
  };
}

export function pushExternalToken(
  state: SimulationState,
  textChunk: string
): SimulationState {
  if (!textChunk) return state;
  return {
    ...state,
    pendingOutputTokens: [...state.pendingOutputTokens, ...Array.from(textChunk)],
  };
}

export function completeExternalStream(state: SimulationState): SimulationState {
  return {
    ...state,
    externalStreamDone: true,
  };
}

export function injectManualBang(
  state: SimulationState,
  gx: number,
  gy: number
): SimulationState {
  if (gx < 0 || gx >= state.width || gy < 0 || gy >= state.height) {
    return state;
  }

  const zone = getZoneKindAt(gx, gy);
  const kind: SignalKind =
    zone === 'keybd' || zone === 'pcie'
      ? 'keystroke'
      : zone === 'nic'
        ? 'network'
        : zone === 'ssd' || zone === 'ram' || zone === 'hbm_top' || zone === 'hbm_bottom'
          ? 'storage'
          : zone === 'lm_head'
            ? state.stage === 'backprop'
              ? 'gradient'
              : 'output'
            : zone === 'output_bus'
              ? 'output'
              : 'compute';

  const cells = state.cells.map((row, y) =>
    y === gy
      ? row.map((cell, x) =>
          x === gx ? { ...cell, sparkTimer: 5, energy: 1, lastKind: kind } : cell
        )
      : row
  );

  let nextId = state.nextPacketId;
  const dirs: Direction[] = ['E', 'W', 'N', 'S'];
  const burst: ElectronPacket[] = dirs.map((dir) => ({
    id: nextId++,
    kind,
    x: gx,
    y: gy,
    dir,
    energy: 1,
    age: 0,
    ttl: 28,
    trail: [],
  }));

  const packets = [...state.packets, ...burst].slice(-100);
  const zoneInfo = getZoneAt(gx, gy);
  const next = {
    ...state,
    cells,
    packets,
    nextPacketId: nextId,
    lastEventMessage: `在 ${zoneInfo ? zoneInfo.label : '主板铜线'} (${gx}, ${gy}) 手动注入瞬时电脉冲。`,
  };

  return {
    ...next,
    stats: computeStats(next),
  };
}

function stepCoords(x: number, y: number, dir: Direction): { x: number; y: number } {
  switch (dir) {
    case 'E':
      return { x: x + 1, y };
    case 'W':
      return { x: x - 1, y };
    case 'N':
      return { x, y: y - 1 };
    case 'S':
      return { x, y: y + 1 };
  }
}

function oppositeDir(dir: Direction): Direction {
  switch (dir) {
    case 'E':
      return 'W';
    case 'W':
      return 'E';
    case 'N':
      return 'S';
    case 'S':
      return 'N';
  }
}

function clockwiseDir(dir: Direction): Direction {
  switch (dir) {
    case 'E':
      return 'S';
    case 'S':
      return 'W';
    case 'W':
      return 'N';
    case 'N':
      return 'E';
  }
}

function routeElectronPacket(
  packet: ElectronPacket,
  zone: HardwareZoneKind,
  tick: number,
  stage: LifecycleStage,
  activeSmMask: [boolean, boolean, boolean, boolean],
  canExitOutput: boolean
): {
  dir: Direction;
  kind: SignalKind;
  spark: boolean;
  consumed?: boolean;
  chargeZone?: 'ram' | 'ssd' | 'hbm';
} {
  let dir = packet.dir;
  let kind = packet.kind;
  let spark = false;

  // 1. KEYSTROKE ELECTRONS: KEYBD -> USB -> CPU -> RAM (or -> PCIe -> GPU in inference!)
  if (kind === 'keystroke') {
    if (packet.routeTarget === 'sm_0') {
      // Inference prompt: route cleanly into PCIe -> GPU SM
      if (packet.x < 19) {
        if (packet.y < 10) dir = 'S';
        else if (packet.y > 15) dir = 'N';
        else dir = 'E';
      } else if (packet.x < 24) {
        dir = 'E';
      } else {
        kind = 'compute';
        dir = 'E';
        spark = true;
      }
      return { dir, kind, spark };
    }

    // Coding keystroke: KEYBD -> CPU -> RAM capacitor
    if (packet.x < 11) {
      dir = 'E';
      if (zone === 'cpu') spark = true;
    } else if (packet.y < 16) {
      dir = 'S';
      if (packet.x === 12 && packet.y === 7) spark = true;
    } else {
      // Reached DDR RAM capacitor cell! Deposit charge and terminate cleanly
      return { dir: 'S', kind, spark: true, consumed: true, chargeZone: 'ram' };
    }
    return { dir, kind, spark };
  }

  // 2. NETWORK ELECTRONS (Installing CUDA & PyTorch): NIC -> CPU -> NVMe SSD floating gates
  if (kind === 'network') {
    if (packet.routeTarget === 'ssd') {
      if (packet.age < 12) {
        // NIC -> CPU unpack
        if (packet.x < 12) dir = 'E';
        else if (packet.y > 7) dir = 'N';
        else {
          dir = 'S';
          spark = true;
        }
      } else {
        // CPU -> NVMe SSD floating-gate flash write
        if (packet.y < 19) dir = 'S';
        else if (packet.x > 4) dir = 'W';
        else {
          return { dir: 'W', kind, spark: true, consumed: true, chargeZone: 'ssd' };
        }
      }
      return { dir, kind, spark };
    }
  }

  // 3. STORAGE / DATA LOADING ELECTRONS:
  if (kind === 'storage') {
    // Host-side dataset/weight loading: SSD -> RAM -> PCIe -> GPU HBM/SM
    if (packet.x < 24) {
      if (packet.x < 11) {
        dir = 'E';
      } else if (packet.y > 16) {
        dir = 'N';
      } else if (packet.y < 11) {
        dir = 'S';
      } else {
        dir = 'E';
      }
      if (packet.x === 23) {
        spark = true;
        if (stage === 'forward') {
          kind = 'compute';
        }
      }
      return { dir, kind, spark };
    }

    // Standing AI weight cloud inside GPU Silicon Die (x: 24..40, y: 2..23)
    if (zone === 'l2_ring') {
      dir = packet.y === 12 ? (packet.x >= 40 ? 'S' : 'E') : packet.x <= 24 ? 'N' : 'W';
    } else if (zone === 'hbm_top') {
      if (packet.x <= 25) dir = 'E';
      else if (packet.x >= 39) dir = 'W';
      else if ((tick + packet.id) % 9 === 0) dir = 'S';
    } else if (zone === 'hbm_bottom') {
      if (packet.x <= 25) dir = 'E';
      else if (packet.x >= 39) dir = 'W';
      else if ((tick + packet.id) % 9 === 0) dir = 'N';
    } else {
      // Deterministic orbit inside SM quadrants
      if ((tick + packet.id) % 5 === 0) {
        dir = clockwiseDir(dir);
      }
    }

    if (packet.x <= 24 && dir === 'W') dir = 'E';
    if (packet.x >= 40 && dir === 'E') dir = 'W';
    if (packet.y <= 2 && dir === 'N') dir = 'S';
    if (packet.y >= 23 && dir === 'S') dir = 'N';
    return { dir, kind, spark };
  }

  // 4. BACKPROPAGATION GRADIENT ELECTRONS (Reverse flow: HEAD -> SM -> HBM weight rewrite!)
  if (kind === 'gradient') {
    if (packet.x > 40) {
      dir = 'W';
      spark = packet.x === 42;
    } else if (zone === 'l2_ring') {
      // Reverse ring flow (Westward!) branching vertically into SM cores & HBM
      if ((packet.x === 28 || packet.x === 36) && (tick + packet.id) % 2 === 0) {
        dir = (packet.id + tick) % 4 < 2 ? 'N' : 'S';
        spark = true;
      } else {
        dir = packet.x <= 25 ? (packet.id % 2 === 0 ? 'N' : 'S') : 'W';
      }
    } else if (zone === 'hbm_top' || zone === 'hbm_bottom') {
      // Reached HBM weight memory -> rewrite weight charge!
      return { dir, kind, spark: true, consumed: true, chargeZone: 'hbm' };
    } else {
      // Inside SM core -> compute partial derivatives then push into HBM top/bottom
      if ((tick + packet.id) % 3 === 0) {
        dir = packet.y < 13 ? 'N' : 'S';
        spark = true;
      } else {
        dir = packet.x <= 26 ? (packet.y < 13 ? 'N' : 'S') : 'W';
      }
    }
    return { dir, kind, spark };
  }

  // 5. GPU FORWARD / INFERENCE COMPUTE ELECTRONS (Deterministic Tensor Core + L2 Ring oscillation)
  if (kind === 'compute') {
    if (packet.x < 24) {
      dir = 'E';
      return { dir, kind, spark };
    }

    if (zone === 'l2_ring') {
      if (packet.y === 12) {
        if ((packet.x === 27 || packet.x === 35) && (tick + packet.id) % 3 === 0) {
          const targetSm = packet.x === 27 ? 0 : 1;
          dir = activeSmMask[targetSm] ? 'N' : 'E';
          spark = dir === 'N';
        } else {
          dir = packet.x >= 40 ? 'S' : 'E';
        }
      } else {
        if ((packet.x === 28 || packet.x === 36) && (tick + packet.id) % 3 === 0) {
          const targetSm = packet.x === 28 ? 2 : 3;
          dir = activeSmMask[targetSm] ? 'S' : 'W';
          spark = dir === 'S';
        } else {
          dir = packet.x <= 24 ? 'N' : 'W';
        }
      }
    } else if (zone === 'lm_head') {
      if (canExitOutput) {
        kind = 'output';
        dir = 'E';
        spark = true;
      } else {
        // Bounce back into GPU Tensor Core / L2 Ring when still computing or stalled
        dir = 'W';
        spark = true;
      }
    } else {
      // Structured systolic array wave inside SM-0..3
      const phaseTurn = (tick + packet.id + packet.x) % 4;
      if ((packet.x % 2 === 0 && packet.y % 2 === 0) || (tick + packet.id) % 4 === 0) {
        dir = phaseTurn === 0 ? 'E' : phaseTurn === 1 ? 'S' : phaseTurn === 2 ? 'W' : 'N';
        if ((tick + packet.id) % 6 === 0) spark = true;
      }
    }

    // Strict silicon die containment (x: 24..40, y: 5..20) unless exiting to LM-Head
    if (packet.x <= 24 && dir === 'W') dir = 'E';
    if (packet.x >= 40 && !canExitOutput && dir === 'E') dir = 'W';
    if (packet.y <= 5 && dir === 'N') dir = 'S';
    if (packet.y >= 20 && dir === 'S') dir = 'N';

    if (canExitOutput && packet.x >= 36 && packet.y >= 9 && packet.y <= 16) {
      dir = 'E';
    }
    return { dir, kind, spark };
  }

  // 6. OUTPUT DECODED ELECTRONS: LM-HEAD -> OUT BUS -> Screen
  return { dir: 'E', kind: 'output', spark: false };
}

export function stepSimulation(state: SimulationState): SimulationState {
  const nextTick = state.tick + 1;
  const activeSmMask = getActiveSmMask(state.profileId, nextTick, state.currentLayer);

  const cells: HardwareCell[][] = state.cells.map((row) =>
    row.map((cell) => ({
      ...cell,
      sparkTimer: Math.max(0, cell.sparkTimer - 1),
      energy: Math.max(
        cell.zone === 'hbm_top' || cell.zone === 'hbm_bottom' ? 0.14 : 0.03,
        cell.energy * 0.84
      ),
    }))
  );

  let nextId = state.nextPacketId;
  let stage = state.stage;
  let autoDemo = state.autoDemo;
  let stageTick = state.stageTick + 1;
  let inferencePhase = state.inferencePhase;
  let pendingInputTokens = [...state.pendingInputTokens];
  let pendingOutputTokens = [...state.pendingOutputTokens];
  let emittedText = state.emittedText;
  let currentLayer = state.currentLayer;
  let layerTicks = state.layerTicks;
  let ssdFillPct = state.ssdFillPct;
  let ramFillPct = state.ramFillPct;
  let trainingStep = state.trainingStep;
  let trainingLoss = state.trainingLoss;
  let weightOrderPct = state.weightOrderPct;
  let cudaInstalled = state.cudaInstalled;
  let modelTrained = state.modelTrained;
  let logs = state.logs;
  let nextLogId = state.nextLogId;
  let lastEventMessage = state.lastEventMessage;
  let lastKeystroke = state.lastKeystroke;
  let activeKeyCell =
    state.activeKeyCell && state.activeKeyCell.timer > 1
      ? { ...state.activeKeyCell, timer: state.activeKeyCell.timer - 1 }
      : null;

  const nextPackets: ElectronPacket[] = [];
  const spawnedPackets: ElectronPacket[] = [];

  const hasOutputReady = pendingOutputTokens.length > 0;
  const layersCompleted = currentLayer >= state.totalLayers;
  const canExitOutput =
    stage === 'inference' &&
    !state.stalled &&
    ((inferencePhase === 'computing' && layersCompleted && hasOutputReady) ||
      inferencePhase === 'emitting');

  // --- Stage-specific continuous physical electron sources ---
  if (stage === 'coding' && autoDemo && stageTick % 5 === 0 && stageTick <= 25) {
    const demoCode = ['i', 'm', 'p', 'o', 'r', 't'];
    const ch = demoCode[Math.floor(stageTick / 5) % demoCode.length];
    const phys = encodeKeystrokeElectron(ch);
    lastKeystroke = phys;
    const kx = 2 + (phys.codePoint % 4);
    const ky = 4 + (Math.floor(phys.codePoint / 4) % 4);
    activeKeyCell = { x: kx, y: ky, timer: 4 };
    spawnedPackets.push({
      id: nextId++,
      kind: 'keystroke',
      x: kx,
      y: ky,
      dir: 'E',
      energy: 1,
      age: 0,
      ttl: 36,
      routeTarget: 'ram',
      trail: [],
    });
  } else if (stage === 'installing') {
    if (nextTick % 2 === 0 && ssdFillPct < 100) {
      spawnedPackets.push({
        id: nextId++,
        kind: 'network',
        x: 1,
        y: 11 + (nextTick % 4),
        dir: 'E',
        energy: 1,
        age: 0,
        ttl: 52,
        routeTarget: 'ssd',
        trail: [],
      });
    }
    if (ssdFillPct >= 92 && !cudaInstalled) {
      cudaInstalled = true;
      const lr = appendLog(
        logs,
        nextLogId,
        'installing',
        'CUDA 12.4 + PyTorch 二进制电荷已全部锁存至 NVMe 闪存浮栅！',
        'cyan'
      );
      logs = lr.logs;
      nextLogId = lr.nextLogId;
    }
  } else if (stage === 'loading') {
    if (nextTick % 3 === 0) {
      spawnedPackets.push({
        id: nextId++,
        kind: 'storage',
        x: 4,
        y: 18 + (nextTick % 4),
        dir: 'E',
        energy: 0.96,
        age: 0,
        ttl: 65,
        routeTarget: 'hbm_top',
        trail: [],
      });
      ramFillPct = Math.min(92, ramFillPct + 1.2);
    }
  } else if (stage === 'forward') {
    layerTicks++;
    if (nextTick % 4 === 0) {
      spawnedPackets.push({
        id: nextId++,
        kind: 'compute',
        x: 20,
        y: 10 + (nextTick % 6),
        dir: 'E',
        energy: 1,
        age: 0,
        ttl: 95,
        trail: [],
      });
    }
    if (!state.stalled && layerTicks >= 7 && currentLayer < state.totalLayers) {
      currentLayer++;
      layerTicks = 0;
      lastEventMessage = `前向传播第 ${currentLayer}/${state.totalLayers} 层：SM 张量核持续振荡乘加，即将输出 Loss 误差。`;
    }
    // Flash Loss computation at HEAD when layers finish
    if (!state.stalled && currentLayer >= state.totalLayers && stageTick >= 28) {
      for (let y = 10; y <= 15; y += 2) {
        if (cells[y]?.[43]) {
          cells[y][43].sparkTimer = 4;
          cells[y][43].lastKind = 'gradient';
        }
      }
      // Automatically transition Forward -> Backprop to complete the training step!
      stage = 'backprop';
      stageTick = 0;
      currentLayer = state.totalLayers;
      layerTicks = 0;
      const lr = appendLog(
        logs,
        nextLogId,
        'backprop',
        `前向完成 (Loss=${trainingLoss.toFixed(2)}) → 激发品红反向梯度电子流回传改写 HBM 权重！`,
        'rose'
      );
      logs = lr.logs;
      nextLogId = lr.nextLogId;
      lastEventMessage = `前向 Loss=${trainingLoss.toFixed(2)}，品红反向梯度电子流正从右向左冲回 SM 并改写 HBM 显存电荷！`;
      for (let i = 0; i < 8; i++) {
        spawnedPackets.push({
          id: nextId++,
          kind: 'gradient',
          x: 42,
          y: 9 + (i % 7),
          dir: 'W',
          energy: 1,
          age: 0,
          ttl: 90,
          trail: [],
        });
      }
    }
  } else if (stage === 'backprop') {
    if (nextTick % 3 === 0) {
      spawnedPackets.push({
        id: nextId++,
        kind: 'gradient',
        x: 42,
        y: 9 + (nextTick % 7),
        dir: 'W',
        energy: 1,
        age: 0,
        ttl: 90,
        trail: [],
      });
    }
    if (!state.stalled && stageTick >= 26) {
      trainingStep = Math.min(state.trainingTotalSteps, trainingStep + 1);
      trainingLoss = Math.max(0.18, Number((trainingLoss * 0.68).toFixed(2)));
      weightOrderPct = Math.min(98, weightOrderPct + 14);
      ssdFillPct = Math.min(100, ssdFillPct + 4);
      // Visually align HBM cells to reflect updated trained weights
      for (let x = 25; x <= 40; x++) {
        const ordered = Math.min(1, weightOrderPct / 100);
        if (cells[3]?.[x]) {
          cells[3][x].chargeLevel = ordered;
          cells[3][x].energy = 0.85;
          cells[3][x].lastKind = 'storage';
        }
        if (cells[22]?.[x]) {
          cells[22][x].chargeLevel = ordered;
          cells[22][x].energy = 0.85;
          cells[22][x].lastKind = 'storage';
        }
      }

      if (trainingStep >= state.trainingTotalSteps || autoDemo) {
        modelTrained = true;
        const lr = appendLog(
          logs,
          nextLogId,
          'backprop',
          `训练 Step ${trainingStep} 完成：Loss 降至 ${trainingLoss.toFixed(2)}，权重电荷有序度 ${Math.round(weightOrderPct)}%。`,
          'emerald'
        );
        logs = lr.logs;
        nextLogId = lr.nextLogId;

        if (autoDemo) {
          // Smoothly enter Stage 6 Inference and inject a demo question automatically!
          const nextAuto = {
            ...state,
            tick: nextTick,
            stage: 'inference' as LifecycleStage,
            autoDemo: false,
            stageTick: 0,
            cells,
            packets: state.packets.filter((p) => p.kind === 'storage' && p.x >= 24),
            nextPacketId: nextId,
            ssdFillPct,
            ramFillPct,
            trainingStep,
            trainingLoss,
            weightOrderPct,
            cudaInstalled: true,
            modelTrained: true,
            logs,
            nextLogId,
            lastKeystroke,
            activeKeyCell,
          };
          return injectUserPrompt(
            { ...nextAuto, stats: computeStats(nextAuto) },
            '解释从敲键盘到训练完成，电子是如何在电脑和 GPU 里流动的',
            { externalStream: false }
          );
        }
      } else {
        // Loop next training epoch forward pass
        stage = 'forward';
        stageTick = 0;
        currentLayer = 1;
        layerTicks = 0;
        const lr = appendLog(
          logs,
          nextLogId,
          'forward',
          `Step ${trainingStep} 权重更新完毕 (Loss=${trainingLoss.toFixed(2)}) → 启动下一轮前向传播`,
          'orange'
        );
        logs = lr.logs;
        nextLogId = lr.nextLogId;
      }
    }
  } else if (stage === 'inference') {
    if (inferencePhase === 'injecting' && pendingInputTokens.length > 0 && nextTick % 2 === 0) {
      pendingInputTokens.shift();
      const lanes = [9, 11, 12, 14, 16];
      spawnedPackets.push({
        id: nextId++,
        kind: 'keystroke',
        x: 19,
        y: lanes[nextTick % lanes.length],
        dir: 'E',
        energy: 1,
        age: 0,
        ttl: 170,
        routeTarget: 'sm_0',
        trail: [],
      });
    }
  }

  // --- Advance every active electron packet ---
  for (const packet of state.packets) {
    if (packet.age >= packet.ttl) continue;
    const currentCell = cells[packet.y]?.[packet.x];
    if (!currentCell) continue;

    const routed = routeElectronPacket(
      packet,
      currentCell.zone,
      nextTick,
      stage,
      activeSmMask,
      canExitOutput
    );

    if (routed.spark) {
      currentCell.sparkTimer = Math.max(currentCell.sparkTimer, 3);
    }
    currentCell.energy = Math.min(1, Math.max(currentCell.energy, packet.energy));
    currentCell.lastKind = routed.kind;

    if (routed.consumed) {
      if (routed.chargeZone === 'ram') {
        currentCell.chargeLevel = Math.min(1, currentCell.chargeLevel + 0.4);
        ramFillPct = Math.min(95, ramFillPct + 1.4);
      } else if (routed.chargeZone === 'ssd') {
        currentCell.chargeLevel = Math.min(1, currentCell.chargeLevel + 0.35);
        ssdFillPct = Math.min(100, ssdFillPct + 2.8);
      } else if (routed.chargeZone === 'hbm') {
        currentCell.chargeLevel = Math.min(1, currentCell.chargeLevel + 0.25);
        weightOrderPct = Math.min(99, weightOrderPct + 0.8);
      }
      continue;
    }

    const nextPos = stepCoords(packet.x, packet.y, routed.dir);

    // Output electron exiting right edge of GPU -> strict FIFO decode!
    if (routed.kind === 'output' && nextPos.x >= state.width - 1) {
      if (pendingOutputTokens.length > 0) {
        emittedText += pendingOutputTokens.shift()!;
      }
      continue;
    }

    let nx = nextPos.x;
    let ny = nextPos.y;
    let ndir = routed.dir;

    if (nx < 0 || nx >= state.width) {
      ndir = oppositeDir(ndir);
      nx = Math.max(0, Math.min(state.width - 1, packet.x));
    }
    if (ny < 0 || ny >= state.height) {
      ndir = oppositeDir(ndir);
      ny = Math.max(0, Math.min(state.height - 1, packet.y));
    }

    const trail = [{ x: packet.x, y: packet.y }, ...packet.trail].slice(0, 4);
    const destCell = cells[ny][nx];
    destCell.energy = Math.min(1, Math.max(destCell.energy, packet.energy * 0.92));
    destCell.lastKind = routed.kind;

    nextPackets.push({
      ...packet,
      kind: routed.kind,
      x: nx,
      y: ny,
      dir: ndir,
      age: packet.age + 1,
      trail,
    });
  }

  const allPackets = [...nextPackets, ...spawnedPackets].slice(-108);

  // --- Auto-Demo Progression across Stages 1 -> 2 -> 3 -> 4 -> 5 -> 6 ---
  if (autoDemo) {
    if (stage === 'coding' && stageTick >= 28) {
      const midState = {
        ...state,
        tick: nextTick,
        cells,
        packets: allPackets,
        nextPacketId: nextId,
        ssdFillPct,
        ramFillPct,
        trainingStep,
        trainingLoss,
        weightOrderPct,
        cudaInstalled,
        modelTrained,
        logs,
        nextLogId,
        lastKeystroke,
        activeKeyCell,
      };
      return selectLifecycleStage(
        { ...midState, stats: computeStats(midState) },
        'installing',
        { autoDemo: true }
      );
    }
    if (stage === 'installing' && (stageTick >= 34 || ssdFillPct >= 90)) {
      const midState = {
        ...state,
        tick: nextTick,
        cells,
        packets: allPackets,
        nextPacketId: nextId,
        ssdFillPct: Math.max(ssdFillPct, 88),
        ramFillPct,
        trainingStep,
        trainingLoss,
        weightOrderPct,
        cudaInstalled: true,
        modelTrained,
        logs,
        nextLogId,
        lastKeystroke,
        activeKeyCell,
      };
      return selectLifecycleStage(
        { ...midState, stats: computeStats(midState) },
        'loading',
        { autoDemo: true }
      );
    }
    if (stage === 'loading' && stageTick >= 26) {
      const midState = {
        ...state,
        tick: nextTick,
        cells,
        packets: allPackets,
        nextPacketId: nextId,
        ssdFillPct,
        ramFillPct,
        trainingStep,
        trainingLoss,
        weightOrderPct,
        cudaInstalled,
        modelTrained,
        logs,
        nextLogId,
        lastKeystroke,
        activeKeyCell,
      };
      return selectLifecycleStage(
        { ...midState, stats: computeStats(midState) },
        'forward',
        { autoDemo: true }
      );
    }
  }

  // --- Inference Phase State Machine (Stage 6) ---
  if (stage === 'inference') {
    const computeCount = allPackets.filter((p) => p.kind === 'compute').length;
    const keyCount = allPackets.filter((p) => p.kind === 'keystroke').length;
    const outputCount = allPackets.filter((p) => p.kind === 'output').length;

    if (inferencePhase === 'injecting') {
      if (computeCount > 0) {
        inferencePhase = 'coupling';
        currentLayer = 1;
        layerTicks = 0;
        lastEventMessage = '用户输入电信号团穿过 PCIe 抵达 GPU 注意力层，开始激活张量核心。';
      }
    } else if (inferencePhase === 'coupling') {
      layerTicks++;
      if ((keyCount === 0 && pendingInputTokens.length === 0) || layerTicks > 12) {
        inferencePhase = 'computing';
        layerTicks = 0;
        lastEventMessage = `GPU 进入第 ${currentLayer}/${state.totalLayers} 层矩阵推理，电子在 SM 与 L2 环路高速振荡。`;
      }
    } else if (inferencePhase === 'computing') {
      layerTicks++;
      const ticksPerLayer = state.profileId === 'reasoner' ? 8 : 6;

      if (computeCount < 14) {
        const anchors: Array<{ x: number; y: number; dir: Direction; sm: number }> = [
          { x: 27, y: 8, dir: 'E', sm: 0 },
          { x: 35, y: 8, dir: 'S', sm: 1 },
          { x: 27, y: 17, dir: 'N', sm: 2 },
          { x: 35, y: 17, dir: 'W', sm: 3 },
        ];
        const a = anchors[nextTick % anchors.length];
        if (activeSmMask[a.sm]) {
          allPackets.push({
            id: nextId++,
            kind: 'compute',
            x: a.x,
            y: a.y,
            dir: a.dir,
            energy: 0.96,
            age: 0,
            ttl: 90,
            trail: [],
          });
        }
      }

      if (!state.stalled) {
        if (layerTicks >= ticksPerLayer && currentLayer < state.totalLayers) {
          currentLayer++;
          layerTicks = 0;
          lastEventMessage = `GPU 张量核心推进至第 ${currentLayer}/${state.totalLayers} 层矩阵乘加与残差融合。`;
        }

        if (
          currentLayer >= state.totalLayers &&
          (pendingOutputTokens.length > 0 ||
            (state.externalStreamActive && state.externalStreamDone))
        ) {
          inferencePhase = 'emitting';
          layerTicks = 0;
          lastEventMessage = '张量运算收敛！Softmax 采样门开始发射翠绿输出电信号团。';
        }
      } else {
        lastEventMessage = `运算共振锁定（第 ${currentLayer}/${state.totalLayers} 层）：电信号沿 L2 环路与 SM 阵列持续跳动。`;
      }
    } else if (inferencePhase === 'emitting') {
      const remainingToSpawn = pendingOutputTokens.length - outputCount;
      if (remainingToSpawn > 0) {
        const emitLanes = [10, 12, 13, 15];
        const burst = pendingOutputTokens.length > 40 ? 2 : 1;
        for (let i = 0; i < burst && i < remainingToSpawn; i++) {
          const laneY = emitLanes[(nextTick + i) % emitLanes.length];
          allPackets.push({
            id: nextId++,
            kind: 'output',
            x: 43,
            y: laneY,
            dir: 'E',
            energy: 1,
            age: 0,
            ttl: 20,
            trail: [],
          });
          if (cells[laneY]?.[43]) {
            cells[laneY][43].sparkTimer = 3;
            cells[laneY][43].energy = 1;
            cells[laneY][43].lastKind = 'output';
          }
        }
      } else if (
        pendingOutputTokens.length === 0 &&
        outputCount === 0 &&
        (!state.externalStreamActive || state.externalStreamDone)
      ) {
        const cleaned = allPackets.filter((p) => p.kind === 'storage');
        inferencePhase = 'complete';
        lastEventMessage = '输出电信号团已全部解码完成，GPU 权重电荷恢复稳态脉动。';
        const doneState = {
          ...state,
          tick: nextTick,
          stage,
          autoDemo,
          stageTick,
          inferencePhase,
          cells,
          packets: cleaned,
          nextPacketId: nextId,
          pendingInputTokens,
          pendingOutputTokens,
          emittedText,
          currentLayer,
          layerTicks,
          activeSmMask,
          ssdFillPct,
          ramFillPct,
          trainingStep,
          trainingLoss,
          weightOrderPct,
          cudaInstalled,
          modelTrained,
          logs,
          nextLogId,
          lastKeystroke,
          activeKeyCell,
          lastEventMessage,
        };
        return {
          ...doneState,
          stats: computeStats(doneState),
        };
      }
    }
  }

  const finalState = {
    ...state,
    tick: nextTick,
    stage,
    autoDemo,
    stageTick,
    inferencePhase,
    cells,
    packets: allPackets,
    nextPacketId: nextId,
    pendingInputTokens,
    pendingOutputTokens,
    emittedText,
    currentLayer,
    layerTicks,
    activeSmMask,
    ssdFillPct,
    ramFillPct,
    trainingStep,
    trainingLoss,
    weightOrderPct,
    cudaInstalled,
    modelTrained,
    logs,
    nextLogId,
    lastKeystroke,
    activeKeyCell,
    lastEventMessage,
  };

  return {
    ...finalState,
    stats: computeStats(finalState),
  };
}
