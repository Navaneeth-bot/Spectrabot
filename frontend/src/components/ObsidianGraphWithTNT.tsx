import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Html, Edges, useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { Howl } from 'howler';
import { RippleGrid } from 'reactbits';

export type Vulnerability = {
  id?: string | number;
  name: string;
  type: string;
  severity: 'Info' | 'Low' | 'Medium' | 'High' | 'Critical';
  description?: string;
};

export type ObsidianGraphWithTNTProps = {
  data: Vulnerability[];
  blockSize?: number; // default 0.6
  rippleIntensity?: number; // default 0.6
  animationSpeed?: number; // default 1.0
  className?: string;
  style?: React.CSSProperties;
};

type Severity = 'Info' | 'Low' | 'Medium' | 'High' | 'Critical';

const SEVERITIES: Severity[] = ['Info', 'Low', 'Medium', 'High', 'Critical'];

const TEXTURE_PATHS = {
  grassTop: '/assets/textures/grass_block_top.png',
  grassSide: '/assets/textures/grass_block_side.png',
  dirt: '/assets/textures/dirt.png',
  wood: '/assets/textures/oak_planks.png',
  stone: '/assets/textures/stone.png',
  iron: '/assets/textures/iron_block.png',
  obsidian: '/assets/textures/obsidian.png',
  tntSide: '/assets/textures/tnt_side.png',
  tntTop: '/assets/textures/tnt_top.png',
  tntBottom: '/assets/textures/tnt_bottom.png',
};

const SFX = {
  explosion: '/assets/sfx/explosion.mp3',
  mine: '/assets/sfx/mine.mp3',
  hover: '/assets/sfx/hover.mp3',
};

const SEVERITY_COLOR: Record<Severity, number> = {
  Info: 0x4CAF50,
  Low: 0x8B4513,
  Medium: 0x808080,
  High: 0xC0C0C0,
  Critical: 0x2F2F2F,
};

function useSfx() {
  const explosion = useMemo(() => new Howl({ src: [SFX.explosion], volume: 0.6 }), []);
  const mine = useMemo(() => new Howl({ src: [SFX.mine], volume: 0.5 }), []);
  const hover = useMemo(() => new Howl({ src: [SFX.hover], volume: 0.25 }), []);
  return { explosion, mine, hover };
}

function useSeverityTextures() {
  const [
    grassTop, grassSide, dirt, wood, stone, iron, obsidian, tntSide, tntTop, tntBottom
  ] = useTexture([
    TEXTURE_PATHS.grassTop, TEXTURE_PATHS.grassSide, TEXTURE_PATHS.dirt,
    TEXTURE_PATHS.wood, TEXTURE_PATHS.stone, TEXTURE_PATHS.iron, TEXTURE_PATHS.obsidian,
    TEXTURE_PATHS.tntSide, TEXTURE_PATHS.tntTop, TEXTURE_PATHS.tntBottom
  ]) as unknown as THREE.Texture[];

  const nearest = (tex: THREE.Texture) => {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestMipMapNearestFilter;
    return tex;
  };

  [
    grassTop, grassSide, dirt, wood, stone, iron, obsidian, tntSide, tntTop, tntBottom
  ].forEach(nearest);

  return {
    grassTop, grassSide, dirt,
    wood, stone, iron, obsidian,
    tntSide, tntTop, tntBottom
  };
}

function makePerFaceMaterials(side: THREE.Texture, top: THREE.Texture, bottom: THREE.Texture, opts?: { roughness?: number, metalness?: number }) {
  const r = opts?.roughness ?? 1.0;
  const m = opts?.metalness ?? 0.0;
  const matSide = new THREE.MeshStandardMaterial({ map: side, roughness: r, metalness: m });
  const matTop = new THREE.MeshStandardMaterial({ map: top, roughness: r, metalness: m });
  const matBottom = new THREE.MeshStandardMaterial({ map: bottom, roughness: r, metalness: m });
  return [matSide, matSide, matTop, matBottom, matSide, matSide];
}

