'use client';

import { useEffect, useRef } from 'react';
import { scene as state, screen, type SceneValues } from './sceneState';

const SECTORS = 16;

/**
 * One fixed WebGL canvas behind the landing page: a live arena filmed like a
 * broadcast. Stands made of points (one per seat, grouped in sectors), a field,
 * a stage with the Million Button and the host's big screen, four floodlight
 * towers. Scroll moves a crane camera along one path (`cam` 0..5); every other
 * effect is a target in `sceneState` the render loop damps toward.
 */
export function Scene() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = ref.current!;
    let disposed = false;
    let cleanup = () => {};

    (async () => {
      const THREE = await import('three');
      if (disposed) return;
      const coarse = matchMedia('(pointer: coarse)').matches;
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const nav = navigator as Navigator & { deviceMemory?: number };
      // Weak phones get a lighter arena: fewer seats, no light cones, DPR 1.
      const lite = coarse && ((nav.deviceMemory ?? 4) < 4 || (navigator.hardwareConcurrency ?? 8) <= 4);
      const count = lite ? 5_000 : coarse ? 10_000 : 24_000;

      let renderer: InstanceType<typeof THREE.WebGLRenderer>;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: !coarse, alpha: true, powerPreference: 'high-performance' });
      } catch {
        host.dataset.fallback = '1';
        state.ready = true;
        window.dispatchEvent(new Event('cp:scene'));
        return;
      }
      renderer.setPixelRatio(lite ? 1 : Math.min(devicePixelRatio, coarse ? 1.5 : 2));
      host.appendChild(renderer.domElement);
      renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';

      const scene = new THREE.Scene();
      scene.fog = new THREE.FogExp2(0x07070a, 0.0042);
      const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 600);
      const disposables: { dispose(): void }[] = [];
      const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);

      const glowTex = (() => {
        const c = document.createElement('canvas');
        c.width = c.height = 128;
        const g = c.getContext('2d')!;
        const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        grd.addColorStop(0, 'rgba(255,255,255,1)');
        grd.addColorStop(0.25, 'rgba(255,250,230,0.8)');
        grd.addColorStop(1, 'rgba(255,250,230,0)');
        g.fillStyle = grd;
        g.fillRect(0, 0, 128, 128);
        return keep(new THREE.CanvasTexture(c));
      })();

      // ── Field ─────────────────────────────────────────────
      const field = new THREE.Mesh(keep(new THREE.CircleGeometry(1, 96)), keep(new THREE.MeshBasicMaterial({ color: 0x0c0f0a })));
      field.scale.set(42, 28, 1);
      field.rotation.x = -Math.PI / 2;
      scene.add(field);
      const fieldMat = field.material as InstanceType<typeof THREE.MeshBasicMaterial>;
      const lineGeo = keep(new THREE.BufferGeometry());
      {
        const v: number[] = [];
        for (let x = -36; x <= 36; x += 6) v.push(x, 0.02, -22, x, 0.02, 22);
        for (let z = -20; z <= 20; z += 5) v.push(-38, 0.02, z, 38, 0.02, z);
        lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      }
      const lineMat = keep(new THREE.LineBasicMaterial({ color: 0xd7ff3a, transparent: true, opacity: 0.06 }));
      scene.add(new THREE.LineSegments(lineGeo, lineMat));

      // ── Stands: one point per seat, in sectors that switch off whole ──
      const pos = new Float32Array(count * 3);
      const seed = new Float32Array(count);
      const rank = new Float32Array(count);
      const angle = new Float32Array(count);
      const order = Array.from({ length: SECTORS }, (_, i) => i).sort(() => Math.random() - 0.5);
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const t = Math.floor(Math.random() ** 0.85 * 46);
        const gap = Math.abs(Math.sin(a * SECTORS * 0.5)) < 0.05 ? 1.2 : 0; // aisles between sectors
        pos[i * 3] = Math.cos(a) * (47 + t * 0.85 + gap);
        pos[i * 3 + 1] = 0.6 + t * 0.5 + Math.random() * 0.1;
        pos[i * 3 + 2] = Math.sin(a) * (33 + t * 0.85 + gap);
        const s = Math.random();
        seed[i] = s;
        rank[i] = (order[Math.floor((a / (Math.PI * 2)) * SECTORS) % SECTORS] + s) / SECTORS;
        angle[i] = a;
      }
      const crowdGeo = keep(new THREE.BufferGeometry());
      crowdGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      crowdGeo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
      crowdGeo.setAttribute('aRank', new THREE.BufferAttribute(rank, 1));
      crowdGeo.setAttribute('aAngle', new THREE.BufferAttribute(angle, 1));
      const screenCenter = new THREE.Vector3(0, 10, -14);
      const cu = {
        uTime: { value: 0 },
        uBirth: { value: 0 },
        uLit: { value: 1 },
        uTwist: { value: 0 },
        uPulse: { value: 0 },
        uCollapse: { value: 0 },
        uHue: { value: 0 },
        uLights: { value: 0 },
        uCenter: { value: screenCenter },
        uScale: { value: renderer.getPixelRatio() * (innerHeight / 900) },
      };
      const crowdMat = keep(
        new THREE.ShaderMaterial({
          uniforms: cu,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          vertexShader: /* glsl */ `
            attribute float aSeed; attribute float aRank; attribute float aAngle;
            uniform float uTime, uBirth, uLit, uTwist, uPulse, uCollapse, uHue, uLights, uScale;
            uniform vec3 uCenter;
            varying vec3 vColor; varying float vAlpha;
            void main() {
              vec3 p = position;
              // The crowd's wave runs round the bowl, the way the vote leans.
              float wave = smoothstep(0.3, 0.0, abs(sin(aAngle * 1.5 - uTime * (0.8 + uTwist * 1.6))));
              p.y += wave * 0.6 + uPulse * 0.35 * sin(uTime * 7.0 + aSeed * 30.0);
              float b = smoothstep(aSeed * 0.6, aSeed * 0.6 + 0.4, uBirth);
              p.y -= (1.0 - b) * 12.0;
              float c = smoothstep(aSeed * 0.5, aSeed * 0.5 + 0.5, uCollapse);
              p = mix(p, uCenter, c);
              float on = step(aRank, uLit);
              float light = 0.25 + 0.75 * clamp(uLights / 4.0, 0.0, 1.0);
              float flick = 0.7 + 0.3 * sin(uTime * (1.3 + aSeed * 3.0) + aSeed * 50.0);
              vec3 volt = vec3(0.84, 1.0, 0.23), sky = vec3(0.22, 0.88, 1.0), hot = vec3(1.0, 0.24, 0.5);
              vec3 col = mix(sky, hot, step(0.62, fract(aSeed * 7.31)));
              col = mix(col, volt, clamp(max(wave, uHue * step(0.5, fract(aSeed * 3.7))), 0.0, 1.0));
              col = mix(col, vec3(1.0, 0.96, 0.85), uPulse * 0.5);
              vColor = mix(vec3(0.5, 0.08, 0.2), col, on);
              vAlpha = (0.24 + on * (0.75 * flick + wave * 0.5 + uPulse * 0.4)) * b * light * (1.0 - c * 0.3);
              vec4 mv = modelViewMatrix * vec4(p, 1.0);
              gl_PointSize = min(16.0 * uScale, (2.4 + on * (2.0 + wave * 2.2 + uPulse * 2.0) + c * 2.0) * uScale * (110.0 / -mv.z));
              gl_Position = projectionMatrix * mv;
            }`,
          fragmentShader: /* glsl */ `
            varying vec3 vColor; varying float vAlpha;
            void main() {
              float d = length(gl_PointCoord - 0.5);
              gl_FragColor = vec4(vColor, smoothstep(0.5, 0.0, d) * vAlpha);
            }`,
        }),
      );
      scene.add(new THREE.Points(crowdGeo, crowdMat));

      // ── Stage, the Million Button, the host's screen ──
      const edge = (geo: ConstructorParameters<typeof THREE.EdgesGeometry>[0], color: number, opacity: number) => {
        const m = new THREE.LineSegments(keep(new THREE.EdgesGeometry(geo)), keep(new THREE.LineBasicMaterial({ color, transparent: true, opacity })));
        return m;
      };
      const stageGeo = keep(new THREE.BoxGeometry(18, 1.6, 9));
      const stage = new THREE.Mesh(stageGeo, keep(new THREE.MeshBasicMaterial({ color: 0x101016 })));
      stage.position.set(0, 0.8, -8);
      stage.add(edge(stageGeo, 0xd7ff3a, 0.5));
      scene.add(stage);

      const btnGeo = keep(new THREE.CylinderGeometry(2.4, 2.6, 1, 48));
      const btnMat = keep(new THREE.MeshBasicMaterial({ color: 0xd7ff3a }));
      const button = new THREE.Mesh(btnGeo, btnMat);
      button.position.set(0, 2.1, -6.5);
      scene.add(button);
      const btnGlow = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: glowTex, color: 0xd7ff3a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
      btnGlow.position.copy(button.position);
      btnGlow.scale.set(14, 9, 1);
      scene.add(btnGlow);

      const sc = document.createElement('canvas');
      sc.width = 1024;
      sc.height = 576;
      const sctx = sc.getContext('2d')!;
      const screenTex = keep(new THREE.CanvasTexture(sc));
      screenTex.colorSpace = THREE.SRGBColorSpace;
      const screenMesh = new THREE.Mesh(keep(new THREE.PlaneGeometry(16, 9)), keep(new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false })));
      screenMesh.position.copy(screenCenter);
      const frameGeo = keep(new THREE.PlaneGeometry(16.6, 9.6));
      screenMesh.add(edge(frameGeo, 0xf4f1ea, 0.35));
      scene.add(screenMesh);
      const screenGlow = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: glowTex, color: 0x38e1ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false })));
      screenGlow.position.copy(screenCenter).add(new THREE.Vector3(0, 0, -0.5));
      screenGlow.scale.set(40, 26, 1);
      scene.add(screenGlow);
      let drawnV = -1;
      const font = getComputedStyle(document.documentElement).getPropertyValue('--font-unbounded') || 'sans-serif';
      const mono = getComputedStyle(document.documentElement).getPropertyValue('--font-jetbrains') || 'monospace';
      const drawScreen = (t: number) => {
        const g = sctx;
        g.fillStyle = '#07070a';
        g.fillRect(0, 0, 1024, 576);
        const grd = g.createRadialGradient(512, 300, 50, 512, 300, 620);
        grd.addColorStop(0, 'rgba(56,225,255,0.18)');
        grd.addColorStop(1, 'rgba(255,61,127,0.08)');
        g.fillStyle = grd;
        g.fillRect(0, 0, 1024, 576);
        g.fillStyle = Math.sin(t * 4) > 0 ? '#ff3d7f' : '#7a1d3d';
        g.beginPath();
        g.arc(56, 52, 10, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#f4f1ea';
        g.font = `600 24px ${mono}`;
        g.textBaseline = 'middle';
        g.fillText('LIVE', 78, 53);
        g.fillStyle = 'rgba(244,241,234,0.6)';
        g.textAlign = 'right';
        g.fillText(screen.kicker, 968, 53);
        g.textAlign = 'center';
        g.fillStyle = '#f4f1ea';
        let size = 190;
        g.font = `900 ${size}px ${font}`;
        while (g.measureText(screen.big).width > 900 && size > 40) g.font = `900 ${(size -= 10)}px ${font}`;
        g.fillText(screen.big, 512, 300);
        g.fillStyle = '#d7ff3a';
        g.font = `600 26px ${mono}`;
        g.fillText(screen.sub, 512, 470);
        // scanlines
        g.fillStyle = 'rgba(0,0,0,0.18)';
        for (let y = 0; y < 576; y += 4) g.fillRect(0, y, 1024, 1);
        g.textAlign = 'left';
        screenTex.needsUpdate = true;
      };

      // ── Floodlight towers ──
      const towers: { head: InstanceType<typeof THREE.Sprite>; cone: InstanceType<typeof THREE.Mesh> | null; lamps: InstanceType<typeof THREE.Mesh> }[] = [];
      const towerSpots = [
        [-58, -40],
        [58, -40],
        [58, 40],
        [-58, 40],
      ];
      const poleGeo = keep(new THREE.CylinderGeometry(0.35, 0.6, 38, 8));
      const poleMat = keep(new THREE.MeshBasicMaterial({ color: 0x1a1a22 }));
      const lampGeo = keep(new THREE.PlaneGeometry(9, 4.5, 6, 3));
      const coneGeo = keep(new THREE.ConeGeometry(16, 70, 40, 1, true));
      coneGeo.translate(0, -35, 0);
      towerSpots.forEach(([x, z], i) => {
        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.set(x, 19, z);
        scene.add(pole);
        const top = new THREE.Vector3(x, 39, z);
        const lamps = new THREE.Mesh(lampGeo, keep(new THREE.MeshBasicMaterial({ color: 0x222228, wireframe: true, transparent: true })));
        lamps.position.copy(top);
        lamps.lookAt(0, 0, 0);
        scene.add(lamps);
        const head = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: glowTex, color: 0xfff6dc, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })));
        head.position.copy(top);
        head.scale.set(26, 18, 1);
        scene.add(head);
        let cone: InstanceType<typeof THREE.Mesh> | null = null;
        if (!lite) {
          cone = new THREE.Mesh(
            coneGeo,
            keep(new THREE.MeshBasicMaterial({ color: 0xfff3d0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.FrontSide, fog: false })),
          );
          cone.position.copy(top);
          const aim = new THREE.Vector3(x * 0.15, 0, z * 0.15).sub(top).normalize();
          cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), aim);
          scene.add(cone);
        }
        towers.push({ head, cone, lamps });
        void i;
      });

      // ── Crowd vs Host: a runner on the field, walls dropped in its lanes ──
      const runner = new THREE.Group();
      const runnerCore = new THREE.Mesh(keep(new THREE.SphereGeometry(1.3, 24, 16)), keep(new THREE.MeshBasicMaterial({ color: 0xf4f1ea })));
      runnerCore.position.y = 1.3;
      const runnerGlow = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: glowTex, color: 0xd7ff3a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
      runnerGlow.scale.set(11, 11, 1);
      runnerGlow.position.y = 0.9;
      runner.add(runnerCore, runnerGlow);
      scene.add(runner);
      const wallGeo = keep(new THREE.BoxGeometry(4, 1.6, 0.5));
      const wallMat = keep(new THREE.MeshBasicMaterial({ color: 0xff3d7f, transparent: true, opacity: 0.85 }));
      const walls = [
        [-6, 4],
        [6, -4],
        [0, -12],
        [-6, -18],
      ].map(([x, z]) => {
        const w = new THREE.Mesh(wallGeo, wallMat);
        w.position.set(x, 0.8, z + 16);
        w.add(edge(wallGeo, 0xffffff, 0.6));
        scene.add(w);
        return w;
      });

      // ── Crane path ──
      const P = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
      const camPath = new THREE.CatmullRomCurve3([P(0, 72, 104), P(14, 34, 14), P(0, 11, 27), P(-20, 9, 22), P(-30, 52, 62), P(0, 10, 1.5)], false, 'centripetal');
      const lookPath = new THREE.CatmullRomCurve3([P(0, 2, -4), P(-18, 12, -48), P(0, 1, 2), P(0, 5, -8), P(0, 6, -8), P(0, 10, -14)], false, 'centripetal');
      const camPos = new THREE.Vector3();
      const lookAt = new THREE.Vector3();

      const resize = () => {
        const w = innerWidth;
        const h = innerHeight;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.fov = w < h ? 68 : 50;
        camera.updateProjectionMatrix();
        cu.uScale.value = renderer.getPixelRatio() * (h / 900);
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

      const keys = Object.keys(state.current) as (keyof SceneValues)[];
      const rate: Partial<Record<keyof SceneValues, number>> = { birth: 0.45, lights: 0.35, cam: 0.7 };
      let raf = 0;
      let last = performance.now();
      let runZ = 22;
      const loop = (now: number) => {
        raf = requestAnimationFrame(loop);
        if (document.hidden) {
          last = now;
          return;
        }
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const k = 1 - Math.pow(0.0015, dt);
        for (const key of keys) state.current[key] += (state.target[key] - state.current[key]) * Math.min(1, k * (rate[key] ?? 1));
        const s = state.current;
        const time = (cu.uTime.value += dt * (reduced ? 0.25 : 1));
        cu.uBirth.value = s.birth;
        cu.uLit.value = s.lit;
        cu.uTwist.value = s.twist;
        cu.uPulse.value = s.pulse;
        cu.uCollapse.value = s.collapse;
        cu.uHue.value = s.hue;
        cu.uLights.value = s.lights;

        // Floodlights come on one tower at a time, with a stutter as they strike.
        towers.forEach((t, i) => {
          const on = Math.min(1, Math.max(0, s.lights - i));
          const strike = on > 0 && on < 1 ? (Math.sin(time * 60 + i) > 0.2 ? 1 : 0.25) : 1;
          const v = on * strike;
          (t.head.material as InstanceType<typeof THREE.SpriteMaterial>).opacity = v;
          (t.lamps.material as InstanceType<typeof THREE.MeshBasicMaterial>).color.setRGB(0.13 + v * 0.87, 0.13 + v * 0.83, 0.15 + v * 0.7);
          if (t.cone) (t.cone.material as InstanceType<typeof THREE.MeshBasicMaterial>).opacity = v * 0.014;
        });
        const L = Math.min(1, s.lights / 4);
        fieldMat.color.setRGB(0.03 + L * 0.025, 0.035 + L * 0.045, 0.03 + L * 0.01);
        lineMat.opacity = 0.03 + L * 0.07;

        // Button: squashes and glows while you hold.
        button.scale.y = 1 - s.pulse * 0.45;
        button.position.y = 2.1 - s.pulse * 0.22;
        (btnGlow.material as InstanceType<typeof THREE.SpriteMaterial>).opacity = 0.25 + s.pulse * 0.75 + s.hue * 0.2;
        (screenGlow.material as InstanceType<typeof THREE.SpriteMaterial>).opacity = 0.15 + L * 0.25;

        // Runner: runs the field on a loop, steered by the vote.
        const runVis = Math.max(0, 1 - Math.abs(s.cam - 2) * 1.2);
        runZ -= dt * 9;
        if (runZ < -6) runZ = 22;
        runner.position.set(s.twist * 7.5, 0, runZ);
        runner.visible = runVis > 0.02;
        walls.forEach((w) => {
          w.visible = runner.visible;
          w.scale.y = runVis;
        });

        if (screen.v !== drawnV || Math.floor(time * 2) !== Math.floor((time - dt) * 2)) {
          drawnV = screen.v;
          drawScreen(time);
        }

        // Crane camera: one path; idle drift and pointer parallax on top.
        const u = Math.min(1, Math.max(0, s.cam / 5));
        camPath.getPoint(u, camPos);
        lookPath.getPoint(u, lookAt);
        px += (tpx - px) * k;
        py += (tpy - py) * k;
        const air = Math.max(0, 1 - s.cam);
        const sway = reduced ? 0 : 1;
        camPos.x += (Math.sin(time * 0.12) * 18 * air + px * 4) * sway;
        camPos.y += (-py * 2.5) * sway;
        camera.position.copy(camPos);
        camera.lookAt(lookAt);
        renderer.render(scene, camera);
      };
      drawScreen(0);
      raf = requestAnimationFrame(loop);
      state.ready = true;
      window.dispatchEvent(new Event('cp:scene'));

      cleanup = () => {
        cancelAnimationFrame(raf);
        removeEventListener('resize', resize);
        removeEventListener('pointermove', onMove);
        disposables.forEach((d) => d.dispose());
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
      className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(120%_70%_at_50%_100%,#1b1f0a_0%,transparent_60%),radial-gradient(80%_60%_at_80%_10%,#2a0f1d_0%,transparent_60%)]"
    />
  );
}
