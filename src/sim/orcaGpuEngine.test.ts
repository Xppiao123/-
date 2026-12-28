import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLocalSimulationResponse } from './aiProfiles';
import {
  completeExternalStream,
  createInitialState,
  encodeKeystrokeElectron,
  injectManualBang,
  injectUserPrompt,
  pushExternalToken,
  selectLifecycleStage,
  stepSimulation,
  switchAiProfile,
  toggleComputeStall,
  triggerKeystroke,
} from './orcaGpuEngine';

test('single keystroke encodes exact UTF-8 8-bit voltage sequence and charges DDR RAM', () => {
  const phys = encodeKeystrokeElectron('A');
  assert.equal(phys.hex, '0x41');
  assert.deepEqual(phys.bits, [0, 1, 0, 0, 0, 0, 0, 1]);
  assert.equal(phys.highBits, 2);

  let state = createInitialState('dense');
  const initialRam = state.ramFillPct;
  state = triggerKeystroke(state, 'p');
  assert.equal(state.lastKeystroke?.char, 'p');
  assert.ok(state.packets.some((p) => p.kind === 'keystroke'));

  for (let i = 0; i < 35; i++) {
    state = stepSimulation(state);
  }
  assert.ok(state.ramFillPct > initialRam);
});

test('installing CUDA and PyTorch streams NIC electrons into NVMe SSD floating gates', () => {
  let state = createInitialState('dense');
  const startSsd = state.ssdFillPct;
  state = selectLifecycleStage(state, 'installing');

  for (let i = 0; i < 55; i++) {
    state = stepSimulation(state);
  }

  assert.ok(state.ssdFillPct > startSsd + 15);
});

test('forward pass transitions into backpropagation gradient flow and reduces loss while ordering HBM weights', () => {
  let state = createInitialState('dense', 3);
  const startLoss = state.trainingLoss;
  const startOrder = state.weightOrderPct;

  state = selectLifecycleStage(state, 'forward');
  let sawBackprop = false;
  let sawGradientPackets = false;

  for (let i = 0; i < 95; i++) {
    state = stepSimulation(state);
    if (state.stage === 'backprop') sawBackprop = true;
    if (state.packets.some((p) => p.kind === 'gradient')) {
      sawGradientPackets = true;
    }
    if (state.trainingStep >= 1) break;
  }

  assert.equal(sawBackprop, true);
  assert.equal(sawGradientPackets, true);
  assert.ok(state.trainingStep >= 1);
  assert.ok(state.trainingLoss < startLoss);
  assert.ok(state.weightOrderPct > startOrder);
});

test('injecting user prompt routes signals through GPU compute and emits exact FIFO decoded text', () => {
  const prompt = '解释从敲键盘到训练完成，电子是如何在电脑和 GPU 里流动的';
  const expected = buildLocalSimulationResponse(prompt, 'dense', 3, 0);
  let state = createInitialState('dense', 3);
  state = injectUserPrompt(state, prompt);
  assert.equal(state.stage, 'inference');
  assert.equal(state.inferencePhase, 'injecting');

  for (let i = 0; i < 320; i++) {
    state = stepSimulation(state);
    if (state.inferencePhase === 'complete') break;
  }

  assert.equal(state.inferencePhase, 'complete');
  assert.equal(state.emittedText, expected);
});

test('compute stall holds GPU inference oscillation until released', () => {
  let state = createInitialState('reasoner', 3);
  state = injectUserPrompt(state, '阻塞测试');
  state = toggleComputeStall(state, true);

  for (let i = 0; i < 70; i++) {
    state = stepSimulation(state);
  }
  assert.equal(state.inferencePhase, 'computing');
  assert.equal(state.emittedText, '');

  state = toggleComputeStall(state, false);
  for (let i = 0; i < 240; i++) {
    state = stepSimulation(state);
    if (state.inferencePhase === 'complete') break;
  }
  assert.equal(state.inferencePhase, 'complete');
  assert.ok(state.emittedText.length > 10);
});

test('manual pulse click, AI profile switch, and external live stream work cleanly', () => {
  const moe = switchAiProfile(createInitialState('dense'), 'moe');
  assert.equal(moe.activeSmMask.filter(Boolean).length, 2);

  const banged = injectManualBang(moe, 28, 8);
  assert.equal(banged.packets.length, moe.packets.length + 4);

  let ext = createInitialState('dense', 2);
  ext = injectUserPrompt(ext, '你好', { externalStream: true });
  for (let i = 0; i < 35; i++) ext = stepSimulation(ext);
  assert.equal(ext.inferencePhase, 'computing');

  ext = pushExternalToken(ext, '电子流已连通。');
  ext = completeExternalStream(ext);
  for (let i = 0; i < 80; i++) {
    ext = stepSimulation(ext);
    if (ext.inferencePhase === 'complete') break;
  }
  assert.equal(ext.inferencePhase, 'complete');
  assert.equal(ext.emittedText, '电子流已连通。');
});