function materialsForSeverity(textures: ReturnType<typeof useSeverityTextures>, sev: Severity) {
  if (sev === 'Info') return makePerFaceMaterials(textures.grassSide, textures.grassTop, textures.dirt);
  if (sev === 'Low') return makePerFaceMaterials(textures.wood, textures.wood, textures.wood);
  if (sev === 'Medium') return makePerFaceMaterials(textures.stone, textures.stone, textures.stone);
  if (sev === 'High') return makePerFaceMaterials(textures.iron, textures.iron, textures.iron, { roughness: 0.4, metalness: 0.6 });
  return makePerFaceMaterials(textures.obsidian, textures.obsidian, textures.obsidian);
}

function materialsForTNT(textures: ReturnType<typeof useSeverityTextures>) {
  return makePerFaceMaterials(textures.tntSide, textures.tntTop, textures.tntBottom, { roughness: 0.9, metalness: 0.0 });
}

function GridAndGround() {
  return (
    <>
      <gridHelper args={[40, 40, 0x004b4b, 0x003333]} position={[0, -2.1, 0]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -2.1, 0]} receiveShadow>
        <planeGeometry args={[50, 50]} />
        <meshStandardMaterial color={0x0e1818} roughness={0.95} metalness={0.0} />
      </mesh>
    </>
  );
}

function useAutoResizeCamera() {
  const { camera, size } = useThree();
  useEffect(() => {
    const perspective = camera as THREE.PerspectiveCamera;
    perspective.aspect = size.width / size.height;
    perspective.updateProjectionMatrix();
  }, [camera, size]);
}

function Shockwave({ center }: { center: THREE.Vector3; }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((_, delta) => {
    if (!ref.current) return;
    ref.current.position.copy(center);
    ref.current.scale.x += delta * 6;
    ref.current.scale.y += delta * 6;
    const mat = ref.current.material as THREE.MeshBasicMaterial;
    mat.opacity = Math.max(0, mat.opacity - delta * 1.5);
  });
  return (
    <mesh ref={ref} position={center.toArray()} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.1, 0.12, 32]} />
      <meshBasicMaterial color={"#ffdd88"} transparent opacity={0.7} />
    </mesh>
  );
}

function Debris({ origin, count = 40 }: { origin: THREE.Vector3; count?: number; }) {
  const ref = useRef<THREE.Points>(null);
  const velocities = useMemo(() => new Array(count).fill(0).map(() => {
    const dir = new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.5 + 0.5, (Math.random() - 0.5) * 2).normalize();
    return dir.multiplyScalar(2 + Math.random() * 2);
  }), [count]);

  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3 + 0] = origin.x;
      arr[i * 3 + 1] = origin.y;
      arr[i * 3 + 2] = origin.z;
    }
    return arr;
  }, [count, origin]);

  const alives = useRef(new Array(count).fill(1));
  const colors = useMemo(() => {
    const c = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      c[i * 3 + 0] = 1;
      c[i * 3 + 1] = 0.7;
      c[i * 3 + 2] = 0.2;
    }
    return c;
  }, [count]);

  useFrame((_, delta) => {
    if (!ref.current) return;
    const pos = ref.current.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < count; i++) {
      if (!alives.current[i]) continue;
      velocities[i].y -= 9.8 * 0.6 * delta;
      velocities[i].multiplyScalar(0.995);
      pos.array[i * 3 + 0] += velocities[i].x * delta;
      pos.array[i * 3 + 1] += velocities[i].y * delta;
      pos.array[i * 3 + 2] += velocities[i].z * delta;
      if (pos.array[i * 3 + 1] <= -2.0) alives.current[i] = 0;
    }
    pos.needsUpdate = true;
  });

  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-color" args={[colors, 3]} />
      </bufferGeometry>
      <pointsMaterial size={0.06} vertexColors />
    </points>
  );
}

function CameraShaker({ active }: { active: boolean }) {
  const { camera } = useThree();
  const tRef = useRef(0);
  useFrame((_, delta) => {
    if (!active) return;
    tRef.current += delta * 30;
    const amp = Math.max(0, 0.02 * Math.exp(-tRef.current * 0.1));
    camera.position.x += (Math.random() - 0.5) * amp;
    camera.position.y += (Math.random() - 0.5) * amp;
    camera.position.z += (Math.random() - 0.5) * amp;
  });
  return null;
}

