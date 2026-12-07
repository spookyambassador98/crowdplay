'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';

/**
 * The crowd: every point is a viewer in a stadium bowl seen from the stage.
 * A light wave travels around the tiers, the pointer sends a ripple, and the
 * share of lit seats follows the live viewer count passed in `lit` (0..1).
 * Everything moves in the vertex shader; JS only eases a few uniforms.
 */
export default function CrowdCanvas({ lit = 0.35 }: { lit?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const litRef = useRef(lit);
  litRef.current = lit;

  useEffect(() => {
    const host = ref.current!;
    const coarse = matchMedia('(pointer: coarse)').matches;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const count = coarse ? 7_000 : 16_000;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'high-performance' });
    } catch {
      return; // No WebGL: the CSS gradient behind stays as the fallback.
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 1.6 : 2));
    host.appendChild(renderer.domElement);
    renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 200);
    camera.position.set(0, 2.2, 0);
    camera.lookAt(0, 4.5, -20);

    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    const angle = new Float32Array(count);
    const tiers = 46;
    for (let i = 0; i < count; i++) {
      const t = Math.floor(Math.random() ** 0.8 * tiers);
      const a = (Math.random() - 0.5) * Math.PI * 1.25; // the bowl in front of the stage
      const r = 9 + t * 0.62 + Math.random() * 0.25;
      pos[i * 3] = Math.sin(a) * r * 1.35;
      pos[i * 3 + 1] = t * 0.34 + Math.random() * 0.12;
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
      uLit: { value: 0 },
      uPointer: { value: 0 },
      uPulse: { value: 0 },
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
        uniform float uTime, uLit, uPointer, uPulse, uScale;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          // Stadium wave: a band of raised, brighter seats circling the bowl.
          float wave = smoothstep(0.35, 0.0, abs(sin(aAngle * 1.6 - uTime * 0.9)));
          // Pointer ripple from the angle under the cursor.
          float ripple = uPulse * smoothstep(0.5, 0.0, abs(aAngle - uPointer)) * (0.6 + 0.4 * sin(uTime * 8.0 + aSeed * 6.0));
          p.y += wave * 0.35 + ripple * 0.4;
          float on = step(aSeed, uLit);
          float flicker = 0.75 + 0.25 * sin(uTime * (1.5 + aSeed * 3.0) + aSeed * 40.0);
          vec3 volt = vec3(0.84, 1.0, 0.23);
          vec3 sky = vec3(0.22, 0.88, 1.0);
          vec3 hot = vec3(1.0, 0.24, 0.5);
          vec3 c = mix(sky, hot, step(0.66, fract(aSeed * 7.31)));
          c = mix(c, volt, max(wave, ripple));
          vColor = c;
          vAlpha = (0.12 + on * 0.6 * flicker + wave * 0.5 + ripple) ;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = (1.6 + on * 1.8 + wave * 2.0 + ripple * 2.5) * uScale * (22.0 / -mv.z);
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
      const { clientWidth: w, clientHeight: h } = host;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = w < 640 ? 70 : 55;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    let pointerTarget = 0;
    let pulseTarget = 0;
    const onMove = (e: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width - 0.5;
      pointerTarget = x * Math.PI * 1.1;
      pulseTarget = 1;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onMove, { passive: true });

    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(host);

    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!visible || document.hidden) {
        last = now;
        return;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const k = 1 - Math.pow(0.0015, dt); // frame-rate independent easing
      uniforms.uTime.value += dt * (reduced ? 0.25 : 1);
      uniforms.uLit.value += (litRef.current - uniforms.uLit.value) * k * 0.6;
      uniforms.uPointer.value += (pointerTarget - uniforms.uPointer.value) * k;
      uniforms.uPulse.value += (pulseTarget - uniforms.uPulse.value) * k;
      pulseTarget *= 0.96;
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onMove);
      geo.dispose();
      mat.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return <div ref={ref} className="absolute inset-0" aria-hidden />;
}
