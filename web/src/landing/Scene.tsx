'use client';

import { useEffect, useRef } from 'react';
import { scene as state, type SceneValues } from './sceneState';

/**
 * One fixed, full-screen WebGL canvas behind the whole landing page: a stadium
 * of points, one per seat. Everything it does is driven by `sceneState`:
 * born from a single point, half of it switching off at a time, leaning with
 * the crowd's vote, glowing while you hold, folding back into one point.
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
      const count = coarse ? 9_000 : 22_000;

      let renderer: InstanceType<typeof THREE.WebGLRenderer>;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'high-performance' });
      } catch {
        host.dataset.fallback = '1';
        state.ready = true;
        window.dispatchEvent(new Event('cp:scene'));
        return;
      }
      renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 1.6 : 2));
      host.appendChild(renderer.domElement);
      renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 200);
      const center = new THREE.Vector3(0, 4.6, -20);

      const pos = new Float32Array(count * 3);
      const seed = new Float32Array(count);
      const angle = new Float32Array(count);
      const tiers = 52;
      for (let i = 0; i < count; i++) {
        const t = Math.floor(Math.random() ** 0.8 * tiers);
        const a = (Math.random() - 0.5) * Math.PI * 1.3;
        const r = 9 + t * 0.6 + Math.random() * 0.25;
        pos[i * 3] = Math.sin(a) * r * 1.35;
        pos[i * 3 + 1] = t * 0.33 + Math.random() * 0.12;
        pos[i * 3 + 2] = -Math.cos(a) * r;
        seed[i] = Math.random();
        angle[i] = a;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
      geo.setAttribute('aAngle', new THREE.BufferAttribute(angle, 1));

      const uniforms = {
        uTime: { value: 0 },
        uBirth: { value: 0 },
        uLit: { value: 1 },
        uTwist: { value: 0 },
        uPulse: { value: 0 },
        uCollapse: { value: 0 },
        uHue: { value: 0 },
        uPointer: { value: 0 },
        uRipple: { value: 0 },
        uCenter: { value: center },
        uScale: { value: renderer.getPixelRatio() },
      };
      const mat = new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          attribute float aSeed;
          attribute float aAngle;
          uniform float uTime, uBirth, uLit, uTwist, uPulse, uCollapse, uHue, uPointer, uRipple, uScale;
          uniform vec3 uCenter;
          varying vec3 vColor;
          varying float vAlpha;
          void main() {
            vec3 p = position;
            // Stadium wave; it runs the way the crowd leans.
            float dir = 1.0 + uTwist * 2.0;
            float wave = smoothstep(0.35, 0.0, abs(sin(aAngle * 1.6 - uTime * 0.9 * dir)));
            float ripple = uRipple * smoothstep(0.5, 0.0, abs(aAngle - uPointer)) * (0.6 + 0.4 * sin(uTime * 8.0 + aSeed * 6.0));
            p.y += wave * 0.35 + ripple * 0.45 + uPulse * 0.25 * sin(uTime * 6.0 + aSeed * 20.0);
            // The vote: the whole bowl shears toward the winning side.
            p.x += uTwist * (p.y * 0.55 + 1.5);
            // Born from one point: each seat flies out from the centre at its own moment.
            float b = smoothstep(aSeed * 0.6, aSeed * 0.6 + 0.4, uBirth);
            p = mix(uCenter, p, b);
            // Finale: everything folds back into one point.
            float c = smoothstep(aSeed * 0.5, aSeed * 0.5 + 0.5, uCollapse);
            p = mix(p, uCenter + vec3(0.0, 0.0, 0.0), c);

            float on = step(aSeed, uLit);
            float flicker = 0.75 + 0.25 * sin(uTime * (1.5 + aSeed * 3.0) + aSeed * 40.0);
            vec3 volt = vec3(0.84, 1.0, 0.23);
            vec3 sky = vec3(0.22, 0.88, 1.0);
            vec3 hot = vec3(1.0, 0.24, 0.5);
            vec3 col = mix(sky, hot, step(0.66, fract(aSeed * 7.31)));
            col = mix(col, volt, clamp(max(max(wave, ripple), uHue * step(0.5, fract(aSeed * 3.7))), 0.0, 1.0));
            col = mix(col, vec3(1.0, 0.96, 0.85), uPulse * 0.6);
            vColor = mix(hot * 0.6, col, on);
            vAlpha = (0.05 + on * (0.55 * flicker + wave * 0.45 + ripple + uPulse * 0.5)) * b * (1.0 - c * 0.35);
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_PointSize = (1.3 + on * (1.8 + wave * 2.0 + ripple * 2.5 + uPulse * 2.0) + c * 3.0) * uScale * (22.0 / -mv.z);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec3 vColor;
          varying float vAlpha;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            float a = smoothstep(0.5, 0.0, d);
            gl_FragColor = vec4(vColor, a * vAlpha);
          }
        `,
      });
      scene.add(new THREE.Points(geo, mat));

      const resize = () => {
        const w = innerWidth;
        const h = innerHeight;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.fov = w < 640 ? 72 : 55;
        camera.updateProjectionMatrix();
      };
      resize();
      addEventListener('resize', resize);

      let pointerTarget = 0;
      let rippleTarget = 0;
      const onMove = (e: PointerEvent) => {
        pointerTarget = (e.clientX / innerWidth - 0.5) * Math.PI * 1.15;
        rippleTarget = 1;
      };
      addEventListener('pointermove', onMove, { passive: true });
      addEventListener('pointerdown', onMove, { passive: true });

      const keys = Object.keys(state.current) as (keyof SceneValues)[];
      let raf = 0;
      let last = performance.now();
      const loop = (now: number) => {
        raf = requestAnimationFrame(loop);
        if (document.hidden) {
          last = now;
          return;
        }
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const k = 1 - Math.pow(0.0015, dt);
        for (const key of keys) state.current[key] += (state.target[key] - state.current[key]) * k * (key === 'birth' ? 0.45 : 1);
        const s = state.current;
        uniforms.uTime.value += dt * (reduced ? 0.25 : 1);
        uniforms.uBirth.value = s.birth;
        uniforms.uLit.value = s.lit;
        uniforms.uTwist.value = s.twist;
        uniforms.uPulse.value = s.pulse;
        uniforms.uCollapse.value = s.collapse;
        uniforms.uHue.value = s.hue;
        uniforms.uPointer.value += (pointerTarget - uniforms.uPointer.value) * k;
        uniforms.uRipple.value += (rippleTarget - uniforms.uRipple.value) * k;
        rippleTarget *= 0.96;
        // Camera: a slow drift, pulled closer by dolly, tipped toward the point in the finale.
        const z = 0.6 + (1 - s.dolly) * -6 + s.collapse * -9;
        camera.position.set(Math.sin(uniforms.uTime.value * 0.07) * 0.6, 2.2 + s.collapse * 1.8, z);
        camera.lookAt(0, 4.5, -20);
        renderer.render(scene, camera);
      };
      raf = requestAnimationFrame(loop);
      state.ready = true;
      window.dispatchEvent(new Event('cp:scene'));

      cleanup = () => {
        cancelAnimationFrame(raf);
        removeEventListener('resize', resize);
        removeEventListener('pointermove', onMove);
        removeEventListener('pointerdown', onMove);
        geo.dispose();
        mat.dispose();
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