function TNTBlock({ position, size, countdownSec = 10, onExplode, materials, onHover }: {
  position: THREE.Vector3;
  size: number;
  countdownSec?: number;
  onExplode: (origin: THREE.Vector3) => void;
  materials: THREE.Material[];
  onHover?: () => void;
}) {
  const ref = useRef<THREE.Mesh>(null);
  const [remaining, setRemaining] = useState(countdownSec);
  const startRef = useRef<number>(performance.now());
  useFrame(() => {
    const elapsed = (performance.now() - startRef.current) / 1000;
    const left = Math.max(0, countdownSec - elapsed);
    if (left !== remaining) setRemaining(left);
    if (left <= 0 && ref.current) onExplode(ref.current.position.clone());
  });
  return (
    <group>
      <mesh
        ref={ref}
        position={position.toArray()}
        castShadow
        receiveShadow
        onPointerOver={() => onHover && onHover()}
      >
        <boxGeometry args={[size, size, size]} />
        {materials.map((m, i) => <primitive key={i} attach={`material-${i}`} object={m} />)}
        <Edges threshold={15} color={"#ff5555"} />
      </mesh>
      <Html center style={{ pointerEvents: 'none' }}>
        <div className="text-red-300 font-bold text-xs px-2 py-1 rounded bg-black/60 border border-red-500/40" style={{ fontFamily: '\'Press Start 2P\', cursive' }}>
          {Math.ceil(remaining)}s
        </div>
      </Html>
    </group>
  );
}

function InstancedStack({ count, x, size, materials, animationSpeed = 1, onHover }: {
  count: number;
  x: number;
  size: number;
  materials: THREE.Material[];
  animationSpeed?: number;
  onHover?: () => void;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const phases = useMemo(() => new Array(count).fill(0).map(() => Math.random() * Math.PI * 2), [count]);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock }) => {
    if (!meshRef.current) return;
    const t = clock.getElapsedTime() * animationSpeed;
    for (let i = 0; i < count; i++) {
      const y = size * 0.5 + i * size;
      const floatY = Math.sin(t * 2.0 + phases[i]) * 0.03;
      dummy.position.set(x, y + floatY, 0);
      dummy.rotation.set(0, (t + phases[i]) * 0.3, 0);
      dummy.updateMatrix();
      meshRef.current.setMatrixAt(i, dummy.matrix);
    }
    meshRef.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined as any, undefined as any, count]}
      onPointerOver={() => onHover && onHover()}
      castShadow
      receiveShadow
    >
      <boxGeometry args={[size, size, size]} />
      {materials.map((m, i) => <primitive key={i} attach={`material-${i}`} object={m} />)}
    </instancedMesh>
  );
}

function Tooltip({ content, pos }: { content: React.ReactNode; pos: { x: number; y: number } | null }) {
  if (!pos) return null;
  return (
    <div
      className="fixed z-[200] px-2 py-1 rounded"
      style={{
        left: pos.x + 10,
        top: pos.y + 10,
        background: 'rgba(17,24,24,0.9)',
        border: '1px solid #2e4732',
        color: '#cfe7cf',
        fontFamily: '\'Press Start 2P\', cursive',
        fontSize: 10
      }}
    >
      {content}
    </div>
  );
}

