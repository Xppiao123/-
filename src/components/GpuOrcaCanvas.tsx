import React, { useEffect, useRef, useState } from 'react';
import {
  AI_PROFILES,
  GRID_HEIGHT,
  GRID_WIDTH,
  HARDWARE_ZONES,
} from '../sim/aiProfiles';
import type {
  HardwareZoneRect,
  SignalKind,
  SimulationState,
  ViewMode,
} from '../sim/types';

interface GpuOrcaCanvasProps {
  simState: SimulationState;
  viewMode: ViewMode;
  selectedCell: { x: number; y: number } | null;
  onSelectCell: (pos: { x: number; y: number } | null) => void;
  onCellClick: (x: number, y: number) => void;
}

const CELL_PX = 20;
const CANVAS_W = GRID_WIDTH * CELL_PX; // 1000
const CANVAS_H = GRID_HEIGHT * CELL_PX; // 520

function getSignalColors(
  kind: SignalKind,
  aiColor: string,
  aiBright: string,
  computeColor: string
): { core: string; highlight: string; trail: string } {
  switch (kind) {
    case 'keystroke':
      return {
        core: '#F59E0B',
        highlight: '#FEF08A',
        trail: 'rgba(245, 158, 11, 0.36)',
      };
    case 'network':
      return {
        core: '#38BDF8',
        highlight: '#E0F2FE',
        trail: 'rgba(56, 189, 248, 0.35)',
      };
    case 'compute':
      return {
        core: computeColor,
        highlight: '#FFEDD5',
        trail:
          computeColor === '#F43F5E'
            ? 'rgba(244, 63, 94, 0.36)'
            : 'rgba(251, 146, 60, 0.38)',
      };
    case 'gradient':
      return {
        core: '#F43F5E',
        highlight: '#FFE4E6',
        trail: 'rgba(244, 63, 94, 0.4)',
      };
    case 'output':
      return {
        core: '#10B981',
        highlight: '#A7F3D0',
        trail: 'rgba(16, 185, 129, 0.38)',
      };
    case 'storage':
    default:
      return {
        core: aiColor,
        highlight: aiBright,
        trail: 'rgba(129, 140, 248, 0.28)',
      };
  }
}

function drawPixelRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill?: string,
  stroke?: string,
  lineWidth = 2
) {
  const rx = Math.floor(x);
  const ry = Math.floor(y);
  const rw = Math.floor(w);
  const rh = Math.floor(h);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fillRect(rx, ry, rw, rh);
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.strokeRect(rx + 1, ry + 1, rw - 2, rh - 2);
  }
}

