import type {
  AiProfile,
  AiProfileId,
  HardwareZoneRect,
  LifecycleStage,
} from './types';

export const GRID_WIDTH = 50;
export const GRID_HEIGHT = 26;

export const HARDWARE_ZONES: HardwareZoneRect[] = [
  // Host System (Left)
  {
    id: 'keybd',
    label: '物理键盘矩阵',
    shortLabel: 'KEYBD',
    electronRole: '触点闭合 → 5V 阶跃脉冲',
    description:
      '每按下一个字符，轴体开关改变扫描矩阵电位，生成 8-bit 扫描码经 USB 差分线送出。',
    x: 1,
    y: 2,
    w: 6,
    h: 7,
  },
  {
    id: 'nic',
    label: '网卡 PHY 接口',
    shortLabel: 'NIC',
    electronRole: '光/电调制解调 → DMA 报文',
    description:
      '安装 CUDA 与 PyTorch 时，远端镜像仓库的二进制数据包经物理网卡转换为高速电脉冲流。',
    x: 1,
    y: 10,
    w: 6,
    h: 6,
  },
  {
    id: 'ssd',
    label: 'NVMe 闪存 (浮栅晶体管)',
    shortLabel: 'NVMe SSD',
    electronRole: '高压量子隧穿 → 锁存电子',
    description:
      '保存代码、安装 CUDA/PyTorch 库与训练 Checkpoint 时，电子被注入浮栅层长期锁存。',
    x: 1,
    y: 17,
    w: 6,
    h: 7,
  },
  {
    id: 'cpu',
    label: '主机 CPU 核心',
    shortLabel: 'CPU',
    electronRole: 'IRQ 中断响应 / 指令译码',
    description:
      '响应键盘中断、解压 CUDA/PyTorch 轮子、调度 Python 进程与 DataLoader 批处理。',
    x: 9,
    y: 2,
    w: 8,
    h: 10,
  },
  {
    id: 'ram',
    label: 'DDR 内存电容阵列',
    shortLabel: 'DDR RAM',
    electronRole: '微小电容充放电表示 1/0',
    description:
      '保存实时敲入的代码字符、Python 解释器状态与待送入显卡的训练样本 Batch。',
    x: 9,
    y: 14,
    w: 8,
    h: 10,
  },
  // High-Speed Interconnect
  {
    id: 'pcie',
    label: 'PCIe Gen5 高速通道',
    shortLabel: 'PCIe',
    electronRole: '差分串行电子洪流',
    description:
      '连接主机内存与 GPU 的 16 条高速通道，将代码指令、训练 Batch 与用户输入送入显卡。',
    x: 19,
    y: 8,
    w: 4,
    h: 10,
  },
  // GPU Silicon Die (Right)
  {
    id: 'hbm_top',
    label: 'GPU HBM3 显存块 A',
    shortLabel: 'HBM-A',
    electronRole: '权重电荷云 / KV 缓存',
    description:
      '存放神经网络上层权重参数。反向传播时梯度电子流直接改写这里的电荷排列密度。',
    x: 24,
    y: 2,
    w: 17,
    h: 3,
  },
  {
    id: 'hbm_bottom',
    label: 'GPU HBM3 显存块 B',
    shortLabel: 'HBM-B',
    electronRole: '下层权重与优化器状态',
    description:
      '存放下层权重与 Adam 一阶/二阶动量电荷，在每次训练 Step 后完成电荷更新。',
    x: 24,
    y: 21,
    w: 17,
    h: 3,
  },
  {
    id: 'sm_0',
    label: 'SM-0 张量核心 (Q/K 注意力)',
    shortLabel: 'SM-0',
    electronRole: '并行矩阵乘加 GEMM',
    description:
      '执行 Query/Key 矩阵运算；训练时接收前向特征并在反向传播时回传注意力梯度。',
    x: 25,
    y: 6,
    w: 7,
    h: 5,
  },
  {
    id: 'sm_1',
    label: 'SM-1 张量核心 (V/MLP 前馈)',
    shortLabel: 'SM-1',
    electronRole: '高维线性变换脉动波',
    description:
      '执行高维 MLP 乘加运算，算力密集期间电子在核心阵列内高频往返共振。',
    x: 33,
    y: 6,
    w: 7,
    h: 5,
  },
  {
    id: 'sm_2',
    label: 'SM-2 张量核心 (残差与归一化)',
    shortLabel: 'SM-2',
    electronRole: '残差叠加与 LayerNorm',
    description:
      '在各层计算之间维持梯度稳定，避免反向传播电子流在深层网络中衰减消失。',
    x: 25,
    y: 15,
    w: 7,
    h: 5,
  },
  {
    id: 'sm_3',
    label: 'SM-3 张量核心 (激活与汇聚)',
    shortLabel: 'SM-3',
    electronRole: '非线性激活 / 专家门控',
    description:
      '执行 GeLU/SwiGLU 非线性激活与多核心结果汇总，决定下一层或输出门控电位。',
    x: 33,
    y: 15,
    w: 7,
    h: 5,
  },
  {
    id: 'l2_ring',
    label: 'GPU L2 缓存环形总线',
    shortLabel: 'L2 RING',
    electronRole: '双向环形片上互联',
    description:
      '前向运算时电子顺时针高速周转；反向传播时品红梯度电子流逆向冲回各 SM 与 HBM。',
    x: 24,
    y: 12,
    w: 17,
    h: 2,
  },
  {
    id: 'lm_head',
    label: 'Loss 计算 / Softmax 采样门',
    shortLabel: 'HEAD',
    electronRole: '误差比对 / Token 采样',
    description:
      '训练阶段比对目标标签并激发出反向梯度电子；推理阶段收敛采样并放行输出 Token。',
    x: 42,
    y: 8,
    w: 4,
    h: 10,
  },
  {
    id: 'output_bus',
    label: '输出解码总线',
    shortLabel: 'OUT',
    electronRole: 'Token 逐字回传显示',
    description:
      '将收敛后的翠绿输出电信号流经显示链路逐字符解码为人眼可见的回答文本。',
    x: 47,
    y: 8,
    w: 2,
    h: 10,
  },
];

