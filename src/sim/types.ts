export type AiProfileId = 'dense' | 'reasoner' | 'moe';

export type ViewMode = 'hardware' | 'signal';

export type InferenceSource = 'local' | 'gemini';

export type SignalKind =
  | 'keystroke' // Keyboard -> USB -> CPU -> RAM (Amber)
  | 'network' // NIC -> CPU -> SSD CUDA/PyTorch install (Sky Cyan)
  | 'storage' // SSD / RAM / HBM Weight standing charges (Indigo / AI color)
  | 'compute' // GPU Forward Tensor Core oscillation (Magma Orange)
  | 'gradient' // Backpropagation error gradient reverse flow (Crimson Rose)
  | 'output'; // Inference decoded token pulses (Emerald)

export type LifecycleStage =
  | 'coding' // 1. Typing code on keyboard -> USB -> CPU -> RAM
  | 'installing' // 2. Installing CUDA & PyTorch -> NIC -> CPU -> NVMe SSD floating gates
  | 'loading' // 3. Loading dataset & weights -> SSD -> RAM -> PCIe -> GPU HBM
  | 'forward' // 4. Forward pass on GPU -> HBM + Batch -> SM Tensor Cores -> Loss
  | 'backprop' // 5. Backprop gradients -> Loss -> SM reverse -> HBM weight rewrite
  | 'inference'; // 6. Inference -> User prompt -> PCIe -> GPU resonance -> Output decode

export type InferencePhase =
  | 'idle'
  | 'injecting'
  | 'coupling'
  | 'computing'
  | 'emitting'
  | 'complete';

export type Direction = 'E' | 'W' | 'N' | 'S';

export type HardwareZoneKind =
  | 'pcb'
  | 'keybd'
  | 'nic'
  | 'ssd'
  | 'cpu'
  | 'ram'
  | 'pcie'
  | 'hbm_top'
  | 'hbm_bottom'
  | 'sm_0'
  | 'sm_1'
  | 'sm_2'
  | 'sm_3'
  | 'l2_ring'
  | 'lm_head'
  | 'output_bus';

export interface HardwareZoneRect {
  id: HardwareZoneKind;
  label: string;
  shortLabel: string;
  electronRole: string;
  description: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface KeystrokePhysics {
  char: string;
  codePoint: number;
  hex: string;
  bits: number[]; // 8-bit sequence of 0/1 (first/primary UTF-8 byte)
  byteCount: number;
  highBits: number;
  transitions: number;
  summary: string;
}

export interface ElectronPacket {
  id: number;
  kind: SignalKind;
  x: number;
  y: number;
  dir: Direction;
  energy: number;
  age: number;
  ttl: number;
  routeTarget?: HardwareZoneKind;
  trail: Array<{ x: number; y: number }>;
}

export interface HardwareCell {
  x: number;
  y: number;
  zone: HardwareZoneKind;
  sparkTimer: number;
  energy: number;
  lastKind: SignalKind;
  chargeLevel: number; // Used for RAM capacitors, SSD floating gates, HBM weight order
}

export interface AiProfile {
  id: AiProfileId;
  name: string;
  subtitle: string;
  architecture: string;
  standingClusterDesc: string;
  defaultLayers: number;
  aiColor: string;
  aiBright: string;
  computeColor: string;
  standingCount: number;
}

export interface ElectronStats {
  tick: number;
  activeSignals: number;
  smLoads: [number, number, number, number];
  currentLayer: number;
  totalLayers: number;
  ssdFillPct: number; // 0..100 CUDA/PyTorch/Checkpoint charge stored in NAND floating gates
  ramFillPct: number; // 0..100 DRAM capacitor active charge
  trainingStep: number;
  trainingTotalSteps: number;
  trainingLoss: number;
  weightOrderPct: number; // 0..100 HBM weight structure convergence
}

export interface TerminalLogEntry {
  id: number;
  stage: LifecycleStage;
  text: string;
  tone: 'amber' | 'cyan' | 'orange' | 'rose' | 'emerald' | 'slate';
}

export interface SimulationState {
  width: number;
  height: number;
  profileId: AiProfileId;
  stage: LifecycleStage;
  autoDemo: boolean;
  stageTick: number;
  inferencePhase: InferencePhase;
  tick: number;
  cells: HardwareCell[][];
  packets: ElectronPacket[];
  nextPacketId: number;
  lastKeystroke: KeystrokePhysics | null;
  activeKeyCell: { x: number; y: number; timer: number } | null;
  promptText: string;
  pendingInputTokens: string[];
  pendingOutputTokens: string[];
  emittedText: string;
  totalLayers: number;
  currentLayer: number;
  layerTicks: number;
  stalled: boolean;
  externalStreamActive: boolean;
  externalStreamDone: boolean;
  activeSmMask: [boolean, boolean, boolean, boolean];
  ssdFillPct: number;
  ramFillPct: number;
  trainingStep: number;
  trainingTotalSteps: number;
  trainingLoss: number;
  weightOrderPct: number;
  cudaInstalled: boolean;
  modelTrained: boolean;
  logs: TerminalLogEntry[];
  nextLogId: number;
  stats: ElectronStats;
  lastEventMessage: string;
}
