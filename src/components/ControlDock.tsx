import React, { useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Compass,
  Footprints,
  MapPin,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CameraPreset,
  LightingPreset,
  ViewMode,
  ViewportHUDState,
} from '../scene/Viewport3D';

interface ControlDockProps {
  mode: ViewMode;
  onModeChange: (mode: ViewMode) => void;
  lighting: LightingPreset;
  onLightingChange: (lighting: LightingPreset) => void;
  audioEnabled: boolean;
  onToggleAudio: () => void;
  onSelectPreset: (preset: CameraPreset) => void;
  onTeleportLandmark: (id: string) => void;
  hud: ViewportHUDState | null;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onJoystickChange: (x: number, y: number) => void;
  sprintActive: boolean;
  onToggleSprint: () => void;
  onJump: () => void;
}

export const ControlDock: React.FC<ControlDockProps> = ({
  mode,
  onModeChange,
  lighting,
  onLightingChange,
  audioEnabled,
  onToggleAudio,
  onSelectPreset,
  onTeleportLandmark,
  hud,
  collapsed,
  onToggleCollapse,
  onJoystickChange,
  sprintActive,
  onToggleSprint,
  onJump,
}) => {
  const [activeTab, setActiveTab] = useState<'camera' | 'places' | 'light'>('camera');
  const padRef = useRef<HTMLDivElement | null>(null);
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [stickMag, setStickMag] = useState(0);
  const draggingPad = useRef(false);

  const updatePadFromPointer = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.37;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    const normMag = Math.min(1, dist / maxR);
    setKnobOffset({ x: dx, y: dy });
    setStickMag(normMag);
    onJoystickChange(dx / maxR, -dy / maxR);
  };

  const resetPad = () => {
    draggingPad.current = false;
    setKnobOffset({ x: 0, y: 0 });
    setStickMag(0);
    onJoystickChange(0, 0);
  };

  const stickSprinting = stickMag > 0.84;

  return (
    <>
      {/* Ergonomic Virtual Analog Joystick + Action Controls (always accessible in Explore mode) */}
      {mode === 'explore' && (
        <div
          className={`fixed left-4 sm:left-5 z-20 flex items-end gap-3 pointer-events-auto transition-all duration-200 ${
            collapsed ? 'bottom-12 sm:bottom-5' : 'bottom-40 md:bottom-5'
          }`}
        >
          <div className="flex flex-col items-center gap-1.5">
            <div
              ref={padRef}
              onPointerDown={(e) => {
                draggingPad.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                updatePadFromPointer(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (!draggingPad.current) return;
                updatePadFromPointer(e.clientX, e.clientY);
              }}
              onPointerUp={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                resetPad();
              }}
              onPointerCancel={resetPad}
              aria-label="จอยสติ๊กบังคับเดิน"
              className={`relative w-28 h-28 rounded-full bg-[#12151b]/88 border flex items-center justify-center touch-none cursor-grab active:cursor-grabbing shadow-xl transition-colors ${
                stickSprinting
                  ? 'border-amber-400/70'
                  : 'border-white/15 hover:border-white/25'
              }`}
            >
              {/* Walk / Sprint inner guide ring */}
              <div className="w-20 h-20 rounded-full border border-dashed border-white/12 pointer-events-none" />
              <div className="w-9 h-9 rounded-full border border-white/10 pointer-events-none" />

              {/* Subtle N/S/E/W ticks */}
              <span className="absolute top-1.5 text-[9px] text-stone-400 pointer-events-none">
                ▲
              </span>
              <span className="absolute bottom-1.5 text-[9px] text-stone-400 pointer-events-none">
                ▼
              </span>
              <span className="absolute left-2 text-[9px] text-stone-400 pointer-events-none">
                ◀
              </span>
              <span className="absolute right-2 text-[9px] text-stone-400 pointer-events-none">
                ▶
              </span>

              {/* Analog Thumb Knob */}
              <div
                style={{
                  transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
                }}
                className={`absolute w-11 h-11 rounded-full border shadow-lg pointer-events-none transition-colors ${
                  stickSprinting
                    ? 'bg-amber-400 border-amber-100'
                    : 'bg-amber-500/90 border-amber-200/60'
                }`}
              />
            </div>
            <span className="text-[10px] text-stone-300 bg-[#12151b]/75 px-2 py-0.5 rounded border border-white/8 whitespace-nowrap">
              {stickSprinting ? 'กำลังวิ่ง' : stickMag > 0.05 ? 'กำลังเดิน' : 'จอยสติ๊กเดิน'}
            </span>
          </div>

          <div className="flex flex-col gap-1.5 pb-5">
            <button
              type="button"
              onClick={onJump}
              className="px-3.5 py-2.5 text-xs font-medium rounded-lg bg-[#12151b]/88 border border-white/15 text-stone-100 hover:bg-[#1d222b] active:scale-95 transition-all whitespace-nowrap shrink-0"
            >
              กระโดด
            </button>
            <button
              type="button"
              onClick={onToggleSprint}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                sprintActive || stickSprinting
                  ? 'bg-amber-500 text-stone-950 border-amber-400'
                  : 'bg-[#12151b]/88 border-white/15 text-stone-200 hover:bg-[#1d222b]'
              }`}
            >
              {sprintActive || stickSprinting ? 'วิ่งเร็ว' : 'สลับวิ่ง'}
            </button>
          </div>
        </div>
      )}

      {/* Unified Collapsible Bottom-Center Dock */}
      <div
        className={`fixed left-1/2 -translate-x-1/2 bottom-4 z-20 w-[min(740px,94vw)] transition-transform duration-200 ease-out pointer-events-auto ${
          collapsed ? 'translate-y-[calc(100%-34px)]' : 'translate-y-0'
        }`}
      >
        <div className="flex justify-center mb-1.5">
          <button
            type="button"
            onClick={onToggleCollapse}
            className="flex items-center gap-1.5 px-3.5 py-1 text-xs font-medium text-stone-200 bg-[#14171d]/92 border border-white/12 rounded-t-lg hover:bg-[#1d2129] transition-colors whitespace-nowrap shrink-0"
          >
            {collapsed ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>แสดงแผงควบคุม (H)</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>ซ่อนแผงควบคุม (H)</span>
              </>
            )}
          </button>
        </div>

        <div className="bg-[#14171d]/94 border border-white/12 rounded-xl p-3 shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/10">
            <div className="flex items-center gap-1 p-1 bg-[#0c0e12] rounded-lg border border-white/8">
              <button
                type="button"
                onClick={() => onModeChange('explore')}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'explore'
                    ? 'bg-amber-500 text-stone-950'
                    : 'text-stone-300 hover:text-white'
                }`}
              >
                <Footprints className="w-3.5 h-3.5" />
                <span>เดินสำรวจฉาก</span>
              </button>
              <button
                type="button"
                onClick={() => onModeChange('inspect')}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'inspect'
                    ? 'bg-amber-500 text-stone-950'
                    : 'text-stone-300 hover:text-white'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                <span>ส่องดูตัวละคร</span>
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setActiveTab('camera')}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'camera'
                    ? 'bg-white/12 text-white'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                <span>มุมกล้อง</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('places')}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'places'
                    ? 'bg-white/12 text-white'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>จุดสำรวจ</span>
                {hud && (
                  <span className="font-mono-tabular text-[11px] text-amber-400">
                    {hud.discoveredIds.length}/{hud.landmarks.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('light')}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'light'
                    ? 'bg-white/12 text-white'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>แสงบรรยากาศ</span>
              </button>

              <button
                type="button"
                onClick={onToggleAudio}
                aria-label={audioEnabled ? 'ปิดเสียง' : 'เปิดเสียง'}
                className={`ml-1 p-1.5 rounded-md border transition-colors ${
                  audioEnabled
                    ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                    : 'bg-transparent border-white/10 text-stone-400 hover:text-stone-200'
                }`}
              >
                {audioEnabled ? (
                  <Volume2 className="w-4 h-4" />
                ) : (
                  <VolumeX className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <div className="pt-2.5 flex flex-wrap items-center justify-between gap-2">
            {activeTab === 'camera' && (
              <>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ['front', 'ข้างหน้า'],
                      ['back', 'ข้างหลัง'],
                      ['face', 'ใบหน้าและทรงผม'],
                      ['gear', 'ชุดและรองเท้า'],
                      ['wide', 'มุมกว้าง'],
                    ] as Array<[CameraPreset, string]>
                  ).map(([preset, label]) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => onSelectPreset(preset)}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#1d212a] hover:bg-[#272d38] border border-white/10 text-stone-100 transition-colors whitespace-nowrap shrink-0"
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] text-stone-400 whitespace-nowrap">
                  ลากจอยสติ๊กหรือ WASD เดิน · ดันสุดขอบเพื่อวิ่ง · ลากฉากหมุนกล้อง
                </span>
              </>
            )}

            {activeTab === 'places' && hud && (
              <div className="flex flex-wrap items-center gap-1.5 w-full">
                {hud.landmarks.map((lm) => {
                  const found = hud.discoveredIds.includes(lm.id);
                  return (
                    <button
                      key={lm.id}
                      type="button"
                      onClick={() => onTeleportLandmark(lm.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                        found
                          ? 'bg-amber-500/15 border-amber-400/40 text-amber-200 hover:bg-amber-500/25'
                          : 'bg-[#1d212a] border-white/10 text-stone-200 hover:bg-[#272d38]'
                      }`}
                    >
                      {lm.nameTh}
                    </button>
                  );
                })}
              </div>
            )}

            {activeTab === 'light' && (
              <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      ['golden', 'แสงยามเย็น'],
                      ['midday', 'แสงแดดกลางวัน'],
                      ['dusk', 'ยามพลบค่ำ'],
                    ] as Array<[LightingPreset, string]>
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onLightingChange(key)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                        lighting === key
                          ? 'bg-amber-500 text-stone-950 border-amber-400'
                          : 'bg-[#1d212a] border-white/10 text-stone-200 hover:bg-[#272d38]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] text-stone-400">
                  ปรับสภาพแสงและบรรยากาศของท้องฟ้าและตัวละคร
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
};