export const LIFECYCLE_STAGES: Array<{
  id: LifecycleStage;
  step: string;
  title: string;
  shortDesc: string;
}> = [
  {
    id: 'coding',
    step: '01',
    title: '敲击键盘写码',
    shortDesc: '键盘触点 → USB → CPU → RAM 电容',
  },
  {
    id: 'installing',
    step: '02',
    title: '安装 CUDA / PyTorch',
    shortDesc: '网卡收包 → CPU 解压 → SSD 浮栅锁存',
  },
  {
    id: 'loading',
    step: '03',
    title: '加载数据与权重',
    shortDesc: 'SSD → RAM → PCIe → GPU HBM',
  },
  {
    id: 'forward',
    step: '04',
    title: '前向矩阵运算',
    shortDesc: 'HBM + Batch → SM 振荡 → Loss',
  },
  {
    id: 'backprop',
    step: '05',
    title: '反向梯度改写权重',
    shortDesc: 'Loss 逆流 → SM 求导 → 重写 HBM 电荷',
  },
  {
    id: 'inference',
    step: '06',
    title: '推理对话输出',
    shortDesc: '提问电信号 → GPU 共振 → 翠绿解码',
  },
];

export const AI_PROFILES: Record<AiProfileId, AiProfile> = {
  dense: {
    id: 'dense',
    name: '紧凑核 · Dense-7B',
    subtitle: '青蓝全核稳态 · 低延迟直通',
    architecture: '稠密全激活 4-SM 架构',
    standingClusterDesc: '稳定均匀的青色电荷云，全部 4 组 SM 同步脉动。',
    defaultLayers: 5,
    aiColor: '#38BDF8',
    aiBright: '#BAE6FD',
    computeColor: '#FB923C',
    standingCount: 16,
  },
  reasoner: {
    id: 'reasoner',
    name: '深思阵列 · Reasoner-70B',
    subtitle: '深靛高密共振 · 多层循环推演',
    architecture: '长链推理深度循环架构',
    standingClusterDesc: '高密度靛蓝共振电荷云，在 L2 环路与张量核间高频往返。',
    defaultLayers: 9,
    aiColor: '#818CF8',
    aiBright: '#E0E7FF',
    computeColor: '#F43F5E',
    standingCount: 20,
  },
  moe: {
    id: 'moe',
    name: '星群路由 · MoE-8x22B',
    subtitle: '稀疏专家跳变 · 动态激活 2/4 SM',
    architecture: '稀疏混合专家门控架构',
    standingClusterDesc: '按路由门控动态切换亮起 2/4 组 SM 象限。',
    defaultLayers: 6,
    aiColor: '#2DD4BF',
    aiBright: '#CCFBF1',
    computeColor: '#F59E0B',
    standingCount: 18,
  },
};

export const PRESET_PROMPTS: Array<{
  label: string;
  prompt: string;
  stage?: LifecycleStage;
}> = [
  {
    label: '敲入训练代码',
    prompt: 'loss = model(x); loss.backward(); opt.step()',
    stage: 'coding',
  },
  {
    label: '安装 CUDA/PyTorch',
    prompt: 'pip install torch --index-url cu124',
    stage: 'installing',
  },
  {
    label: '推理：GPU 为何振荡',
    prompt: '解释从敲键盘到训练完成，电子是如何在电脑和 GPU 里流动的',
    stage: 'inference',
  },
];

export function buildLocalSimulationResponse(
  prompt: string,
  profileId: AiProfileId,
  layers: number,
  trainingStep: number
): string {
  const clean = prompt.trim();
  const profile = AI_PROFILES[profileId];
  const trainNote =
    trainingStep > 0
      ? `经 ${trainingStep} 步反向传播调优`
      : '使用预置稳态权重';

  if (clean.includes('电子') || clean.includes('键盘') || clean.includes('训练')) {
    return `【${profile.name} · ${trainNote} · ${layers}层收敛】\n你敲下的每个字符先在键盘矩阵触发 8-bit 电位翻转，经 USB 与 CPU 写入内存电容；安装 CUDA/PyTorch 时，海量电子被高压隧穿锁进 SSD 浮栅；训练时数据与权重涌入 GPU HBM，前向振荡算误差、反向品红梯度逆流改写权重电荷；此刻你的提问电信号正是在这团被塑形后的电荷云中完成 ${layers} 层共振，最终凝成翠绿回答。`;
  }

  if (clean.includes('诗') || clean.includes('poem')) {
    return `【${profile.name} · ${layers}层收敛】\n指尖按下轴体的一瞬，八位高低电平唤醒中断；\n浮栅锁住千万行算子，梯度逆流雕塑显存电荷；\n最终一团翠绿脉冲跃出金手指，回答你的提问。`;
  }

  const excerpt = clean.length > 20 ? `${clean.slice(0, 20)}…` : clean;
  return `【${profile.name} · ${trainNote} · ${layers}层收敛】\n「${excerpt}」的按键电脉冲已从键盘经 CPU 与 PCIe 注入显卡，在 ${profile.architecture} 中完成 ${layers} 层矩阵乘加与注意力耦合，最终于采样门收敛并逐字解码输出。`;
}
