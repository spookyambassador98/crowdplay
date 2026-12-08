'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { warp } from '@/lib/warp';

/** Per page: where the figure sits (x in world units), how big, how bright. */
const LOOK: Record<string, { x: number; y: number; size: number; alpha: number }> = {
  '/play': { x: 4.4, y: -0.6, size: 0.8, alpha: 0.35 },
  '/host': { x: 3.6, y: -0.2, size: 1, alpha: 0.6 },
  '/shop': { x: 3.8, y: 0.2, size: 1, alpha: 0.7 },
  '/account': { x: 3.8, y: 0.2, size: 0.95, alpha: 0.65 },
  '/how': { x: 3.9, y: 0.4, size: 1.05, alpha: 0.55 },
};

/**
 * The brand object for every page but the landing: the crowd of small arcade
 * buttons as a 4D figure (a Clifford torus turned through the fourth axis and
 * projected to 3D) floating behind the content. Scrolling turns it through
 * the fourth axis; scroll speed bends the lens; every page change folds it
 * inside out once. One fixed canvas, low instance count, paused when hidden.
 */
export function SiteBackdrop() {
  const pathname = usePathname();
  const home = pathname === '/';
  const ref = useRef<HTMLDivElement>(null);
  const lookRef = useRef(LOOK[pathname] ?? LOOK['/how']);
  lookRef.current = LOOK[pathname] ?? LOOK['/how'];

  useEffect(() => {
    warp.kick = 1;
  }, [pathname]);

  useEffect(() => {
    if (home) return;
    const host = ref.current!;
    let disposed = false;
    let cleanup = () => {};

    (async () => {
      const [THREE, { RoomEnvironment }] = await Promise.all([import('three'), import('three/examples/jsm/environments/RoomEnvironment.js')]);
      if (disposed) return;
      const coarse = matchMedia('(pointer: coarse)').matches;
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      let renderer: InstanceType<typeof THREE.WebGLRenderer>;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: !coarse, alpha: true, powerPreference: 'low-power' });
      } catch {
        return;
      }
      renderer.setPixelRatio(coarse ? 1 : Math.min(devicePixelRatio, 1.5));
      renderer.toneMapping = THREE.NeutralToneMapping;
      host.appendChild(renderer.domElement);
      renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
      const bin: { dispose(): void }[] = [];
      const keep = <T extends { dispose(): void }>(x: T) => (bin.push(x), x);
      const pmrem = keep(new THREE.PMREMGenerator(renderer));
      scene.environment = keep(pmrem.fromScene(new RoomEnvironment(), 0.04).texture);
      scene.environmentIntensity = 0.6;
      scene.add(new THREE.AmbientLight(0xffffff, 0.2));
      const key = new THREE.DirectionalLight(0xfff4e0, 2.2);
      key.position.set(-4, 8, 6);
      scene.add(key);
      const rimA = new THREE.PointLight(0xff3d7f, 14, 30, 1.6);
      rimA.position.set(6, -2, 3);
      const rimB = new THREE.PointLight(0x38e1ff, 12, 30, 1.6);
      rimB.position.set(-2, 4, 4);
      scene.add(rimA, rimB);

      const COLS = coarse ? 18 : 26;
      const ROWS = coarse ? 13 : 18;
      const N = COLS * ROWS;
      const geo = keep(new THREE.CylinderGeometry(0.13, 0.15, 0.12, 16));
      const mat = keep(new THREE.MeshPhysicalMaterial({ roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.7 }));
      const minis = new THREE.InstancedMesh(geo, mat, N);
      minis.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(minis);
      const HOT = new THREE.Color(0xff3d7f);
      const SKY = new THREE.Color(0x38e1ff);
      const VOLT = new THREE.Color(0xc8f000);
      const c = new THREE.Color();
      const m4 = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const e = new THREE.Euler();
      const p = new THREE.Vector3();
      const sv = new THREE.Vector3();

      let narrow = false;
      const resize = () => {
        narrow = innerWidth < 760;
        renderer.setSize(innerWidth, innerHeight, false);
        camera.aspect = innerWidth / innerHeight;
        camera.updateProjectionMatrix();
      };
      resize();
      addEventListener('resize', resize);
      let tpx = 0;
      let tpy = 0;
      let px = 0;
      let py = 0;
      const onMove = (ev: PointerEvent) => {
        tpx = ev.clientX / innerWidth - 0.5;
        tpy = ev.clientY / innerHeight - 0.5;
      };
      addEventListener('pointermove', onMove, { passive: true });

      const cur = { x: lookRef.current.x, y: lookRef.current.y, size: 0, alpha: 0 };
      let fold = 0;
      let phase = 0;
      let raf = 0;
      let last = performance.now();
      let skip = false;
      const loop = (now: number) => {
        raf = requestAnimationFrame(loop);
        if (document.hidden) {
          last = now;
          return;
        }
        // Phones: 30 fps is plenty for a backdrop.
        if (coarse && (skip = !skip)) return;
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const k = 1 - Math.pow(0.002, dt);
        const look = lookRef.current;
        cur.x += ((narrow ? 1.3 : look.x) - cur.x) * k;
        cur.y += ((narrow ? -2.6 : look.y) - cur.y) * k;
        cur.size += (look.size * (narrow ? 0.8 : 1) - cur.size) * k;
        cur.alpha += ((narrow ? look.alpha * 0.6 : look.alpha) - cur.alpha) * k;
        host.style.opacity = cur.alpha.toFixed(3);
        px += (tpx - px) * k;
        py += (tpy - py) * k;

        // A page change folds the figure through the fourth axis once.
        if (warp.kick > 0) {
          fold = Math.max(fold, warp.kick);
          warp.kick = 0;
        }
        fold *= Math.pow(0.18, dt);
        const v = reduced ? 0 : warp.v;
        phase += dt * (reduced ? 0.04 : 0.22 + Math.abs(v) * 2.2 + fold * 5);
        const turn = phase + (reduced ? 0 : scrollY * 0.0012);

        camera.position.set(px * 0.8, -py * 0.6, 14);
        camera.lookAt(0, 0, 0);
        camera.rotateZ(v * 0.04);
        camera.fov = 34 + Math.abs(v) * 8 + fold * 6;
        camera.updateProjectionMatrix();

        const c1 = Math.cos(turn);
        const s1 = Math.sin(turn);
        const c2 = Math.cos(turn * 0.61 + 1);
        const s2 = Math.sin(turn * 0.61 + 1);
        const c3 = Math.cos(turn * 0.37);
        const s3 = Math.sin(turn * 0.37);
        const HS = 2.5 * cur.size * (1 + fold * 0.25);
        for (let i = 0; i < N; i++) {
          const a = ((i % COLS) / COLS) * Math.PI * 2;
          const bRow = Math.floor(i / COLS) / ROWS;
          const b = bRow * Math.PI * 2;
          let X = Math.cos(a) * 0.7071;
          let Y = Math.sin(a) * 0.7071;
          let Z = Math.cos(b) * 0.7071;
          let W = Math.sin(b) * 0.7071;
          [X, W] = [X * c1 - W * s1, X * s1 + W * c1];
          [Y, Z] = [Y * c2 - Z * s2, Y * s2 + Z * c2];
          [Z, W] = [Z * c3 - W * s3, Z * s3 + W * c3];
          const f = 1 / (1.6 - W);
          p.set(cur.x + X * f * HS, cur.y + Y * f * HS, Z * f * HS);
          e.set(a, b, turn);
          q.setFromEuler(e);
          const s = (0.55 + f * 0.55) * cur.size;
          sv.set(s, s * (1 + Math.abs(v) * 1.4), s);
          m4.compose(p, q, sv);
          minis.setMatrixAt(i, m4);
          const g = 0.5 + 0.5 * Math.sin(b + turn * 0.5);
          if (g < 0.5) c.copy(HOT).lerp(SKY, g * 2);
          else c.copy(SKY).lerp(VOLT, (g - 0.5) * 2);
          minis.setColorAt(i, c);
        }
        minis.instanceMatrix.needsUpdate = true;
        if (minis.instanceColor) minis.instanceColor.needsUpdate = true;
        renderer.render(scene, camera);
      };
      raf = requestAnimationFrame(loop);

      cleanup = () => {
        cancelAnimationFrame(raf);
        removeEventListener('resize', resize);
        removeEventListener('pointermove', onMove);
        bin.forEach((d) => d.dispose());
        minis.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    })();

    return () => {
      disposed = true;
      cleanup();
    };
  }, [home]);

  if (home) return null;
  return <div ref={ref} className="cp-backdrop" aria-hidden />;
}
