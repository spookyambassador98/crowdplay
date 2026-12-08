'use client';

import { useEffect, useRef } from 'react';
import { scene as state, type SceneValues } from './sceneState';

const COLS = 40;
const ROWS = 25;
const N = COLS * ROWS; // 1,000 players

/**
 * One fixed WebGL canvas behind the landing page, holding one object: the
 * Button. A glossy arcade button under a beam of light. The page writes
 * targets in `sceneState`; this loop damps toward them. The button loads,
 * gets pressed, splits into 1,000 small buttons that go dark by halves, leans
 * with a vote, gathers back into one, and squashes while you hold.
 */
export function Scene() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = ref.current!;
    let disposed = false;
    let cleanup = () => {};

    (async () => {
      const [THREE, { RoomEnvironment }] = await Promise.all([import('three'), import('three/examples/jsm/environments/RoomEnvironment.js')]);
      if (disposed) return;
      const coarse = matchMedia('(pointer: coarse)').matches;
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const nav = navigator as Navigator & { deviceMemory?: number };
      const lite = coarse && ((nav.deviceMemory ?? 4) < 4 || (navigator.hardwareConcurrency ?? 8) <= 4);

      let renderer: InstanceType<typeof THREE.WebGLRenderer>;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
      } catch {
        host.dataset.fallback = '1';
        state.ready = true;
        window.dispatchEvent(new Event('cp:scene'));
        return;
      }
      renderer.setPixelRatio(lite ? 1 : Math.min(devicePixelRatio, coarse ? 1.6 : 2));
      renderer.toneMapping = THREE.NeutralToneMapping;
      renderer.toneMappingExposure = 1;
      host.appendChild(renderer.domElement);
      renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 200);
      const bin: { dispose(): void }[] = [];
      const keep = <T extends { dispose(): void }>(x: T) => (bin.push(x), x);

      const pmrem = keep(new THREE.PMREMGenerator(renderer));
      const room = new RoomEnvironment();
      scene.environment = keep(pmrem.fromScene(room, 0.04).texture);
      scene.environmentIntensity = 0.55;

      // ── Light ─────────────────────────────────────────
      scene.add(new THREE.AmbientLight(0xffffff, 0.15));
      const key = new THREE.SpotLight(0xfff4e0, 220, 40, 0.42, 0.6, 1.6);
      key.position.set(-7, 11, 5);
      scene.add(key, key.target);
      const rimPink = new THREE.PointLight(0xff3d7f, 16, 14, 1.6);
      rimPink.position.set(4, 2.5, -4);
      const rimSky = new THREE.PointLight(0x38e1ff, 12, 14, 1.6);
      rimSky.position.set(-5, 1.5, -3);
      scene.add(rimPink, rimSky);

      const soft = (stops: [number, string][], w = 256, h = 256, radial = true) => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const g = c.getContext('2d')!;
        const grd = radial ? g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2) : g.createLinearGradient(0, 0, w, 0);
        stops.forEach(([o, col]) => grd.addColorStop(o, col));
        g.fillStyle = grd;
        g.fillRect(0, 0, w, h);
        if (!radial) {
          // soften the beam's long edges
          const v = g.createLinearGradient(0, 0, 0, h);
          v.addColorStop(0, 'rgba(0,0,0,1)');
          v.addColorStop(0.5, 'rgba(0,0,0,0)');
          v.addColorStop(1, 'rgba(0,0,0,1)');
          g.globalCompositeOperation = 'destination-out';
          g.fillStyle = v;
          g.fillRect(0, 0, w, h);
        }
        return keep(new THREE.CanvasTexture(c));
      };
      const glowTex = soft([
        [0, 'rgba(255,255,255,1)'],
        [0.3, 'rgba(255,255,255,0.35)'],
        [1, 'rgba(255,255,255,0)'],
      ]);

      // ── Floor ─────────────────────────────────────────
      // A dark stage floor that fades out at the edges: no horizon line.
      const floorFade = soft([
        [0, 'rgba(255,255,255,1)'],
        [0.45, 'rgba(255,255,255,0.6)'],
        [1, 'rgba(255,255,255,0)'],
      ]);
      const floor = new THREE.Mesh(
        keep(new THREE.CircleGeometry(16, 96)),
        keep(new THREE.MeshStandardMaterial({ color: 0x08080c, roughness: 0.6, metalness: 0.4, envMapIntensity: 0.12, alphaMap: floorFade, transparent: true })),
      );
      floor.rotation.x = -Math.PI / 2;
      scene.add(floor);

      // ── The Button ────────────────────────────────────
      const button = new THREE.Group();
      scene.add(button);
      const housing = new THREE.Mesh(
        keep(new THREE.CylinderGeometry(2.35, 2.55, 0.62, 96)),
        keep(new THREE.MeshPhysicalMaterial({ color: 0x15151b, metalness: 0.85, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.2 })),
      );
      housing.position.y = 0.31;
      const chrome = new THREE.Mesh(
        keep(new THREE.TorusGeometry(2.08, 0.07, 24, 160)),
        keep(new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 1, roughness: 0.12 })),
      );
      chrome.rotation.x = Math.PI / 2;
      chrome.position.y = 0.63;
      const capGeo = (() => {
        const r = 1.85;
        const h = 0.95;
        const f = 0.32;
        const pts = [new THREE.Vector2(0.001, 0), new THREE.Vector2(r, 0), new THREE.Vector2(r, h - f)];
        for (let i = 1; i <= 12; i++) {
          const a = (i / 12) * (Math.PI / 2);
          pts.push(new THREE.Vector2(r - f + Math.cos(a) * f, h - f + Math.sin(a) * f));
        }
        // a slight dome on top
        for (let i = 1; i <= 10; i++) {
          const x = (r - f) * (1 - i / 10);
          pts.push(new THREE.Vector2(Math.max(0.001, x), h + 0.06 * Math.sin((i / 10) * (Math.PI / 2))));
        }
        return keep(new THREE.LatheGeometry(pts, 96));
      })();
      const capMat = keep(
        new THREE.MeshPhysicalMaterial({
          color: 0xc8f000,
          emissive: 0x9ccc00,
          emissiveIntensity: 0.35,
          roughness: 0.16,
          metalness: 0,
          clearcoat: 1,
          clearcoatRoughness: 0.04,
          sheen: 0,
          sheenColor: new THREE.Color(0xffffff),
          side: THREE.DoubleSide,
        }),
      );
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.y = 0.5;
      button.add(housing, chrome, cap);

      // Loading ring: a tube round the button, drawn as far as `load`.
      const ringSegs = 240;
      const ringGeo = keep(
        new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3(
            Array.from({ length: 129 }, (_, i) => {
              const a = -Math.PI / 2 + (i / 128) * Math.PI * 2;
              return new THREE.Vector3(Math.cos(a) * 2.95, 0.05, Math.sin(a) * 2.95);
            }),
          ),
          ringSegs,
          0.035,
          8,
          false,
        ),
      );
      const ringMat = keep(new THREE.MeshBasicMaterial({ color: 0xd7ff3a, toneMapped: false, transparent: true }));
      const ring = new THREE.Mesh(ringGeo, ringMat);
      button.add(ring);
      const ringBase = new THREE.Mesh(
        keep(new THREE.TorusGeometry(2.95, 0.012, 6, 200)),
        keep(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12 })),
      );
      ringBase.rotation.x = Math.PI / 2;
      ringBase.position.y = 0.05;
      button.add(ringBase);

      const pool = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: glowTex, color: 0xd7ff3a, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })));
      pool.scale.set(11, 5, 1);
      pool.position.y = 0.2;
      button.add(pool);

      // Shockwave from the press.
      const shockMat = keep(new THREE.MeshBasicMaterial({ color: 0xd7ff3a, transparent: true, opacity: 0, toneMapped: false, side: THREE.DoubleSide, depthWrite: false }));
      const shock = new THREE.Mesh(keep(new THREE.RingGeometry(0.97, 1, 128)), shockMat);
      shock.rotation.x = -Math.PI / 2;
      shock.position.y = 0.02;
      scene.add(shock);
      let shockSeen = state.shock;
      let shockT = 9;

      // ── The beam: one cone of light from above onto the button ──
      const beamAlpha = (() => {
        const c = document.createElement('canvas');
        c.width = 4;
        c.height = 256;
        const g = c.getContext('2d')!;
        const grd = g.createLinearGradient(0, 0, 0, 256);
        grd.addColorStop(0, '#000');
        grd.addColorStop(0.15, '#fff');
        grd.addColorStop(0.7, '#555');
        grd.addColorStop(1, '#000');
        g.fillStyle = grd;
        g.fillRect(0, 0, 4, 256);
        return keep(new THREE.CanvasTexture(c));
      })();
      const BEAM_LEN = 18;
      const beamGeo = keep(new THREE.CylinderGeometry(3.1, 0.25, BEAM_LEN, 64, 1, true));
      const beamMat = keep(
        new THREE.MeshBasicMaterial({ color: 0xfff6e0, alphaMap: beamAlpha, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
      );
      const beam = new THREE.Mesh(beamGeo, beamMat);
      scene.add(beam);
      const beamDir = new THREE.Vector3(-0.45, 1, 0.12).normalize();
      const UP = new THREE.Vector3(0, 1, 0);

      // ── 1,000 small buttons ───────────────────────────
      const miniGeo = keep(new THREE.CylinderGeometry(0.13, 0.15, 0.12, 20));
      miniGeo.translate(0, 0.06, 0);
      const miniMat = keep(new THREE.MeshPhysicalMaterial({ roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08, metalness: 0, envMapIntensity: 0.6 }));
      const minis = new THREE.InstancedMesh(miniGeo, miniMat, N);
      minis.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(minis);
      const grid = new Float32Array(N * 2);
      const seed = new Float32Array(N);
      const rank = new Float32Array(N);
      const order = Array.from({ length: N }, (_, i) => i).sort(() => Math.random() - 0.5);
      const SP = 0.36;
      for (let i = 0; i < N; i++) {
        const c = i % COLS;
        const r = Math.floor(i / COLS);
        grid[i * 2] = (c - (COLS - 1) / 2) * SP;
        grid[i * 2 + 1] = (r - (ROWS - 1) / 2) * SP;
        seed[i] = Math.random();
        rank[i] = (order[i] + 0.5) / N;
      }
      const VOLT = new THREE.Color(0xc8f000);
      const DARK = new THREE.Color(0x1c1c24);
      const SKY = new THREE.Color(0x38e1ff);
      const HOT = new THREE.Color(0xff3d7f);
      const tmpC = new THREE.Color();
      const tmpH = new THREE.Color();
      const m4 = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const pv = new THREE.Vector3();
      const sv = new THREE.Vector3();
      const euler = new THREE.Euler();

      // ── Frame ─────────────────────────────────────────
      let narrow = false;
      const resize = () => {
        const w = innerWidth;
        const h = innerHeight;
        narrow = w < 760;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.fov = narrow ? 44 : 34;
        camera.updateProjectionMatrix();
      };
      resize();
      addEventListener('resize', resize);
      let px = 0;
      let py = 0;
      let tpx = 0;
      let tpy = 0;
      const onMove = (e: PointerEvent) => {
        tpx = e.clientX / innerWidth - 0.5;
        tpy = e.clientY / innerHeight - 0.5;
      };
      addEventListener('pointermove', onMove, { passive: true });

      const smooth = (a: number, b: number, x: number) => {
        const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
        return t * t * (3 - 2 * t);
      };
      const keys = Object.keys(state.current) as (keyof SceneValues)[];
      const rate: Partial<Record<keyof SceneValues, number>> = { press: 3, pulse: 2.2, split: 0.8, hyper: 0.7, warp: 2.5 };
      let phase4 = 0;
      let raf = 0;
      let last = performance.now();
      let time = 0;
      const loop = (now: number) => {
        raf = requestAnimationFrame(loop);
        if (document.hidden) {
          last = now;
          return;
        }
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        time += dt * (reduced ? 0.2 : 1);
        const k = 1 - Math.pow(0.0015, dt);
        for (const key of keys) state.current[key] += (state.target[key] - state.current[key]) * Math.min(1, k * (rate[key] ?? 1));
        const s = state.current;

        // Camera: a slow breath plus pointer parallax.
        px += (tpx - px) * k;
        py += (tpy - py) * k;
        // Scroll speed bends space: the lens widens and the frame rolls a little.
        const wv = reduced ? 0 : s.warp;
        const camZ = narrow ? 17 : 13;
        camera.position.set(px * 1.2 + Math.sin(time * 0.2) * 0.3, (narrow ? 5 : 3.7) - py * 0.8, camZ);
        camera.lookAt(0, narrow ? 1.4 : 0.6, 0);
        camera.rotateZ(wv * 0.05);
        camera.fov = (narrow ? 44 : 34) + Math.abs(wv) * 9;
        camera.updateProjectionMatrix();
        // The fourth axis turns on its own, faster while you scroll.
        phase4 += dt * (reduced ? 0.05 : 0.32 + Math.abs(wv) * 2.4);

        // Where the button lives in the frame.
        const bx = narrow ? 0 : s.x * 3.6;
        const bz = narrow ? -0.5 : 0;
        const gather = 1 - smooth(0, 0.55, s.split);
        const size = s.zoom * (narrow ? 0.85 : 1) * (0.0001 + gather);
        button.position.set(bx, narrow ? 1.2 * s.zoom - 0.6 : 0, bz);
        button.scale.setScalar(size);
        button.rotation.set(-py * 0.12, px * 0.25 + Math.sin(time * 0.35) * 0.08, px * -0.05);
        button.visible = gather > 0.01;
        cap.position.y = 0.5 - s.press * 0.42 - s.pulse * 0.36;
        cap.scale.y = 1 - s.pulse * 0.12;
        capMat.emissiveIntensity = 0.3 + s.glow * 0.6 + s.pulse * 0.9 + s.press * 0.8;
        ring.geometry.setDrawRange(0, Math.floor(Math.min(1, s.load) * ringSegs) * 8 * 6);
        ringMat.opacity = 1 - smooth(0.9, 1, s.press + (s.load >= 0.999 ? 0.2 : 0)) * 0.6;
        (pool.material as InstanceType<typeof THREE.SpriteMaterial>).opacity = 0.25 + s.glow * 0.3 + s.pulse * 0.5 + s.press * 0.5;
        key.target.position.set(bx, 0, bz);
        key.intensity = 200 + s.pulse * 160;

        // Beam lands on the button.
        beam.quaternion.setFromUnitVectors(UP, beamDir);
        beam.position.set(bx, 0, bz).addScaledVector(beamDir, BEAM_LEN / 2);
        beam.scale.set(s.zoom * (narrow ? 0.85 : 1), 1, s.zoom * (narrow ? 0.85 : 1));
        beamMat.opacity = (0.09 + s.glow * 0.08 + s.pulse * 0.08) * Math.max(0.3, gather);

        // Shockwave.
        if (state.shock !== shockSeen) {
          shockSeen = state.shock;
          shockT = 0;
        }
        shockT += dt;
        const st = Math.min(1, shockT / 1.4);
        shock.position.set(bx, 0.03, bz);
        shock.scale.setScalar(3 + st * 24);
        shockMat.opacity = shockT < 1.4 ? (1 - st) ** 2 : 0;

        // The field of 1,000.
        const hy = s.hyper;
        const field = s.split > 0.002 || hy > 0.002;
        minis.visible = field;
        if (field) {
          // 4D: a Clifford torus (cos a, sin a, cos b, sin b) turned in the XW and YZ
          // planes, then projected from 4D to 3D. It turns itself inside out as it spins.
          const c1 = Math.cos(phase4);
          const s1 = Math.sin(phase4);
          const c2 = Math.cos(phase4 * 0.61 + 1);
          const s2 = Math.sin(phase4 * 0.61 + 1);
          const c3 = Math.cos(phase4 * 0.37);
          const s3 = Math.sin(phase4 * 0.37);
          const HS = narrow ? 2.1 : 2.6;
          const hcx = bx;
          const hcy = narrow ? 2.5 : 1.8;
          const stretch = 1 + Math.abs(wv) * 1.6;
          const lean = s.twist * 0.32;
          const cosL = Math.cos(lean);
          const sinL = Math.sin(lean);
          const gx = narrow ? 0 : 1.2;
          for (let i = 0; i < N; i++) {
            const t = Math.max(smooth(seed[i] * 0.45, seed[i] * 0.45 + 0.55, s.split), hy);
            let x = grid[i * 2];
            let z = grid[i * 2 + 1];
            // lean toward the vote
            [x, z] = [x * cosL - z * sinL, x * sinL + z * cosL];
            x += gx;
            const on = rank[i] < s.lit;
            const wave = s.vote * Math.max(0, Math.sin(x * 0.9 - time * 3 * (s.twist >= 0 ? 1 : -1))) * 0.25;
            const px3 = bx + (x - bx) * t;
            const pz3 = bz + (z - bz) * t;
            const py3 = Math.sin(t * Math.PI) * 2.2 + (on ? wave + 0.02 : -0.05);
            let sc = t * (on ? 1 : 0.92);
            let sy = on ? sc * stretch : sc * 0.5;
            if (hy > 0.002) {
              const a = ((i % COLS) / COLS) * Math.PI * 2;
              const b = (Math.floor(i / COLS) / ROWS) * Math.PI * 2;
              let X = Math.cos(a) * 0.7071;
              let Y = Math.sin(a) * 0.7071;
              let Z = Math.cos(b) * 0.7071;
              let W = Math.sin(b) * 0.7071;
              [X, W] = [X * c1 - W * s1, X * s1 + W * c1];
              [Y, Z] = [Y * c2 - Z * s2, Y * s2 + Z * c2];
              [Z, W] = [Z * c3 - W * s3, Z * s3 + W * c3];
              const f = 1 / (1.6 - W);
              const hx = hcx + X * f * HS;
              const hyy = hcy + Y * f * HS;
              const hz = Z * f * HS;
              pv.set(px3 + (hx - px3) * hy, py3 + (hyy - py3) * hy, pz3 + (hz - pz3) * hy);
              euler.set(a * hy, b * hy, phase4 * hy);
              const hs = 0.55 + f * 0.55;
              sc = sc + (hs - sc) * hy;
              sy = sy + (hs - sy) * hy;
            } else {
              pv.set(px3, py3, pz3);
              euler.set(0, 0, 0);
            }
            q.setFromEuler(euler);
            sv.set(sc, sy, sc);
            m4.compose(pv, q, sv);
            minis.setMatrixAt(i, m4);
            if (!on && hy < 0.5) tmpC.copy(DARK);
            else if (s.vote > 0.01) {
              const side = x - gx < -1.5 ? HOT : x - gx > 1.5 ? VOLT : SKY;
              tmpC.copy(VOLT).lerp(side, s.vote);
            } else tmpC.copy(VOLT);
            if (hy > 0.002) {
              // Colour runs round the torus: pink → sky → volt.
              const g = 0.5 + 0.5 * Math.sin((Math.floor(i / COLS) / ROWS) * Math.PI * 2 + phase4 * 0.5);
              if (g < 0.5) tmpH.copy(HOT).lerp(SKY, g * 2);
              else tmpH.copy(SKY).lerp(VOLT, (g - 0.5) * 2);
              tmpC.lerp(tmpH, hy);
            }
            minis.setColorAt(i, tmpC);
          }
          minis.instanceMatrix.needsUpdate = true;
          if (minis.instanceColor) minis.instanceColor.needsUpdate = true;
        }

        renderer.render(scene, camera);
      };
      raf = requestAnimationFrame(loop);
      state.ready = true;
      window.dispatchEvent(new Event('cp:scene'));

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
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(90%_70%_at_70%_40%,#1a1d10_0%,transparent_60%),radial-gradient(60%_50%_at_15%_10%,#1c1025_0%,transparent_60%)]"
    />
  );
}