export default function ObsidianGraphWithTNT({ data, blockSize = 0.6, rippleIntensity = 0.6, animationSpeed = 1.0, className, style }: ObsidianGraphWithTNTProps) {
  const [hoverInfo, setHoverInfo] = useState<{ v?: Vulnerability; client?: { x: number; y: number } } | null>(null);
  const [details, setDetails] = useState<Vulnerability | null>(null);
  const [running, setRunning] = useState(false);
  const [explosions, setExplosions] = useState<Array<{ id: string; origin: THREE.Vector3; t: number }>>([]);
  const [shake, setShake] = useState(false);
  const rippleRef = useRef<any>(null);
  const { explosion, mine, hover } = useSfx();

  const grouped = useMemo(() => {
    const g: Record<Severity, Vulnerability[]> = { Info: [], Low: [], Medium: [], High: [], Critical: [] };
    for (const v of data) if (SEVERITIES.includes(v.severity)) g[v.severity].push(v as any);
    return g;
  }, [data]);

  const shownSeverities = useMemo(() => SEVERITIES.filter(s => grouped[s].length > 0), [grouped]);
  const totalWidth = useMemo(() => (shownSeverities.length * blockSize) + ((shownSeverities.length - 1) * 0.4), [shownSeverities, blockSize]);
  const startX = useMemo(() => -totalWidth / 2, [totalWidth]);

  const textures = useSeverityTextures();

  const onBlockHover = useCallback((v: Vulnerability | null, e?: React.PointerEvent) => {
    if (v && e) {
      setHoverInfo({ v, client: { x: (e as any).clientX, y: (e as any).clientY } });
      hover.play();
      try { if (rippleRef.current && rippleRef.current.triggerRipple) rippleRef.current.triggerRipple((e as any).clientX, (e as any).clientY, rippleIntensity); } catch {}
    } else {
      setHoverInfo(null);
    }
  }, [hover, rippleIntensity]);

  const onBlockClick = useCallback((v: Vulnerability) => setDetails(v), []);

  const onScan = useCallback(() => {
    if (running) return;
    setRunning(true);
    mine.play();
    setTimeout(() => setRunning(false), 1600);
  }, [running, mine]);

  const onExport = useCallback(() => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'vulnerabilities.json';
    a.click();
    URL.revokeObjectURL(a.href);
  }, [data]);

  const onExplodeAt = useCallback((origin: THREE.Vector3) => {
    explosion.play();
    const id = Math.random().toString(36).slice(2);
    setExplosions((prev) => [...prev, { id, origin, t: performance.now() }]);
    setShake(true);
    setTimeout(() => setShake(false), 600);
  }, [explosion]);

  useEffect(() => {
    const i = setInterval(() => {
      setExplosions((prev) => prev.filter(e => performance.now() - e.t < 1500));
    }, 300);
    return () => clearInterval(i);
  }, []);

  useEffect(() => {
    const id = 'press2p';
    if (!document.getElementById(id)) {
      const link = document.createElement('link');
      link.id = id;
      link.rel = 'stylesheet';
      link.href = 'https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap';
      document.head.appendChild(link);
    }
  }, []);

  return (
    <div className={className} style={{ position: 'relative', width: '100%', height: '100%', ...style }}>
      <div className="absolute inset-0 -z-10">
        <RippleGrid
          ref={rippleRef}
          className="w-full h-full"
          colorA="#0e1616"
          colorB="#0c1414"
          radius={24}
          intensity={rippleIntensity}
          speed={0.9}
        />
      </div>

      <div className="absolute top-2 left-2 right-2 z-20 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            onClick={onScan}
            className={`px-4 py-2 text-white border-2 border-green-800 rounded ${running ? 'animate-pulse' : ''}`}
            style={{ fontFamily: '\'Press Start 2P\', cursive' }}
          >
            {running ? 'MINING...' : 'SCAN'}
          </button>
          <button
            onClick={onExport}
            className="px-4 py-2 text-white border-2 border-cyan-800 rounded"
            style={{ fontFamily: '\'Press Start 2P\', cursive' }}
          >
            EXPORT
          </button>
          <button
            className="px-4 py-2 text-white border-2 border-amber-800 rounded"
            style={{ fontFamily: '\'Press Start 2P\', cursive' }}
            onClick={() => alert('Filters coming soon')}
          >
            FILTERS
          </button>
        </div>
        <div className="px-3 py-2 rounded border" style={{ background: 'rgba(17,24,24,0.85)', borderColor: '#335c3a', color: '#cfe7cf', fontFamily: '\'Press Start 2P\', cursive', fontSize: 12 }}>
          ObsidianGraphWithTNT
        </div>
      </div>

      <Tooltip
        content={
          hoverInfo?.v ? (
            <div>
              <div className="font-bold">{hoverInfo.v.name}</div>
              <div>Type: {hoverInfo.v.type}</div>
              <div>Severity: {hoverInfo.v.severity}</div>
            </div>
          ) : null
        }
        pos={hoverInfo?.client || null}
      />

      <div className={`absolute top-0 right-0 h-full w-80 p-4 transition-all duration-300 z-30 ${details ? 'translate-x-0' : 'translate-x-full'}`} style={{ background: 'rgba(17,24,24,0.92)', borderLeft: '4px solid #00d4ff' }}>
        <div className="flex items-center justify-between mb-3">
          <div className="text-cyan-300 font-bold" style={{ fontFamily: '\'Press Start 2P\', cursive' }}>Block Details</div>
          <button onClick={() => setDetails(null)} className="text-cyan-300">✕</button>
        </div>
        {details ? (
          <div className="space-y-2 text-sm" style={{ color: '#cfe7cf' }}>
            <div><span className="text-cyan-300">Name:</span> {details.name}</div>
            <div><span className="text-cyan-300">Type:</span> {details.type}</div>
            <div><span className="text-cyan-300">Severity:</span> {details.severity}</div>
            <div className="pt-2"><span className="text-cyan-300">Description:</span><br />{details.description || '—'}</div>
          </div>
        ) : null}
      </div>

      <Canvas
        shadows
        gl={{ antialias: true, alpha: true }}
        camera={{ position: [0, 4, 8], fov: 60, near: 0.1, far: 1000 }}
        onPointerMove={(e) => { if (hoverInfo?.v) setHoverInfo({ v: hoverInfo.v, client: { x: (e as any).clientX, y: (e as any).clientY } }); }}
        style={{ width: '100%', height: '100%' }}
      >
        <ambientLight color={0x88ffee} intensity={0.35} />
        <directionalLight position={[5, 10, 7]} intensity={0.9} castShadow shadow-mapSize={[1024, 1024]} />
        <OrbitControls enableDamping dampingFactor={0.08} minDistance={4} maxDistance={15} autoRotate autoRotateSpeed={0.3} maxPolarAngle={Math.PI / 2} />
        <GridAndGround />
        <SceneContent
          grouped={grouped}
          startX={startX}
          blockSize={blockSize}
          animationSpeed={animationSpeed}
          textures={textures}
          onBlockHover={onBlockHover}
          onBlockClick={onBlockClick}
          onExplodeAt={onExplodeAt}
        />
        {explosions.map((e) => (
          <group key={e.id}>
            <Shockwave center={e.origin} />
            <Debris origin={e.origin} count={48} />
          </group>
        ))}
        <CameraShaker active={shake} />
      </Canvas>
    </div>
  );
}

