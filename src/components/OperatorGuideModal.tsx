import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { HARDWARE_ZONES } from '../sim/aiProfiles';

interface OperatorGuideModalProps {
  open: boolean;
  onClose: () => void;
}

export const OperatorGuideModal: React.FC<OperatorGuideModalProps> = ({
  open,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="hardware-guide-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl border border-[#33445C] bg-[#121821] text-[#E6EDF5]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-[#243041] px-5 py-3.5">
          <h2 id="hardware-guide-title" className="text-base font-semibold">
            从敲下键盘到模型训练完成：全链路物理电子说明
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭物理链路说明"
            className="p-1.5 text-[#94A3B8] hover:text-white border border-transparent hover:border-[#33445C] cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[76vh] overflow-y-auto">
          <div className="border border-[#263244] bg-[#0B0F16] p-3.5 text-xs text-[#CBD5E1] leading-relaxed space-y-1.5">
            <div className="font-semibold text-amber-300">
              每敲击键盘一个字符，物理上究竟发生了什么？
            </div>
            <p className="text-[#9FB0C7]">
              按下轴体 → 扫描矩阵导通产生 5V 电压阶跃 → 键盘微控制器将其编码为 8-bit 高低电平序列 → 沿 USB D+/D- 差分线送入主板触发 CPU IRQ 硬件中断 → CPU 把这串 0/1 电平写成 DDR 内存里对应微小电容的“有电荷/无电荷”态 → 保存代码或安装 CUDA/PyTorch 时，电子再通过高压量子隧穿被锁进 NVMe SSD 浮栅晶体管。
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {HARDWARE_ZONES.map((zone) => (
              <div
                key={zone.id}
                className="flex items-start gap-3 border border-[#222D3E] bg-[#0D121A] p-3"
              >
                <span className="font-pixel inline-flex items-center justify-center px-2 h-7 bg-[#1A2535] border border-[#33445C] text-amber-300 text-[10px] shrink-0">
                  {zone.shortLabel}
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#E8EEF5]">
                    {zone.label}
                  </div>
                  <div className="text-[11px] text-sky-300/90 mt-0.5">
                    {zone.electronRole}
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#8DA2BD] leading-snug">
                    {zone.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
