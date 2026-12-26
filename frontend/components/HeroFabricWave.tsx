"use client";

import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "@/lib/bag-choreography";

const VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform vec2 uMouse;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec3 p = position;

    // Multi-layered woven cloth wave computed purely on the GPU
    float waveA = sin(p.x * 0.52 + uTime * 1.05) * 0.38;
    float waveB = cos(p.z * 0.78 + uTime * 0.76) * 0.28;
    float waveC = sin((p.x + p.z) * 0.34 - uTime * 0.58) * 0.22;

    // Subtle localized ripple near the cursor in world XZ space
    vec2 cursorXZ = vec2(uMouse.x * 16.0, uMouse.y * 8.0);
    float d = length(p.xz - cursorXZ);
    float ripple = sin(d * 1.35 - uTime * 3.1) * exp(-d * 0.28) * 0.42;

    p.y += waveA + waveB + waveC + ripple;

    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float dist = max(1.0, -mvPosition.z);
    // Perspective-attenuated thread stitch size
    gl_PointSize = clamp((24.0 * uPixelRatio) / dist, 1.5, 9.0);

    // Gentle crest highlight & edge fade so the fabric dissolves into cream
    float crest = smoothstep(-0.7, 0.9, p.y);
    float edgeX = 1.0 - smoothstep(8.2, 12.2, abs(p.x));
    float edgeZ = 1.0 - smoothstep(4.2, 6.8, abs(p.z));

    vColor = mix(aColor, aColor * 1.18 + vec3(0.06, 0.04, 0.03), crest * 0.45);
    vAlpha = (0.34 + 0.32 * crest) * edgeX * edgeZ;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    // Crisp circular point sprite computed in GLSL (no CanvasTexture needed)
    vec2 uv = gl_PointCoord - vec2(0.5);
    float r = length(uv);
    if (r > 0.5) discard;
    float mask = smoothstep(0.5, 0.14, r);
    gl_FragColor = vec4(vColor, mask * vAlpha);
  }
`;

interface HeroFabricWaveProps {
  hostRef: React.RefObject<HTMLElement | null>;
}

export default function HeroFabricWave({ hostRef }: HeroFabricWaveProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = hostRef.current;
    if (!canvas || !host || prefersReducedMotion()) return;

    let cancelled = false;
    let rafId = 0;
    let cleanup: (() => void) | null = null;

    import("three")
      .then((THREE) => {
        if (cancelled) return;

        const renderer = new THREE.WebGLRenderer({
          canvas,
          alpha: true,
          antialias: true,
          powerPreference: "high-performance",
        });
        const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.75);
        renderer.setPixelRatio(pixelRatio);

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(54, 1, 0.1, 100);
        camera.position.set(0, 2.7, 11);

        const COLS = 128;
        const ROWS = 60;
        const count = COLS * ROWS;
        const positions = new Float32Array(count * 3);
        const colors = new Float32Array(count * 3);

        const palette = [
          new THREE.Color("#171544"), // navy
          new THREE.Color("#ef3f37"), // red
          new THREE.Color("#0a624a"), // green
          new THREE.Color("#b71e48"), // magenta
          new THREE.Color("#7dc28d"), // mint
        ];

        let k = 0;
        for (let j = 0; j < ROWS; j++) {
          for (let i = 0; i < COLS; i++) {
            positions[k] = (i / (COLS - 1) - 0.5) * 24;
            positions[k + 1] = 0;
            positions[k + 2] = (j / (ROWS - 1) - 0.5) * 13.5;

            // Every 13th stitch thread carries a vibrant brand accent colour
            const isAccent = (i + j * 3) % 13 === 0;
            const c = palette[isAccent ? 1 + ((i * 7 + j) % 4) : 0];
            colors[k] = c.r;
            colors[k + 1] = c.g;
            colors[k + 2] = c.b;
            k += 3;
          }
        }

        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));

        const uniforms = {
          uTime: { value: 0 },
          uPixelRatio: { value: pixelRatio },
          uMouse: { value: new THREE.Vector2(0, 0) },
        };

        const material = new THREE.ShaderMaterial({
          vertexShader: VERTEX_SHADER,
          fragmentShader: FRAGMENT_SHADER,
          uniforms,
          transparent: true,
          depthWrite: false,
        });

        const points = new THREE.Points(geometry, material);
        points.position.y = -2.8;
        scene.add(points);

        let targetX = 0;
        let targetY = 0;
        let smoothX = 0;
        let smoothY = 0;
        let isVisible = true;
        let isTabActive = !document.hidden;
        let lastTime = performance.now();
        let elapsed = 0;

        const onPointerMove = (e: PointerEvent) => {
          const rect = host.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) return;
          targetX = (e.clientX - rect.left) / rect.width - 0.5;
          targetY = (e.clientY - rect.top) / rect.height - 0.5;
        };
        host.addEventListener("pointermove", onPointerMove, { passive: true });

        const resize = () => {
          const w = host.clientWidth || 1;
          const h = host.clientHeight || 1;
          const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
          renderer.setPixelRatio(dpr);
          uniforms.uPixelRatio.value = dpr;
          renderer.setSize(w, h, false);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
        };
        resize();
        window.addEventListener("resize", resize);

        const io = new IntersectionObserver(
          (entries) => {
            isVisible = entries[0]?.isIntersecting ?? true;
            if (isVisible && isTabActive && !rafId) {
              lastTime = performance.now();
              rafId = requestAnimationFrame(animate);
            }
          },
          { threshold: 0.01 }
        );
        io.observe(host);

        const onVisibility = () => {
          isTabActive = !document.hidden;
          if (isVisible && isTabActive && !rafId) {
            lastTime = performance.now();
            rafId = requestAnimationFrame(animate);
          }
        };
        document.addEventListener("visibilitychange", onVisibility);

        const animate = (now: number) => {
          if (cancelled || !isVisible || !isTabActive) {
            rafId = 0;
            return;
          }
          const dt = Math.min(0.05, (now - lastTime) / 1000);
          lastTime = now;
          elapsed += dt;

          const lerp = 1 - Math.exp(-3.2 * dt);
          smoothX += (targetX - smoothX) * lerp;
          smoothY += (targetY - smoothY) * lerp;

          uniforms.uTime.value = elapsed;
          uniforms.uMouse.value.set(smoothX, smoothY);

          camera.position.x = smoothX * 1.6;
          camera.position.y = 2.7 - smoothY * 1.05;
          camera.lookAt(0, -0.55, 0);

          renderer.render(scene, camera);
          rafId = requestAnimationFrame(animate);
        };

        rafId = requestAnimationFrame(animate);

        cleanup = () => {
          if (rafId) cancelAnimationFrame(rafId);
          io.disconnect();
          document.removeEventListener("visibilitychange", onVisibility);
          host.removeEventListener("pointermove", onPointerMove);
          window.removeEventListener("resize", resize);
          geometry.dispose();
          material.dispose();
          renderer.dispose();
        };
      })
      .catch(() => {
        // WebGL unavailable — hero gracefully renders without the particle wave
      });

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [hostRef]);

  return <canvas ref={canvasRef} id="gl" aria-hidden="true" />;
}