function drawHardwareSubstrate(
  ctx: CanvasRenderingContext2D,
  state: SimulationState,
  viewMode: ViewMode
) {
  const profile = AI_PROFILES[state.profileId];
  const isSignalFocus = viewMode === 'signal';

  // 1. Base motherboard & GPU backplane
  ctx.fillStyle = isSignalFocus ? '#080B11' : '#0D121A';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // Host Motherboard perimeter (left) & GPU Card perimeter (right)
  drawPixelRect(
    ctx,
    6,
    6,
    18 * CELL_PX - 4,
    CANVAS_H - 12,
    isSignalFocus ? '#0A0E15' : '#101620',
    isSignalFocus ? '#1B2535' : '#253245',
    2
  );

  drawPixelRect(
    ctx,
    23 * CELL_PX,
    6,
    26 * CELL_PX + 10,
    CANVAS_H - 12,
    isSignalFocus ? '#0A0E16' : '#111822',
    isSignalFocus ? '#1E2A3C' : '#2A384D',
    2
  );

  // Section micro-titles at very top edge
  ctx.font = '700 9px "Silkscreen", "IBM Plex Mono", monospace';
  ctx.fillStyle = isSignalFocus ? '#4B5B70' : '#6F849E';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('HOST MOTHERBOARD', 16, 12);
  ctx.fillText('GPU SILICON DIE', 23 * CELL_PX + 12, 12);

  // Copper bus traces
  ctx.fillStyle = isSignalFocus ? '#141D2A' : '#1C2738';
  // USB trace: KEYBD -> CPU
  ctx.fillRect(7 * CELL_PX, 5 * CELL_PX + 8, 2 * CELL_PX, 4);
  ctx.fillRect(7 * CELL_PX, 7 * CELL_PX + 8, 2 * CELL_PX, 4);
  // NIC -> CPU trace
  ctx.fillRect(7 * CELL_PX, 11 * CELL_PX + 8, 2 * CELL_PX, 4);
  // NVMe -> RAM / CPU trace
  ctx.fillRect(7 * CELL_PX, 19 * CELL_PX + 8, 2 * CELL_PX, 4);
  ctx.fillRect(7 * CELL_PX, 21 * CELL_PX + 8, 2 * CELL_PX, 4);
  // CPU <-> RAM vertical memory channels
  for (const cx of [11, 13, 15]) {
    ctx.fillRect(cx * CELL_PX + 8, 12 * CELL_PX, 4, 2 * CELL_PX);
  }
  // Host RAM/CPU -> PCIe -> GPU traces
  for (const ly of [9, 11, 13, 15, 16]) {
    ctx.fillRect(17 * CELL_PX, ly * CELL_PX + 8, 7 * CELL_PX, 4);
  }
  // GPU HBM <-> SM vertical vias
  for (const vx of [26, 30, 34, 38]) {
    ctx.fillRect(vx * CELL_PX + 8, 5 * CELL_PX, 4, 1 * CELL_PX);
    ctx.fillRect(vx * CELL_PX + 8, 20 * CELL_PX, 4, 1 * CELL_PX);
  }
  // GPU SM -> HEAD -> OUT bus traces
  for (const ly of [10, 12, 13, 15]) {
    ctx.fillRect(40 * CELL_PX, ly * CELL_PX + 8, 7 * CELL_PX, 4);
  }

  // Right-edge Output display pins
  const outHot = state.inferencePhase === 'emitting';
  for (let y = 9; y <= 16; y++) {
    const py = y * CELL_PX + 5;
    ctx.fillStyle =
      outHot && y % 2 === state.tick % 2
        ? '#34D399'
        : isSignalFocus
          ? '#16362E'
          : '#235347';
    ctx.fillRect(CANVAS_W - 18, py, 12, 8);
  }

  for (const zone of HARDWARE_ZONES) {
    drawHardwareZone(ctx, zone, state, viewMode, profile.aiColor);
  }
}

