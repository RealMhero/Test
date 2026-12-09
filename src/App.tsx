import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CameraPreset,
  LightingPreset,
  ViewMode,
  Viewport3D,
  ViewportCommand,
  ViewportHUDState,
} from './scene/Viewport3D';
import { ControlDock } from './components/ControlDock';

export default function App() {
  const [mode, setMode] = useState<ViewMode>('explore');
  const [lighting, setLighting] = useState<LightingPreset>('golden');
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [command, setCommand] = useState<ViewportCommand | null>(null);
  const [hud, setHud] = useState<ViewportHUDState | null>(null);

  const [joystick, setJoystick] = useState({
    x: 0,
    y: 0,
    sprint: false,
    jumpNonce: 0,
  });

  const cmdNonce = useRef(1);

  const issueCommand = useCallback((next: Omit<ViewportCommand, 'nonce'>) => {
    cmdNonce.current += 1;
    setCommand({ ...next, nonce: cmdNonce.current });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'h' || e.key === 'H') {
        setCollapsed((c) => !c);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const activeLandmark =
    hud?.nearestLandmark && hud.nearestDistance <= hud.nearestLandmark.radius
      ? hud.nearestLandmark
      : null;

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#101318]">
      {/* Full-viewport 3D Canvas */}
      <Viewport3D
        mode={mode}
        lighting={lighting}
        audioEnabled={audioEnabled}
        command={command}
        joystickInput={joystick}
        onHudUpdate={setHud}
      />

      {/* Minimal Top-Left Header (zero pills, zero telemetry clutter) */}
      <header className="fixed top-4 left-5 z-20 pointer-events-none">
        <div className="bg-[#12151b]/82 border border-white/10 rounded-lg px-3.5 py-2">
          <h1 className="text-sm font-semibold tracking-tight text-stone-100 leading-tight">
            Highland Wanderer 3D
          </h1>
          <div className="flex items-center gap-2 text-[11px] text-stone-300 mt-0.5">
            <span>ตัวละครนักเดินทาง</span>
            <span aria-hidden="true">·</span>
            <span>
              {mode === 'explore' ? 'โหมดเดินสำรวจ' : 'โหมดส่องดูรายละเอียด'}
            </span>
            {hud && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular text-amber-300">
                  ค้นพบ {hud.discoveredIds.length}/{hud.landmarks.length} จุด
                </span>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Quiet Landmark Arrival Notice (only shown when standing inside a landmark) */}
      {activeLandmark && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-20 pointer-events-none max-w-md w-[90vw]">
          <div className="bg-[#12151b]/88 border border-amber-400/25 rounded-lg px-4 py-2 text-center">
            <p className="text-xs font-semibold text-amber-300">
              {activeLandmark.nameTh}
            </p>
            <p className="text-[11px] text-stone-300 mt-0.5">
              {activeLandmark.descriptionTh}
            </p>
          </div>
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock */}
      <ControlDock
        mode={mode}
        onModeChange={(nextMode) => {
          setMode(nextMode);
          if (nextMode === 'inspect') {
            issueCommand({ type: 'preset', preset: 'front' });
          } else {
            issueCommand({ type: 'preset', preset: 'wide' });
          }
        }}
        lighting={lighting}
        onLightingChange={setLighting}
        audioEnabled={audioEnabled}
        onToggleAudio={() => setAudioEnabled((a) => !a)}
        onSelectPreset={(preset: CameraPreset) => {
          issueCommand({ type: 'preset', preset });
        }}
        onTeleportLandmark={(landmarkId: string) => {
          setMode('explore');
          issueCommand({ type: 'teleport', landmarkId });
        }}
        hud={hud}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((c) => !c)}
        onJoystickChange={(x, y) =>
          setJoystick((prev) => ({ ...prev, x, y }))
        }
        sprintActive={joystick.sprint}
        onToggleSprint={() =>
          setJoystick((prev) => ({ ...prev, sprint: !prev.sprint }))
        }
        onJump={() =>
          setJoystick((prev) => ({ ...prev, jumpNonce: prev.jumpNonce + 1 }))
        }
      />
    </main>
  );
}