function SceneContent({ grouped, startX, blockSize, animationSpeed, textures, onBlockHover, onBlockClick, onExplodeAt }: {
  grouped: Record<Severity, Vulnerability[]>;
  startX: number;
  blockSize: number;
  animationSpeed: number;
  textures: ReturnType<typeof useSeverityTextures>;
  onBlockHover: (v: Vulnerability | null, e?: React.PointerEvent) => void;
  onBlockClick: (v: Vulnerability) => void;
  onExplodeAt: (origin: THREE.Vector3) => void;
}) {
  useAutoResizeCamera();
  const barGap = 0.4;
  const shown = SEVERITIES.filter(s => grouped[s].length > 0);
  return (
    <group>
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[Math.max(0.1, shown.length * (blockSize + barGap) + 0.5), 0.02, 0.02]} />
        <meshBasicMaterial color={"#00d4ff"} />
      </mesh>

      {shown.map((sev, idx) => {
        const count = grouped[sev].length;
        if (sev === 'Critical') {
          return (
            <group key={sev}>
              {grouped[sev].map((v, i) => {
                const x = startX + idx * (blockSize + barGap) + blockSize / 2;
                const pos = new THREE.Vector3(x, blockSize * 0.5 + i * blockSize, 0);
                return (
                  <group key={(v.id as any) ?? `${sev}-${i}`}>
                    <TNTBlock
                      position={pos}
                      size={blockSize}
                      countdownSec={10}
                      materials={materialsForTNT(textures)}
                      onExplode={(origin) => onExplodeAt(origin)}
                      onHover={() => onBlockHover(v as Vulnerability)}
                    />
                    <mesh
                      position={[pos.x, pos.y, pos.z]}
                      onPointerOut={() => onBlockHover(null)}
                      onClick={(e) => { e.stopPropagation(); onBlockClick(v as Vulnerability); }}
                      visible={false}
                    >
                      <boxGeometry args={[blockSize, blockSize, blockSize]} />
                      <meshBasicMaterial visible={false} />
                    </mesh>
                  </group>
                );
              })}
              <Html position={[startX + idx * (blockSize + barGap) + blockSize / 2, count * blockSize + 0.6, 0]} center>
                <div className="px-2 py-1 rounded border" style={{ background: 'rgba(17,24,24,0.9)', borderColor: '#2e4732', color: '#cfe7cf', fontFamily: '\'Press Start 2P\', cursive', fontSize: 10 }}>
                  {count}
                </div>
              </Html>
            </group>
          );
        }

        return (
          <group key={sev}>
            <InstancedStack
              count={count}
              x={startX + idx * (blockSize + barGap) + blockSize / 2}
              size={blockSize}
              materials={materialsForSeverity(textures, sev)}
              animationSpeed={animationSpeed}
              onHover={() => onBlockHover(null)}
            />
            {grouped[sev].map((v, i) => {
              const x = startX + idx * (blockSize + barGap) + blockSize / 2;
              const y = blockSize * 0.5 + i * blockSize;
              return (
                <mesh
                  key={(v.id as any) ?? `${sev}-${i}`}
                  position={[x, y, 0]}
                  onPointerOver={(e) => onBlockHover(v as Vulnerability, e as any)}
                  onPointerOut={() => onBlockHover(null)}
                  onClick={(e) => { e.stopPropagation(); onBlockClick(v as Vulnerability); }}
                >
                  <boxGeometry args={[blockSize, blockSize, blockSize]} />
                  <meshBasicMaterial transparent opacity={0} depthWrite={false} />
                </mesh>
              );
            })}
            <Html position={[startX + idx * (blockSize + barGap) + blockSize / 2, count * blockSize + 0.6, 0]} center>
              <div className="px-2 py-1 rounded border" style={{ background: 'rgba(17,24,24,0.9)', borderColor: '#2e4732', color: '#cfe7cf', fontFamily: '\'Press Start 2P\', cursive', fontSize: 10 }}>
                {count}
              </div>
            </Html>
          </group>
        );
      })}
    </group>
  );
}

/*
Required npm packages:
  npm i three @react-three/fiber @react-three/drei howler reactbits

Assets:
  Textures (place in /public/assets/textures or adjust TEXTURE_PATHS):
    - grass_block_top.png
    - grass_block_side.png
    - dirt.png
    - oak_planks.png
    - stone.png
    - iron_block.png
    - obsidian.png
    - tnt_side.png
    - tnt_top.png
    - tnt_bottom.png
  Sounds (place in /public/assets/sfx or adjust SFX):
    - explosion.mp3
    - mine.mp3
    - hover.mp3

Usage:
  import ObsidianGraphWithTNT, { Vulnerability } from './ObsidianGraphWithTNT';
  const data: Vulnerability[] = [
    { id: 1, name: 'Reflected XSS', type: 'XSS', severity: 'Medium' },
    { id: 2, name: 'SQLi', type: 'SQL Injection', severity: 'High' },
    { id: 3, name: 'Critical RCE', type: 'RCE', severity: 'Critical' }
  ];
  <div style={{ width: '100%', height: 600 }}>
    <ObsidianGraphWithTNT data={data} blockSize={0.6} rippleIntensity={0.6} animationSpeed={1.0} />
  </div>
*/