function drawHardwareZone(
  ctx: CanvasRenderingContext2D,
  zone: HardwareZoneRect,
  state: SimulationState,
  viewMode: ViewMode,
  aiColor: string
) {
  const x = zone.x * CELL_PX;
  const y = zone.y * CELL_PX;
  const w = zone.w * CELL_PX;
  const h = zone.h * CELL_PX;
  const isSignalFocus = viewMode === 'signal';

  const smMatch = zone.id.match(/^sm_(\d)$/);
  const smIdx = smMatch ? Number(smMatch[1]) : -1;
  const isActiveSm = smIdx >= 0 ? state.activeSmMask[smIdx] : true;
  const smLoad = smIdx >= 0 ? state.stats.smLoads[smIdx] : 0;

  let fill = isSignalFocus ? '#0B1018' : '#141C28';
  let border = isSignalFocus ? '#1C2838' : '#2C3B50';
  let labelColor = isSignalFocus ? '#64748B' : '#94A3B8';

  if (zone.id === 'keybd') {
    const hot = state.stage === 'coding' || Boolean(state.activeKeyCell);
    fill = hot ? '#1E1912' : fill;
    border = hot ? '#B45309' : border;
    labelColor = hot ? '#FCD34D' : labelColor;
  } else if (zone.id === 'nic') {
    const hot = state.stage === 'installing';
    fill = hot ? '#101D2A' : fill;
    border = hot ? '#0284C7' : border;
    labelColor = hot ? '#7DD3FC' : labelColor;
  } else if (zone.id === 'ssd') {
    const hot = state.stage === 'installing' || state.stage === 'loading';
    fill = hot ? '#151829' : fill;
    border = hot ? '#6366F1' : border;
    labelColor = hot ? '#C7D2FE' : labelColor;
  } else if (zone.id === 'cpu') {
    const hot =
      state.stage === 'coding' ||
      state.stage === 'installing' ||
      state.stage === 'loading';
    fill = hot ? '#181E2B' : fill;
    border = hot ? '#475569' : border;
    labelColor = hot ? '#E2E8F0' : labelColor;
  } else if (zone.id === 'ram') {
    fill = isSignalFocus ? '#0B111A' : '#131B26';
    border = state.stage === 'coding' || state.stage === 'loading' ? '#3B82F6' : border;
    labelColor = '#93C5FD';
  } else if (zone.id === 'pcie') {
    const hot =
      state.stage === 'loading' ||
      state.stage === 'forward' ||
      state.inferencePhase === 'injecting';
    fill = hot ? '#1D1812' : fill;
    border = hot ? '#B45309' : border;
    labelColor = hot ? '#FCD34D' : labelColor;
  } else if (zone.id === 'hbm_top' || zone.id === 'hbm_bottom') {
    const backpropHot = state.stage === 'backprop';
    fill = backpropHot ? '#21131D' : isSignalFocus ? '#0A111A' : '#111A26';
    border = backpropHot ? '#BE123C' : '#2B425C';
    labelColor = backpropHot ? '#FDA4AF' : '#7DD3FC';
  } else if (zone.id === 'l2_ring') {
    const isBackprop = state.stage === 'backprop';
    const isCompute =
      state.stage === 'forward' ||
      state.inferencePhase === 'computing' ||
      state.stalled;
    fill = isBackprop ? '#24121B' : isCompute ? '#1D171E' : fill;
    border = isBackprop ? '#E11D48' : isCompute ? '#C2410C' : border;
    labelColor = isBackprop ? '#FDA4AF' : isCompute ? '#FDBA74' : labelColor;
  } else if (smIdx >= 0) {
    const isBackprop = state.stage === 'backprop';
    const isCompute =
      state.stage === 'forward' ||
      state.inferencePhase === 'computing' ||
      state.inferencePhase === 'coupling';
    if (!isActiveSm) {
      fill = '#0A0E15';
      border = '#18202D';
      labelColor = '#435266';
    } else if (isBackprop) {
      fill = '#21121A';
      border = '#BE123C';
      labelColor = '#FDA4AF';
    } else if (isCompute) {
      fill = '#1B1720';
      border = '#9A3412';
      labelColor = '#FDBA74';
    } else {
      fill = isSignalFocus ? '#0C131E' : '#131D2B';
      border = isSignalFocus ? '#1E3148' : '#2E4766';
      labelColor = '#BAE6FD';
    }
  } else if (zone.id === 'lm_head' || zone.id === 'output_bus') {
    const isBackprop = state.stage === 'backprop' && zone.id === 'lm_head';
    const isEmit = state.inferencePhase === 'emitting';
    fill = isBackprop ? '#26121C' : isEmit ? '#0F231E' : fill;
    border = isBackprop ? '#F43F5E' : isEmit ? '#059669' : border;
    labelColor = isBackprop ? '#FDA4AF' : isEmit ? '#6EE7B7' : labelColor;
  }

  drawPixelRect(ctx, x + 1, y + 1, w - 2, h - 2, fill, border, 2);

  // Hardware-specific crisp pixel artwork inside each component!
  if (zone.id === 'keybd' && !isSignalFocus) {
    // 4x4 physical keycap grid
    for (let ky = 0; ky < 4; ky++) {
      for (let kx = 0; kx < 4; kx++) {
        const cellX = zone.x + 1 + kx;
        const cellY = zone.y + 2 + ky;
        const pressed =
          state.activeKeyCell &&
          state.activeKeyCell.x === cellX &&
          state.activeKeyCell.y === cellY;
        const px = cellX * CELL_PX + 2;
        const py = cellY * CELL_PX + 2;
        ctx.fillStyle = pressed ? '#F59E0B' : '#1E293B';
        ctx.fillRect(px, py, 16, 14);
        ctx.fillStyle = pressed ? '#FEF08A' : '#334155';
        ctx.fillRect(px + 2, py + 2, 12, 8);
      }
    }
  } else if (zone.id === 'nic' && !isSignalFocus) {
    // Ethernet transceiver lanes + link LEDs
    for (let row = 0; row < 3; row++) {
      const py = y + 24 + row * 24;
      ctx.fillStyle = '#1B283A';
      ctx.fillRect(x + 10, py, w - 20, 12);
      const activeLed =
        state.stage === 'installing' && (state.tick + row) % 2 === 0;
      ctx.fillStyle = activeLed ? '#38BDF8' : '#263B52';
      ctx.fillRect(x + 14, py + 4, 8, 4);
      ctx.fillRect(x + 28, py + 4, w - 44, 4);
    }
  } else if (zone.id === 'ssd') {
    // NVMe Floating-Gate NAND charge blocks (fill up as CUDA/PyTorch & checkpoints save!)
    const totalBlocks = 16;
    const filledBlocks = Math.round((state.ssdFillPct / 100) * totalBlocks);
    let idx = 0;
    for (let ry = 0; ry < 4; ry++) {
      for (let rx = 0; rx < 4; rx++) {
        const bx = x + 12 + rx * 24;
        const by = y + 26 + ry * 24;
        const charged = idx < filledBlocks;
        ctx.fillStyle = charged
          ? state.stage === 'installing'
            ? '#38BDF8'
            : '#818CF8'
          : '#161F2D';
        ctx.fillRect(bx, by, 18, 16);
        if (charged) {
          ctx.fillStyle = '#E0E7FF';
          ctx.fillRect(bx + 3, by + 3, 5, 4);
        }
        idx++;
      }
    }
  } else if (zone.id === 'cpu' && !isSignalFocus) {
    // 4 CPU ALU sub-cores inside IHS package
    for (let cy = 0; cy < 2; cy++) {
      for (let cx = 0; cx < 2; cx++) {
        const bx = x + 16 + cx * 68;
        const by = y + 28 + cy * 74;
        drawPixelRect(ctx, bx, by, 58, 60, '#1A2332', '#33445C', 2);
        ctx.fillStyle = '#263549';
        ctx.fillRect(bx + 10, by + 12, 38, 8);
        ctx.fillRect(bx + 10, by + 26, 26, 8);
        ctx.fillRect(bx + 10, by + 40, 38, 8);
      }
    }
  } else if (zone.id === 'ram') {
    // DRAM Capacitor array: visibly charges pixel cells as code & data fill RAM
    const cols = 6;
    const rows = 6;
    const total = cols * rows;
    const lit = Math.round((state.ramFillPct / 100) * total);
    let idx = 0;
    for (let ry = 0; ry < rows; ry++) {
      for (let rx = 0; rx < cols; rx++) {
        const bx = x + 14 + rx * 22;
        const by = y + 28 + ry * 25;
        const cell = state.cells[zone.y + 1 + ry]?.[zone.x + 1 + rx];
        const hot = idx < lit || (cell && cell.chargeLevel > 0.3);
        ctx.fillStyle = hot
          ? state.stage === 'coding'
            ? 'rgba(245, 158, 11, 0.55)'
            : 'rgba(56, 189, 248, 0.45)'
          : '#161F2C';
        ctx.fillRect(bx, by, 14, 16);
        if (hot) {
          ctx.fillStyle = state.stage === 'coding' ? '#FDE68A' : '#BAE6FD';
          ctx.fillRect(bx + 4, by + 4, 6, 4);
        }
        idx++;
      }
    }
  } else if (zone.id === 'pcie') {
    // PCIe Gen5 x16 stepped gold fingers & differential lanes visible inside the PCIe bridge
    const pcieHot =
      state.stage === 'loading' ||
      state.stage === 'forward' ||
      state.inferencePhase === 'injecting';
    for (let row = 0; row < 8; row++) {
      const py = y + 26 + row * 20;
      const laneLit = pcieHot && (row + state.tick) % 2 === 0;
      // Left gold finger pad
      ctx.fillStyle = laneLit
        ? '#FBBF24'
        : isSignalFocus
          ? '#5C4018'
          : '#B47B2B';
      ctx.fillRect(x + 8, py, 16, 10);
      ctx.fillStyle = laneLit ? '#FEF08A' : '#E0AF57';
      ctx.fillRect(x + 10, py + 2, 6, 4);
      // Differential trace across the slot
      ctx.fillStyle = laneLit ? '#F59E0B' : '#2E3A4B';
      ctx.fillRect(x + 26, py + 3, w - 52, 4);
      // Right gold finger pad
      ctx.fillStyle = laneLit
        ? '#FBBF24'
        : isSignalFocus
          ? '#5C4018'
          : '#B47B2B';
      ctx.fillRect(x + w - 24, py, 16, 10);
      ctx.fillStyle = laneLit ? '#FEF08A' : '#E0AF57';
      ctx.fillRect(x + w - 16, py + 2, 6, 4);
    }
  } else if (zone.id === 'hbm_top' || zone.id === 'hbm_bottom') {
    // HBM3 Weight Memory columns: visibly evolve from noisy scattered speckles to ordered bands!
    const order = state.weightOrderPct / 100;
    for (let col = 0; col < 15; col++) {
      const sx = x + 12 + col * 21;
      const noise = ((col * 17 + (zone.id === 'hbm_top' ? 3 : 11)) % 7) / 7;
      const barRatio = Math.min(1, order * 0.85 + (1 - order) * noise);
      const barH = Math.max(4, Math.round(barRatio * (h - 24)));
      ctx.fillStyle =
        state.stage === 'backprop'
          ? 'rgba(244, 63, 94, 0.45)'
          : order > 0.6
            ? 'rgba(56, 189, 248, 0.38)'
            : 'rgba(129, 140, 248, 0.22)';
      ctx.fillRect(sx, y + h - 6 - barH, 12, barH);
    }
  } else if (zone.id === 'l2_ring') {
    // Animated chevrons: reverse direction & turn crimson during Backpropagation!
    const isBackprop = state.stage === 'backprop';
    const offset = (state.tick * 4) % 24;
    ctx.fillStyle = isBackprop
      ? 'rgba(244, 63, 94, 0.55)'
      : state.stage === 'forward' ||
          state.inferencePhase === 'computing' ||
          state.stalled
        ? 'rgba(251, 146, 60, 0.4)'
        : 'rgba(56, 189, 248, 0.24)';

    if (isBackprop) {
      // Both tracks flow Westward (backprop reverse gradient wave)
      for (let cx = x + w - 14 - offset; cx > x + 10; cx -= 24) {
        ctx.fillRect(cx, y + 7, 6, 2);
        ctx.fillRect(cx, y + 5, 2, 6);
        ctx.fillRect(cx, y + h - 9, 6, 2);
        ctx.fillRect(cx, y + h - 11, 2, 6);
      }
    } else {
      for (let cx = x + 10 + offset; cx < x + w - 12; cx += 24) {
        ctx.fillRect(cx, y + 7, 6, 2);
        ctx.fillRect(cx + 4, y + 5, 2, 6);
      }
      for (let cx = x + w - 14 - offset; cx > x + 10; cx -= 24) {
        ctx.fillRect(cx, y + h - 9, 6, 2);
        ctx.fillRect(cx, y + h - 11, 2, 6);
      }
    }
  } else if (smIdx >= 0) {
    if (isActiveSm) {
      if (!isSignalFocus) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
        for (let gx = 1; gx < zone.w - 1; gx += 2) {
          for (let gy = 1; gy < zone.h - 1; gy += 2) {
            ctx.fillRect(
              x + gx * CELL_PX + 2,
              y + gy * CELL_PX + 2,
              CELL_PX * 2 - 4,
              CELL_PX * 2 - 4
            );
          }
        }
      }
      const barW = 42;
      const barX = x + w - barW - 6;
      const barY = y + 5;
      ctx.fillStyle = '#0B1017';
      ctx.fillRect(barX, barY, barW, 6);
      const fillW = Math.max(2, Math.round((smLoad / 100) * (barW - 2)));
      ctx.fillStyle =
        state.stage === 'backprop'
          ? '#F43F5E'
          : smLoad > 65
            ? '#FB923C'
            : aiColor;
      ctx.fillRect(barX + 1, barY + 1, fillW, 4);
    } else {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
      for (let hx = x + 6; hx < x + w - 6; hx += 8) {
        ctx.fillRect(hx, y + 18, 2, h - 24);
      }
    }
  }

  // Silkscreen zone labels
  ctx.font = '700 9px "Silkscreen", "IBM Plex Mono", monospace';
  if (zone.id === 'l2_ring') {
    const plateW = 62;
    const plateH = 12;
    const plateX = Math.floor(x + w / 2 - plateW / 2);
    const plateY = Math.floor(y + h / 2 - plateH / 2);
    ctx.fillStyle = isSignalFocus ? '#080B11' : '#0D121A';
    ctx.fillRect(plateX, plateY, plateW, plateH);
    ctx.fillStyle = labelColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      state.stage === 'backprop' ? 'GRADIENT' : zone.shortLabel,
      x + w / 2,
      y + h / 2 + 0.5
    );
  } else {
    ctx.fillStyle = labelColor;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(zone.shortLabel, x + 6, y + 4);
  }
}

