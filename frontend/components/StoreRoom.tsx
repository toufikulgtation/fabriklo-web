"use client";

import { useEffect, useRef, useState } from "react";
import { PRODUCTS, formatTaka, type Product } from "@/lib/catalog";

interface StoreRoomProps {
  isActive: boolean;
  onSelectProduct: (product: Product) => void;
  onExitToPage: (dir: "up" | "down") => void;
}

interface HangingNiche {
  wall: "left" | "right";
  z: number;
  width: number;
  productIds: readonly string[];
}

// Only garments & trousers hang on wall rails; cap, bag, and sneakers sit in built-in wall almari shelves!
const HANGING_NICHES: readonly HangingNiche[] = [
  { wall: "left", z: 2.3, width: 3.4, productIds: ["hoodie", "overshirt"] },
  { wall: "left", z: -2.3, width: 3.4, productIds: ["tee", "sweatshirt"] },
  { wall: "right", z: 2.3, width: 3.7, productIds: ["polo", "knit", "stripe"] },
  { wall: "right", z: -2.3, width: 3.4, productIds: ["denim", "cargo"] },
];

function createWoodFloorTexture(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  ctx.fillStyle = "#e2cfb0";
  ctx.fillRect(0, 0, 512, 512);

  const plankH = 64;
  for (let row = 0; row < 8; row++) {
    const y = row * plankH;
    ctx.fillStyle = row % 2 === 0 ? "#dfc9a6" : "#e6d4b7";
    ctx.fillRect(0, y, 512, plankH - 1);

    ctx.strokeStyle = "rgba(138, 108, 70, 0.14)";
    ctx.lineWidth = 1;
    for (let g = 0; g < 6; g++) {
      const gy = y + 8 + g * 9;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(170, gy + (g % 2 ? 2 : -2), 340, gy - 1, 512, gy);
      ctx.stroke();
    }

    ctx.fillStyle = "rgba(92, 68, 42, 0.22)";
    ctx.fillRect(0, y + plankH - 1, 512, 1.5);
    const offset = (row % 2) * 256 + 128;
    ctx.fillRect(offset % 512, y, 1.5, plankH);
  }
  return canvas;
}

/**
 * First-person 3D walkable boutique room built with Three.js:
 *  - True arched backlit FABRIKLO logo focal wall using `/brand/fabriklo-logo.png`
 *  - 4 spacious dark-walnut hanging alcoves for Tops, Layers & Bottoms
 *  - Dedicated walnut display pedestals & center oak table for Cap, Sneakers & Tote
 */
