"use client";

import { useEffect, useRef, useState } from "react";
import type { Product } from "@/lib/catalog";

interface ThreeGarmentViewerProps {
  product: Product;
  angleDegRef: React.MutableRefObject<number>;
  onStatusChange?: (status: "loading" | "ready" | "error") => void;
}

/**
 * Future-ready WebGL `.glb` garment viewer.
 * Automatically mounts when a product defines `glbUrl` in `lib/catalog.ts`.
 * Uses Three.js GLTFLoader + RoomEnvironment IBL with full resource disposal.
 */
export default function ThreeGarmentViewer({
  product,
  angleDegRef,
  onStatusChange,
}: ThreeGarmentViewerProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    const glbUrl = product.glbUrl;
    const host = hostRef.current;
    if (!glbUrl || !host) return;

    let cancelled = false;
    let rafId = 0;
    let cleanup: (() => void) | null = null;

    setStatus("loading");
    onStatusChange?.("loading");

    Promise.all([
      import("three"),
      import("three/examples/jsm/loaders/GLTFLoader.js"),
      import("three/examples/jsm/environments/RoomEnvironment.js"),
    ])
      .then(([THREE, { GLTFLoader }, { RoomEnvironment }]) => {
        if (cancelled) return;

        const renderer = new THREE.WebGLRenderer({
          alpha: true,
          antialias: true,
          powerPreference: "high-performance",
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.08;
        host.innerHTML = "";
        host.appendChild(renderer.domElement);

        const scene = new THREE.Scene();
        const pmrem = new THREE.PMREMGenerator(renderer);
        const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        scene.environment = envTex;

        const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
        camera.position.set(0, 0.15, 3.6);

        const keyLight = new THREE.DirectionalLight("#fffdf7", 1.35);
        keyLight.position.set(2.5, 4, 3);
        scene.add(keyLight);

        const rimLight = new THREE.DirectionalLight("#dfe9ff", 0.75);
        rimLight.position.set(-2.5, 2, -2.5);
        scene.add(rimLight);

        const pivot = new THREE.Group();
        scene.add(pivot);

        const resize = () => {
          const w = host.clientWidth || 1;
          const h = host.clientHeight || 1;
          renderer.setSize(w, h, true);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
        };
        resize();
        const ro = new ResizeObserver(resize);
        ro.observe(host);

        const loader = new GLTFLoader();
        let disposed = false;

        loader.load(
          glbUrl,
          (gltf) => {
            if (cancelled || disposed) return;
            const model = gltf.scene;
            const box = new THREE.Box3().setFromObject(model);
            const size = box.getSize(new THREE.Vector3());
            const center = box.getCenter(new THREE.Vector3());
            const maxDim = Math.max(size.x, size.y, size.z) || 1;
            const scale = 2.0 / maxDim;
            model.scale.setScalar(scale);
            model.position.copy(center).multiplyScalar(-scale);
            pivot.add(model);

            setStatus("ready");
            onStatusChange?.("ready");

            const animate = () => {
              if (cancelled || disposed) return;
              pivot.rotation.y = (angleDegRef.current * Math.PI) / 180;
              renderer.render(scene, camera);
              rafId = requestAnimationFrame(animate);
            };
            rafId = requestAnimationFrame(animate);
          },
          undefined,
          () => {
            if (cancelled || disposed) return;
            setStatus("error");
            onStatusChange?.("error");
          }
        );

        cleanup = () => {
          disposed = true;
          if (rafId) cancelAnimationFrame(rafId);
          ro.disconnect();
          scene.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              obj.geometry.dispose();
              const mats = Array.isArray(obj.material)
                ? obj.material
                : [obj.material];
              mats.forEach((m) => m.dispose());
            }
          });
          envTex.dispose();
          pmrem.dispose();
          renderer.dispose();
          renderer.domElement.remove();
        };
      })
      .catch(() => {
        if (!cancelled) {
          setStatus("error");
          onStatusChange?.("error");
        }
      });

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [product.glbUrl, angleDegRef, onStatusChange]);

  return (
    <div
      className="glb-viewer"
      ref={hostRef}
      data-status={status}
      aria-label={`3D model view of ${product.name}`}
    >
      {status === "loading" && (
        <span className="glb-status">Loading 3D model…</span>
      )}
    </div>
  );
}