function drawElectronClusters(
  ctx: CanvasRenderingContext2D,
  state: SimulationState,
  viewMode: ViewMode,
  hoverCell: { x: number; y: number } | null,
  selectedCell: { x: number; y: number } | null
) {
  const profile = AI_PROFILES[state.profileId];
  const isSignalFocus = viewMode === 'signal';

  // 1. Cell energy & crisp pixel discharge spark crosses
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const cell = state.cells[y][x];
      const px = x * CELL_PX;
      const py = y * CELL_PX;
      const colors = getSignalColors(
        cell.lastKind,
        profile.aiColor,
        profile.aiBright,
        profile.computeColor
      );

      if (cell.energy > 0.24) {
        ctx.fillStyle = colors.trail;
        const pad = cell.energy > 0.65 ? 2 : 4;
        ctx.fillRect(px + pad, py + pad, CELL_PX - pad * 2, CELL_PX - pad * 2);
      }

      if (cell.sparkTimer > 0) {
        ctx.fillStyle = colors.core;
        ctx.fillRect(px + 4, py + 4, CELL_PX - 8, CELL_PX - 8);
        ctx.fillStyle = colors.highlight;
        ctx.fillRect(px + 8, py + 2, 4, CELL_PX - 4);
        ctx.fillRect(px + 2, py + 8, CELL_PX - 4, 4);
      }
    }
  }

  // 2. Stepped orthogonal pixel spark bridges unifying nearby electrons into "一团电信号"
  for (let i = 0; i < state.packets.length; i++) {
    const a = state.packets[i];
    for (let j = i + 1; j < state.packets.length; j++) {
      const b = state.packets[j];
      if (a.kind !== b.kind) continue;
      const dist = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
      if (dist >= 2 && dist <= 3) {
        const colors = getSignalColors(
          a.kind,
          profile.aiColor,
          profile.aiBright,
          profile.computeColor
        );
        ctx.fillStyle = isSignalFocus ? colors.core : colors.trail;
        const ax = a.x * CELL_PX + 9;
        const ay = a.y * CELL_PX + 9;
        const bx = b.x * CELL_PX + 9;
        const by = b.y * CELL_PX + 9;
        const minX = Math.min(ax, bx);
        const maxX = Math.max(ax, bx);
        for (let sx = minX; sx <= maxX; sx += 4) {
          ctx.fillRect(sx, ay, 2, 2);
        }
        const minY = Math.min(ay, by);
        const maxY = Math.max(ay, by);
        for (let sy = minY; sy <= maxY; sy += 4) {
          ctx.fillRect(bx, sy, 2, 2);
        }
      }
    }
  }

  // 3. Pixel-art electron packets & 4-step afterimage trails
  for (const packet of state.packets) {
    const colors = getSignalColors(
      packet.kind,
      profile.aiColor,
      profile.aiBright,
      profile.computeColor
    );

    packet.trail.forEach((pt, idx) => {
      const tx = pt.x * CELL_PX;
      const ty = pt.y * CELL_PX;
      const inset = 4 + idx * 2;
      const size = Math.max(4, CELL_PX - inset * 2);
      ctx.fillStyle = colors.trail;
      ctx.fillRect(tx + inset, ty + inset, size, size);
    });

    const px = packet.x * CELL_PX;
    const py = packet.y * CELL_PX;
    const margin = packet.kind === 'storage' ? 4 : 3;
    const size = CELL_PX - margin * 2;

    ctx.fillStyle = colors.highlight;
    ctx.fillRect(px + margin, py + margin, size, size);
    ctx.fillStyle = colors.core;
    ctx.fillRect(px + margin + 2, py + margin + 2, size - 4, size - 4);
    ctx.fillStyle = colors.highlight;
    ctx.fillRect(px + 8, py + 8, 4, 4);
  }

  // 4. Pixel selection & hover reticle
  const drawReticle = (
    pos: { x: number; y: number },
    color: string,
    thickness: number
  ) => {
    const rx = pos.x * CELL_PX;
    const ry = pos.y * CELL_PX;
    ctx.fillStyle = color;
    const arm = 6;
    ctx.fillRect(rx, ry, arm, thickness);
    ctx.fillRect(rx, ry, thickness, arm);
    ctx.fillRect(rx + CELL_PX - arm, ry, arm, thickness);
    ctx.fillRect(rx + CELL_PX - thickness, ry, thickness, arm);
    ctx.fillRect(rx, ry + CELL_PX - thickness, arm, thickness);
    ctx.fillRect(rx, ry + CELL_PX - arm, thickness, arm);
    ctx.fillRect(rx + CELL_PX - arm, ry + CELL_PX - thickness, arm, thickness);
    ctx.fillRect(rx + CELL_PX - thickness, ry + CELL_PX - arm, thickness, arm);
  };

  if (selectedCell) {
    drawReticle(selectedCell, '#FDE047', 2);
  }
  if (
    hoverCell &&
    (!selectedCell ||
      hoverCell.x !== selectedCell.x ||
      hoverCell.y !== selectedCell.y)
  ) {
    drawReticle(hoverCell, 'rgba(226, 232, 240, 0.75)', 2);
  }
}