export default function StoreRoom({
  isActive,
  onSelectProduct,
  onExitToPage,
}: StoreRoomProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [hoveredProduct, setHoveredProduct] = useState<Product | null>(null);
  const [pointerLocked, setPointerLocked] = useState(false);

  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;

  const onSelectRef = useRef(onSelectProduct);
  onSelectRef.current = onSelectProduct;

  const hoveredRef = useRef<Product | null>(null);

  const walkPadRef = useRef<{ f: number; b: number; l: number; r: number }>({
    f: 0,
    b: 0,
    l: 0,
    r: 0,
  });

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;

    let cancelled = false;
    let rafId = 0;
    let cleanup: (() => void) | null = null;

    import("three")
      .then((THREE) => {
        if (cancelled) return;

        const renderer = new THREE.WebGLRenderer({
          canvas,
          antialias: true,
          powerPreference: "high-performance",
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.05;

        const scene = new THREE.Scene();
        scene.background = new THREE.Color("#ece2d0");
        scene.fog = new THREE.Fog("#ece2d0", 14, 25);

        const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 45);
        camera.position.set(0, 1.65, 5.5);
        let yaw = 0;
        let pitch = -0.02;
        camera.rotation.order = "YXZ";

        // Warm architectural lighting
        const hemiLight = new THREE.HemisphereLight("#fffaf0", "#d4bfa0", 1.18);
        scene.add(hemiLight);

        const mainDir = new THREE.DirectionalLight("#fff7e8", 0.78);
        mainDir.position.set(2, 4.4, 3);
        scene.add(mainDir);

        const archLight = new THREE.PointLight("#fff0d0", 2.0, 10, 1.4);
        archLight.position.set(0, 2.5, -5.8);
        scene.add(archLight);

        const disposables: Array<{ dispose: () => void }> = [];
        const texLoader = new THREE.TextureLoader();

        // 1. Wood Floor
        const floorTex = new THREE.CanvasTexture(createWoodFloorTexture());
        floorTex.wrapS = THREE.RepeatWrapping;
        floorTex.wrapT = THREE.RepeatWrapping;
        floorTex.repeat.set(5, 7);
        floorTex.colorSpace = THREE.SRGBColorSpace;
        disposables.push(floorTex);

        const floorGeo = new THREE.PlaneGeometry(12.2, 16.4);
        const floorMat = new THREE.MeshStandardMaterial({
          map: floorTex,
          roughness: 0.42,
          metalness: 0.04,
        });
        const floor = new THREE.Mesh(floorGeo, floorMat);
        floor.rotation.x = -Math.PI / 2;
        scene.add(floor);
        disposables.push(floorGeo, floorMat);

        // 2. Shared materials
        const wallMat = new THREE.MeshStandardMaterial({
          color: "#f3eadb",
          roughness: 0.9,
        });
        const ceilingMat = new THREE.MeshStandardMaterial({
          color: "#e9dfd0",
          roughness: 0.92,
        });
        const walnutMat = new THREE.MeshStandardMaterial({
          color: "#2c1911",
          roughness: 0.62,
        });
        const brassMat = new THREE.MeshStandardMaterial({
          color: "#cfa968",
          roughness: 0.28,
          metalness: 0.85,
        });
        const trackMat = new THREE.MeshStandardMaterial({
          color: "#1a1830",
          roughness: 0.5,
          metalness: 0.4,
        });
        const alcoveBackMat = new THREE.MeshStandardMaterial({
          color: "#fcf5e8",
          emissive: "#ffe9c4",
          emissiveIntensity: 0.44,
          roughness: 0.85,
        });
        const oakMat = new THREE.MeshStandardMaterial({
          map: floorTex,
          roughness: 0.52,
        });
        disposables.push(
          wallMat,
          ceilingMat,
          walnutMat,
          brassMat,
          trackMat,
          alcoveBackMat,
          oakMat
        );

        // Ceiling & Walls
        const ceilGeo = new THREE.PlaneGeometry(12.2, 16.4);
        const ceiling = new THREE.Mesh(ceilGeo, ceilingMat);
        ceiling.position.y = 4.6;
        ceiling.rotation.x = Math.PI / 2;
        scene.add(ceiling);
        disposables.push(ceilGeo);

        const backWallGeo = new THREE.PlaneGeometry(12.2, 4.6);
        const backWall = new THREE.Mesh(backWallGeo, wallMat);
        backWall.position.set(0, 2.3, -8.1);
        scene.add(backWall);

        const frontWall = new THREE.Mesh(backWallGeo, wallMat);
        frontWall.position.set(0, 2.3, 8.1);
        frontWall.rotation.y = Math.PI;
        scene.add(frontWall);

        const sideWallGeo = new THREE.PlaneGeometry(16.4, 4.6);
        const leftWall = new THREE.Mesh(sideWallGeo, wallMat);
        leftWall.position.set(-6.05, 2.3, 0);
        leftWall.rotation.y = Math.PI / 2;
        scene.add(leftWall);

        const rightWall = new THREE.Mesh(sideWallGeo, wallMat);
        rightWall.position.set(6.05, 2.3, 0);
        rightWall.rotation.y = -Math.PI / 2;
        scene.add(rightWall);
        disposables.push(backWallGeo, sideWallGeo);

        // Baseboards & ceiling tracks
        const baseSideGeo = new THREE.BoxGeometry(0.08, 0.16, 16.2);
        const baseL = new THREE.Mesh(baseSideGeo, walnutMat);
        baseL.position.set(-6.0, 0.08, 0);
        scene.add(baseL);
        const baseR = new THREE.Mesh(baseSideGeo, walnutMat);
        baseR.position.set(6.0, 0.08, 0);
        scene.add(baseR);
        disposables.push(baseSideGeo);

        const trackGeo = new THREE.BoxGeometry(0.08, 0.06, 13.5);
        [-3.4, 3.4].forEach((tx) => {
          const track = new THREE.Mesh(trackGeo, trackMat);
          track.position.set(tx, 4.55, -0.5);
          scene.add(track);
        });
        disposables.push(trackGeo);

        // 3. True Arched Backlit FABRIKLO Logo Focal Wall (z = -8.04)
        const archW = 3.4;
        const archRectH = 1.95;
        const archR = archW / 2;

        const archShape = new THREE.Shape();
        archShape.moveTo(-archR, 0);
        archShape.lineTo(archR, 0);
        archShape.lineTo(archR, archRectH);
        archShape.absarc(0, archRectH, archR, 0, Math.PI, false);
        archShape.closePath();

        const archGeo = new THREE.ShapeGeometry(archShape, 36);
        const archPanel = new THREE.Mesh(archGeo, alcoveBackMat);
        archPanel.position.set(0, 0.12, -8.02);
        scene.add(archPanel);

        // Outer walnut arch trim
        const trimShape = new THREE.Shape();
        const tr = archR + 0.14;
        trimShape.moveTo(-tr, 0);
        trimShape.lineTo(tr, 0);
        trimShape.lineTo(tr, archRectH);
        trimShape.absarc(0, archRectH, tr, 0, Math.PI, false);
        trimShape.closePath();
        const trimGeo = new THREE.ShapeGeometry(trimShape, 36);
        const trimMesh = new THREE.Mesh(trimGeo, walnutMat);
        trimMesh.position.set(0, 0.08, -8.05);
        scene.add(trimMesh);

        // Real Fabriklo logo asset mounted inside the glowing arch
        const logoTex = texLoader.load("/brand/fabriklo-logo.png");
        logoTex.colorSpace = THREE.SRGBColorSpace;
        const logoMat = new THREE.MeshStandardMaterial({
          map: logoTex,
          transparent: true,
          alphaTest: 0.08,
          roughness: 0.5,
        });
        const logoGeo = new THREE.PlaneGeometry(2.15, 1.6);
        const logoMesh = new THREE.Mesh(logoGeo, logoMat);
        logoMesh.position.set(0, 2.02, -7.96);
        scene.add(logoMesh);
        disposables.push(archGeo, trimGeo, logoTex, logoMat, logoGeo);

        // 4. Center Oak Display Table + Folded Cloth Stacks
        const tableTopGeo = new THREE.BoxGeometry(2.7, 0.1, 1.35);
        const tableBaseGeo = new THREE.BoxGeometry(1.5, 0.78, 0.78);
        const tableBase = new THREE.Mesh(tableBaseGeo, oakMat);
        tableBase.position.set(0, 0.39, -4.4);
        scene.add(tableBase);

        const tableTop = new THREE.Mesh(tableTopGeo, oakMat);
        tableTop.position.set(0, 0.83, -4.4);
        scene.add(tableTop);

        const stackColors = ["#171544", "#0a624a", "#ef3f37", "#b71e48"];
        const stackGeo = new THREE.BoxGeometry(0.42, 0.1, 0.34);
        stackColors.forEach((hex, idx) => {
          const sm = new THREE.MeshStandardMaterial({
            color: hex,
            roughness: 0.85,
          });
          const stack = new THREE.Mesh(stackGeo, sm);
          stack.position.set(
            -0.78 + idx * 0.52,
            0.93,
            -4.4 + (idx % 2 === 0 ? 0.1 : -0.1)
          );
          stack.rotation.y = (idx - 1.5) * 0.08;
          scene.add(stack);
          disposables.push(sm);
        });
        disposables.push(tableTopGeo, tableBaseGeo, stackGeo);

        // Interactive product meshes list
        const productById = new Map(PRODUCTS.map((p) => [p.id, p]));
        const interactiveMeshes: Array<{
          mesh: InstanceType<typeof THREE.Mesh>;
          product: Product;
          sway: boolean;
          phase: number;
        }> = [];

        const addProductPlane = (
          productId: string,
          w: number,
          h: number,
          pos: [number, number, number],
          rotY: number,
          sway: boolean,
          phase: number
        ) => {
          const product = productById.get(productId);
          if (!product) return;

          const tex = texLoader.load(product.img);
          tex.colorSpace = THREE.SRGBColorSpace;
          const mat = new THREE.MeshStandardMaterial({
            map: tex,
            transparent: true,
            alphaTest: 0.12,
            side: THREE.DoubleSide,
            roughness: 0.72,
          });
          const geo = new THREE.PlaneGeometry(w, h);
          disposables.push(tex, mat, geo);

          const mesh = new THREE.Mesh(geo, mat);
          mesh.position.set(pos[0], pos[1], pos[2]);
          mesh.rotation.y = rotY;
          mesh.userData.productId = product.id;
          scene.add(mesh);

          interactiveMeshes.push({ mesh, product, sway, phase });
        };

        // 5. Built-in Walnut Wall Almari / Shelf Cabinets (flanking the FABRIKLO arch)
        const cabW = 2.05;
        const cabBackGeo = new THREE.PlaneGeometry(cabW - 0.16, 2.75);
        const cabTopBotGeo = new THREE.BoxGeometry(cabW + 0.18, 0.2, 0.56);
        const cabSideGeo = new THREE.BoxGeometry(0.18, 2.95, 0.56);
        const cabShelfGeo = new THREE.BoxGeometry(cabW - 0.12, 0.08, 0.48);
        const shoeBoxGeo = new THREE.BoxGeometry(0.46, 0.16, 0.34);
        const shoeBoxMat = new THREE.MeshStandardMaterial({
          color: "#171544",
          roughness: 0.75,
        });
        disposables.push(
          cabBackGeo,
          cabTopBotGeo,
          cabSideGeo,
          cabShelfGeo,
          shoeBoxGeo,
          shoeBoxMat
        );

        const buildWallAlmari = (cx: number) => {
          const cz = -7.82;
          const back = new THREE.Mesh(cabBackGeo, alcoveBackMat);
          back.position.set(cx, 1.72, -8.02);
          scene.add(back);

          const topBar = new THREE.Mesh(cabTopBotGeo, walnutMat);
          topBar.position.set(cx, 3.12, cz);
          scene.add(topBar);

          const botBar = new THREE.Mesh(cabTopBotGeo, walnutMat);
          botBar.position.set(cx, 0.28, cz);
          scene.add(botBar);

          const leftP = new THREE.Mesh(cabSideGeo, walnutMat);
          leftP.position.set(cx - cabW / 2, 1.7, cz);
          scene.add(leftP);

          const rightP = new THREE.Mesh(cabSideGeo, walnutMat);
          rightP.position.set(cx + cabW / 2, 1.7, cz);
          scene.add(rightP);

          // Two interior oak shelves (upper & lower compartments)
          const upperShelf = new THREE.Mesh(cabShelfGeo, oakMat);
          upperShelf.position.set(cx, 1.74, cz + 0.02);
          scene.add(upperShelf);

          const lowerShelf = new THREE.Mesh(cabShelfGeo, oakMat);
          lowerShelf.position.set(cx, 0.56, cz + 0.02);
          scene.add(lowerShelf);
        };

        // Left Almari Cabinet: Cap (upper shelf) + Tote Bag (lower shelf)
        buildWallAlmari(-3.65);
        addProductPlane("cap", 0.76, 0.66, [-3.65, 2.15, -7.76], 0.14, false, 0);
        addProductPlane("tote", 0.82, 0.88, [-3.65, 1.08, -7.76], 0.1, false, 0);

        // Right Almari Cabinet: Sneakers (upper shelf) + Display Shoe Box (lower shelf)
        buildWallAlmari(3.65);
        addProductPlane("sneakers", 0.94, 0.82, [3.65, 2.2, -7.76], -0.14, false, 0);
        const boxA = new THREE.Mesh(shoeBoxGeo, shoeBoxMat);
        boxA.position.set(3.35, 0.68, -7.78);
        boxA.rotation.y = 0.08;
        scene.add(boxA);
        const boxB = new THREE.Mesh(shoeBoxGeo, shoeBoxMat);
        boxB.position.set(3.92, 0.68, -7.8);
        boxB.rotation.y = -0.12;
        scene.add(boxB);

        // 6. Left & Right Hanging Alcoves (Tops, Layers, Bottoms only)
        const hookGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.16, 8);
        const bracketGeo = new THREE.BoxGeometry(0.24, 0.03, 0.03);
        disposables.push(hookGeo, bracketGeo);

        HANGING_NICHES.forEach((niche, nIdx) => {
          const isLeft = niche.wall === "left";
          const wallX = isLeft ? -5.98 : 5.98;
          const dir = isLeft ? 1 : -1;
          const w = niche.width;

          const backGeo = new THREE.PlaneGeometry(w - 0.16, 2.75);
          const barTopGeo = new THREE.BoxGeometry(0.32, 0.24, w + 0.16);
          const barSideGeo = new THREE.BoxGeometry(0.32, 2.98, 0.2);
          const railGeo = new THREE.CylinderGeometry(0.022, 0.022, w - 0.24, 12);
          railGeo.rotateX(Math.PI / 2);
          disposables.push(backGeo, barTopGeo, barSideGeo, railGeo);

          const back = new THREE.Mesh(backGeo, alcoveBackMat);
          back.position.set(wallX, 1.72, niche.z);
          back.rotation.y = isLeft ? Math.PI / 2 : -Math.PI / 2;
          scene.add(back);

          const topBar = new THREE.Mesh(barTopGeo, walnutMat);
          topBar.position.set(wallX + dir * 0.12, 3.14, niche.z);
          scene.add(topBar);

          const botBar = new THREE.Mesh(barTopGeo, walnutMat);
          botBar.position.set(wallX + dir * 0.12, 0.26, niche.z);
          scene.add(botBar);

          const pillarA = new THREE.Mesh(barSideGeo, walnutMat);
          pillarA.position.set(wallX + dir * 0.12, 1.7, niche.z - w / 2);
          scene.add(pillarA);

          const pillarB = new THREE.Mesh(barSideGeo, walnutMat);
          pillarB.position.set(wallX + dir * 0.12, 1.7, niche.z + w / 2);
          scene.add(pillarB);

          const railX = wallX + dir * 0.36;
          const railY = 2.66;
          const rail = new THREE.Mesh(railGeo, brassMat);
          rail.position.set(railX, railY, niche.z);
          scene.add(rail);

          [-(w - 0.34) / 2, (w - 0.34) / 2].forEach((bz) => {
            const br = new THREE.Mesh(bracketGeo, brassMat);
            br.position.set(wallX + dir * 0.22, railY, niche.z + bz);
            scene.add(br);
          });

          const count = niche.productIds.length;
          // Keep garments centered with comfortable breathing room away from the walnut pillars
          const span = count === 2 ? 1.42 : 2.25;
          niche.productIds.forEach((pid, pIdx) => {
            const offset =
              count === 1 ? 0 : -span / 2 + (pIdx / (count - 1)) * span;
            const gz = niche.z + offset;

            const hook = new THREE.Mesh(hookGeo, brassMat);
            hook.position.set(railX, railY - 0.08, gz);
            scene.add(hook);

            const isCargo = pid === "cargo";
            addProductPlane(
              pid,
              isCargo ? 0.94 : 1.06,
              isCargo ? 1.34 : 1.26,
              [railX + dir * 0.03, isCargo ? 1.82 : 1.9, gz],
              isLeft ? Math.PI / 2 : -Math.PI / 2,
              true,
              nIdx * 1.1 + pIdx * 1.5
            );
          });
        });

        // Resize observer
        const resize = () => {
          const w = host.clientWidth || 1;
          const h = host.clientHeight || 1;
          renderer.setSize(w, h, false);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
        };
        resize();
        const ro = new ResizeObserver(resize);
        ro.observe(host);

        // Input & Raycast
        const keys = new Set<string>();
        let dragging = false;
        let lastClientX = 0;
        let lastClientY = 0;
        let dragMoved = 0;
        const pointerNdc = new THREE.Vector2(0, 0);
        const raycaster = new THREE.Raycaster();

        const onKeyDown = (e: KeyboardEvent) => {
          if (!isActiveRef.current) return;
          if (
            ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(
              e.code
            )
          ) {
            keys.add(e.code);
          }
          if ((e.key === "Enter" || e.key === "e" || e.key === "E") && hoveredRef.current) {
            if (document.pointerLockElement === canvas) {
              document.exitPointerLock();
            }
            onSelectRef.current(hoveredRef.current);
          }
        };

        const onKeyUp = (e: KeyboardEvent) => {
          keys.delete(e.code);
        };

        const onPointerLockChange = () => {
          setPointerLocked(document.pointerLockElement === canvas);
        };

        const onPointerDown = (e: PointerEvent) => {
          if (!isActiveRef.current) return;
          dragging = true;
          dragMoved = 0;
          lastClientX = e.clientX;
          lastClientY = e.clientY;
        };

        const onPointerMove = (e: PointerEvent) => {
          if (!isActiveRef.current) return;
          const rect = canvas.getBoundingClientRect();
          if (rect.width && rect.height) {
            pointerNdc.set(
              ((e.clientX - rect.left) / rect.width) * 2 - 1,
              -((e.clientY - rect.top) / rect.height) * 2 + 1
            );
          }

          if (document.pointerLockElement === canvas) {
            yaw -= e.movementX * 0.0022;
            pitch = Math.max(-0.55, Math.min(0.55, pitch - e.movementY * 0.002));
          } else if (dragging) {
            const dx = e.clientX - lastClientX;
            const dy = e.clientY - lastClientY;
            dragMoved += Math.abs(dx) + Math.abs(dy);
            lastClientX = e.clientX;
            lastClientY = e.clientY;
            yaw += dx * 0.0042;
            pitch = Math.max(-0.55, Math.min(0.55, pitch + dy * 0.0032));
          }
        };

        const onPointerUp = () => {
          if (!dragging) return;
          dragging = false;

          if (dragMoved < 8 && isActiveRef.current) {
            if (hoveredRef.current) {
              if (document.pointerLockElement === canvas) {
                document.exitPointerLock();
              }
              onSelectRef.current(hoveredRef.current);
              return;
            }
            if (
              window.matchMedia("(pointer: fine)").matches &&
              document.pointerLockElement !== canvas
            ) {
              canvas.requestPointerLock?.();
            }
          }
        };

        window.addEventListener("keydown", onKeyDown);
        window.addEventListener("keyup", onKeyUp);
        document.addEventListener("pointerlockchange", onPointerLockChange);
        canvas.addEventListener("pointerdown", onPointerDown);
        window.addEventListener("pointermove", onPointerMove, { passive: true });
        window.addEventListener("pointerup", onPointerUp);

        let lastTime = performance.now();
        let elapsed = 0;
        const forwardVec = new THREE.Vector3();
        const rightVec = new THREE.Vector3();

        const animate = (now: number) => {
          if (cancelled) return;
          const dt = Math.min(0.05, (now - lastTime) / 1000);
          lastTime = now;
          elapsed += dt;

          if (isActiveRef.current) {
            const pad = walkPadRef.current;
            const moveZ =
              (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) +
              pad.f -
              ((keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) + pad.b);
            const moveX =
              (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) +
              pad.r -
              ((keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0) + pad.l);

            if (moveZ !== 0 || moveX !== 0) {
              const speed = 4.2 * dt;
              forwardVec.set(-Math.sin(yaw), 0, -Math.cos(yaw));
              rightVec.set(Math.cos(yaw), 0, -Math.sin(yaw));

              let nx =
                camera.position.x +
                (forwardVec.x * moveZ + rightVec.x * moveX) * speed;
              let nz =
                camera.position.z +
                (forwardVec.z * moveZ + rightVec.z * moveX) * speed;

              // Room wall & back pedestal bounds
              nx = Math.max(-4.55, Math.min(4.55, nx));
              nz = Math.max(-5.85, Math.min(6.4, nz));

              // Center display table collision (x: [-1.65, 1.65], z: [-5.35, -3.45])
              if (nx > -1.65 && nx < 1.65 && nz > -5.35 && nz < -3.45) {
                const dxMin = Math.abs(nx - -1.65);
                const dxMax = Math.abs(1.65 - nx);
                const dzMin = Math.abs(nz - -5.35);
                const dzMax = Math.abs(-3.45 - nz);
                const minD = Math.min(dxMin, dxMax, dzMin, dzMax);
                if (minD === dxMin) nx = -1.65;
                else if (minD === dxMax) nx = 1.65;
                else if (minD === dzMin) nz = -5.35;
                else nz = -3.45;
              }

              camera.position.x = nx;
              camera.position.z = nz;
            }
          }

          camera.rotation.y = yaw;
          camera.rotation.x = pitch;

          // Subtle cloth sway for hanging garments + hover scale for all products
          const activeHoverId = hoveredRef.current?.id;
          for (const item of interactiveMeshes) {
            if (item.sway) {
              item.mesh.rotation.z =
                Math.sin(elapsed * 1.45 + item.phase) * 0.018;
            }
            const targetScale = item.product.id === activeHoverId ? 1.07 : 1;
            const s =
              item.mesh.scale.x + (targetScale - item.mesh.scale.x) * 0.16;
            item.mesh.scale.setScalar(s);
          }

          if (isActiveRef.current) {
            const rayOrigin =
              document.pointerLockElement === canvas
                ? new THREE.Vector2(0, 0)
                : pointerNdc;
            raycaster.setFromCamera(rayOrigin, camera);
            const hits = raycaster.intersectObjects(
              interactiveMeshes.map((i) => i.mesh),
              false
            );
            const hitMesh = hits[0]?.object;
            const matched = hitMesh
              ? interactiveMeshes.find((i) => i.mesh === hitMesh)?.product ?? null
              : null;

            if (matched?.id !== hoveredRef.current?.id) {
              hoveredRef.current = matched;
              setHoveredProduct(matched);
            }
          }

          renderer.render(scene, camera);
          rafId = requestAnimationFrame(animate);
        };

        rafId = requestAnimationFrame(animate);

        cleanup = () => {
          if (rafId) cancelAnimationFrame(rafId);
          ro.disconnect();
          window.removeEventListener("keydown", onKeyDown);
          window.removeEventListener("keyup", onKeyUp);
          document.removeEventListener("pointerlockchange", onPointerLockChange);
          canvas.removeEventListener("pointerdown", onPointerDown);
          window.removeEventListener("pointermove", onPointerMove);
          window.removeEventListener("pointerup", onPointerUp);
          if (document.pointerLockElement === canvas) {
            document.exitPointerLock();
          }
          disposables.forEach((d) => d.dispose());
          renderer.dispose();
        };
      })
      .catch(() => {
        // WebGL fallback handled gracefully
      });

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, []);

  const bindPad = (dir: "f" | "b" | "l" | "r") => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.stopPropagation();
      walkPadRef.current[dir] = 1;
    },
    onPointerUp: () => {
      walkPadRef.current[dir] = 0;
    },
    onPointerLeave: () => {
      walkPadRef.current[dir] = 0;
    },
    onPointerCancel: () => {
      walkPadRef.current[dir] = 0;
    },
  });

  return (
    <div className="uz-room-3d" ref={hostRef}>
      <canvas
        ref={canvasRef}
        className="uz-room-canvas"
        aria-label="3D walkable Fabriklo boutique room"
      />

      <div
        className={`uz-crosshair${hoveredProduct ? " active" : ""}`}
        aria-hidden="true"
      />

      {isActive && (
        <div className="uz-room-top-hud">
          <div className="uz-controls-chip">
            {pointerLocked
              ? "WASD to walk · Click piece to inspect · Esc to release cursor"
              : "Click room to look (or drag) · WASD / Arrows to walk"}
          </div>
          <div className="uz-exit-actions">
            <button
              type="button"
              className="uz-exit-btn"
              onClick={() => onExitToPage("up")}
            >
              ↑ Zip Jacket
            </button>
            <button
              type="button"
              className="uz-exit-btn uz-exit-btn-primary"
              onClick={() => onExitToPage("down")}
            >
              Continue Store ↓
            </button>
          </div>
        </div>
      )}

      {isActive && hoveredProduct && (
        <button
          type="button"
          className="uz-target-hud"
          onClick={() => onSelectProduct(hoveredProduct)}
        >
          <strong>{hoveredProduct.name}</strong>
          <span>{formatTaka(hoveredProduct.price)} · Click to inspect</span>
        </button>
      )}

      {isActive && (
        <div className="uz-walk-pad" aria-label="Walk controls">
          <button
            type="button"
            className="uz-pad-btn uz-pad-up"
            aria-label="Walk forward"
            {...bindPad("f")}
          >
            ↑
          </button>
          <div className="uz-pad-mid">
            <button
              type="button"
              className="uz-pad-btn"
              aria-label="Walk left"
              {...bindPad("l")}
            >
              ←
            </button>
            <button
              type="button"
              className="uz-pad-btn"
              aria-label="Walk backward"
              {...bindPad("b")}
            >
              ↓
            </button>
            <button
              type="button"
              className="uz-pad-btn"
              aria-label="Walk right"
              {...bindPad("r")}
            >
              →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