export const GpuOrcaCanvas: React.FC<GpuOrcaCanvasProps> = ({
  simState,
  viewMode,
  selectedCell,
  onSelectCell,
  onCellClick,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoverCell, setHoverCell] = useState<{ x: number; y: number } | null>(
    null
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.imageSmoothingEnabled = false;
    drawHardwareSubstrate(ctx, simState, viewMode);
    drawElectronClusters(ctx, simState, viewMode, hoverCell, selectedCell);
  }, [simState, viewMode, hoverCell, selectedCell]);

  const toGridCoords = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const scaleX = CANVAS_W / rect.width;
    const scaleY = CANVAS_H / rect.height;
    const gx = Math.floor(((e.clientX - rect.left) * scaleX) / CELL_PX);
    const gy = Math.floor(((e.clientY - rect.top) * scaleY) / CELL_PX);
    if (gx < 0 || gx >= GRID_WIDTH || gy < 0 || gy >= GRID_HEIGHT) {
      return null;
    }
    return { x: gx, y: gy };
  };

  return (
    <div className="relative w-full overflow-hidden border border-[#2A3648] bg-[#090C12]">
      <canvas
        ref={canvasRef}
        width={CANVAS_W}
        height={CANVAS_H}
        data-testid="gpu-signal-canvas"
        data-stage={simState.stage}
        data-phase={simState.inferencePhase}
        data-profile={simState.profileId}
        data-stalled={simState.stalled ? 'true' : 'false'}
        data-view={viewMode}
        onMouseMove={(e) => setHoverCell(toGridCoords(e))}
        onMouseLeave={() => setHoverCell(null)}
        onClick={(e) => {
          const pos = toGridCoords(e);
          if (!pos) return;
          onSelectCell(pos);
          onCellClick(pos.x, pos.y);
        }}
        aria-label="全机硬件与 GPU 像素电信号实体图，点击任意硬件位置可手动触发电脉冲"
        className="pixel-canvas block w-full h-auto cursor-crosshair select-none"
      />
    </div>
  );
};
