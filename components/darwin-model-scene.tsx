'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import type { DarwinMode } from './darwin-companion';

type DarwinAsset = Awaited<ReturnType<GLTFLoader['loadAsync']>>;
type EyeState = { mesh: THREE.Mesh; scale: THREE.Vector3; position: THREE.Vector3 };

let darwinAsset: Promise<DarwinAsset> | null = null;

/** While working, Darwin searches with the loupe and then taps a button, over and over. */
const WORK_SEARCH_SECONDS = 4;
const WORK_CYCLE_SECONDS = 7;

function loadDarwinAsset() {
  if (!darwinAsset) {
    let timeout = 0;
    const request = new GLTFLoader().loadAsync('/darwin/darwin-v8-mascot.glb');
    const loadTimeout = new Promise<never>((_resolve, reject) => {
      timeout = window.setTimeout(() => reject(new Error('O modelo 3D excedeu 30 segundos de carregamento.')), 30_000);
    });
    darwinAsset = Promise.race([request, loadTimeout])
      .catch((error: unknown) => {
        darwinAsset = null;
        throw error;
      })
      .finally(() => window.clearTimeout(timeout));
  }
  return darwinAsset;
}

function addModelOutlines(root: THREE.Object3D, geometries: THREE.BufferGeometry[], materials: THREE.Material[]) {
  const meshes: THREE.Mesh[] = [];
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.isMesh && !mesh.name.toLowerCase().includes('toon outline')) meshes.push(mesh);
  });

  meshes.forEach((mesh) => {
    const name = mesh.name.replaceAll('_', ' ').toLowerCase();
    if (!/darwin convex capsule shell|sculpted porcelain visor bezel|fine warm visor seam|convex forest glass visor|hand socket|green hand module|sprout leaf/.test(name)) return;
    const sourceGeometry = mesh.geometry;
    if (!sourceGeometry.boundingBox) sourceGeometry.computeBoundingBox();
    const bounds = sourceGeometry.boundingBox;
    if (!bounds || bounds.getSize(new THREE.Vector3()).length() < 0.08) return;

    const geometry = sourceGeometry.clone();
    const center = bounds.getCenter(new THREE.Vector3());
    const positions = geometry.attributes.position;
    for (let index = 0; index < positions.count; index += 1) {
      positions.setXYZ(
        index,
        center.x + (positions.getX(index) - center.x) * 1.014,
        center.y + (positions.getY(index) - center.y) * 1.014,
        center.z + (positions.getZ(index) - center.z) * 1.014,
      );
    }
    positions.needsUpdate = true;
    geometry.computeVertexNormals();

    const outlineColor = /visor|forest display|hand module|sprout/i.test(mesh.name) ? '#173a26' : '#785332';
    const material = new THREE.MeshBasicMaterial({
      color: outlineColor,
      side: THREE.BackSide,
      depthWrite: false,
      toneMapped: false,
    });
    const outline = new THREE.Mesh(geometry, material);
    outline.name = 'toon outline';
    outline.renderOrder = -1;
    mesh.add(outline);
    geometries.push(geometry);
    materials.push(material);
  });
}

function createLoupe(THREERef: typeof THREE, hand: THREE.Object3D, gradient: THREE.DataTexture) {
  const rig = new THREERef.Group();
  rig.name = 'Darwin research loupe';
  rig.scale.setScalar(1.35);

  const bronze = new THREERef.MeshToonMaterial({ color: '#bd713a', gradientMap: gradient });
  const gold = new THREERef.MeshToonMaterial({ color: '#edb45f', gradientMap: gradient });
  const green = new THREERef.MeshToonMaterial({ color: '#528248', gradientMap: gradient });
  const lens = new THREERef.MeshToonMaterial({ color: '#b8e8d2', transparent: true, opacity: 0.42, gradientMap: gradient, side: THREERef.DoubleSide });
  const grip = new THREERef.Mesh(new THREERef.SphereGeometry(0.075, 10, 8), green);
  grip.position.set(0.04, 0, 0.18);
  rig.add(grip);

  const lensCenter = new THREERef.Vector3(1.2, 0.3, 0.44);
  const handleStart = new THREERef.Vector3(0.04, 0, 0.18);
  const handleEnd = lensCenter.clone().add(new THREERef.Vector3(-0.15, -0.02, 0));
  const handleAxis = handleEnd.clone().sub(handleStart);
  const handle = new THREERef.Mesh(new THREERef.CylinderGeometry(0.042, 0.052, handleAxis.length(), 10), bronze);
  handle.position.copy(handleStart).add(handleEnd).multiplyScalar(0.5);
  handle.quaternion.setFromUnitVectors(new THREERef.Vector3(0, 1, 0), handleAxis.normalize());
  rig.add(handle);

  const rim = new THREERef.Mesh(new THREERef.TorusGeometry(0.34, 0.035, 8, 32), gold);
  rim.position.copy(lensCenter);
  rim.position.z += 0.018;
  rig.add(rim);
  const glass = new THREERef.Mesh(new THREERef.CircleGeometry(0.28, 36), lens);
  glass.position.copy(lensCenter);
  rig.add(glass);
  const glint = new THREERef.Mesh(new THREERef.SphereGeometry(0.018, 8, 6), new THREERef.MeshBasicMaterial({ color: '#f4fff8', toneMapped: false }));
  glint.position.copy(lensCenter).add(new THREERef.Vector3(-0.045, 0.055, 0.035));
  rig.add(glint);
  hand.add(rig);
  return rig;
}

export function DarwinModelScene({ mode, onUnavailable }: { mode: DarwinMode; onUnavailable: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hostRef = useRef<HTMLSpanElement>(null);
  const modeRef = useRef(mode);
  const visibleRef = useRef(false);
  const reducedMotionRef = useRef(false);
  const modeChangedAtRef = useRef(performance.now());
  const applyAppearanceRef = useRef<(nextMode: DarwinMode) => void>(() => undefined);
  const applyAnimationRef = useRef<(nextMode: DarwinMode) => void>(() => undefined);
  const startAnimationRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    modeRef.current = mode;
    modeChangedAtRef.current = performance.now();
    applyAppearanceRef.current(mode);
    applyAnimationRef.current(mode);
    startAnimationRef.current();
  }, [mode]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = hostRef.current;
    if (!canvas || !host) return;

    let disposed = false;
    let frame = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let scene: THREE.Scene | null = null;
    let camera: THREE.PerspectiveCamera | null = null;
    let actor: THREE.Group | null = null;
    let eyes: EyeState[] = [];
    const baseColors = new Map<THREE.Material, THREE.Color>();
    const baseEmissiveColors = new Map<THREE.MeshStandardMaterial, THREE.Color>();
    const outlineGeometries: THREE.BufferGeometry[] = [];
    const outlineMaterials: THREE.Material[] = [];
    const eyeMaterials: THREE.Material[] = [];
    const shellMaterials: THREE.Material[] = [];
    const bezelMaterials: THREE.Material[] = [];
    const visorMaterials: THREE.Material[] = [];
    let leftHand: THREE.Object3D | null = null;
    let leftHandBaseY = 0;
    let loupe: THREE.Group | null = null;
    let mixer: THREE.AnimationMixer | null = null;
    let targetNodes: THREE.Object3D[] = [];
    let gradient: THREE.DataTexture | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let intersectionObserver: IntersectionObserver | null = null;
    let nextFrameTimer = 0;
    let previousFrameAt = 0;
    let cameraDistance = 0;
    let tapping = false;
    let setTapping: (next: boolean) => void = () => undefined;
    let interactionCameraDistance = 0;
    let pointerX = 0;
    let pointerY = 0;
    let pointerActive = false;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotionRef.current = reducedMotion.matches;

    const renderStatic = () => {
      if (renderer && scene && camera) renderer.render(scene, camera);
    };

    const stop = () => {
      if (frame) window.cancelAnimationFrame(frame);
      if (nextFrameTimer) window.clearTimeout(nextFrameTimer);
      frame = 0;
      nextFrameTimer = 0;
    };

    const modelCleanup = () => {
      mixer?.stopAllAction();
      if (mixer) mixer.uncacheRoot(mixer.getRoot());
      baseColors.forEach((_color, material) => material.dispose());
      outlineGeometries.forEach((geometry) => geometry.dispose());
      outlineMaterials.forEach((material) => material.dispose());
      loupe?.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((material) => material.dispose());
      });
    };

    const scheduleNextFrame = (interval: number) => {
      nextFrameTimer = window.setTimeout(() => {
        nextFrameTimer = 0;
        frame = window.requestAnimationFrame(renderFrame);
      }, interval);
    };

    const renderFrame = (now: number) => {
      frame = 0;
      nextFrameTimer = 0;
      if (disposed || !renderer || !scene || !camera || !actor) return;
      const seconds = now / 1000;
      const elapsed = Math.max(0, (now - modeChangedAtRef.current) / 1000);
      const activeMode = modeRef.current;
      const attention = activeMode === 'attention';
      const thinking = activeMode === 'thinking' || activeMode === 'queued';
      const working = activeMode === 'working';
      const complete = activeMode === 'complete';
      const blinkCycle = (seconds + 0.3) % (working ? 4.1 : 4.5);
      const blink = reducedMotionRef.current ? 0 : blinkCycle < 0.19 ? Math.sin(Math.PI * blinkCycle / 0.19) : 0;
      const happyBounce = complete && elapsed < 0.62 ? Math.sin(Math.PI * elapsed / 0.62) : 0;
      const candidateNod = complete && elapsed > 0.45 && elapsed < 1.2 ? Math.sin(Math.PI * (elapsed - 0.45) / 0.75) : 0;
      const breath = reducedMotionRef.current ? 0 : Math.sin(seconds * (working ? 4 : thinking ? 2.4 : 2)) * (working ? 0.025 : 0.016);

      actor.position.y = breath + happyBounce * 0.04 + candidateNod * 0.018;
      if (working && !reducedMotionRef.current) setTapping(elapsed % WORK_CYCLE_SECONDS >= WORK_SEARCH_SECONDS);
      const followX = pointerActive ? pointerX : 0;
      const followY = pointerActive ? pointerY : 0;
      // Facing the viewer by default; the head leans toward the cursor like in the gallery.
      actor.rotation.y = working ? 0.5 + Math.sin(elapsed * 0.9) * 0.04 + followX * 0.03
        : attention ? Math.sin(seconds * 9) * 0.012 + followX * 0.04
          : followX * 0.16 + (reducedMotionRef.current ? 0 : Math.sin(seconds * 0.6) * 0.012);
      actor.rotation.x = (thinking ? (elapsed < 3.2 ? -0.09 : -0.015) : candidateNod * 0.045) - followY * 0.06;
      actor.rotation.z = thinking ? -0.018 : complete ? happyBounce * 0.012 : working ? -0.01 : 0;
      actor.scale.setScalar(actor.userData.baseScale * (1 + happyBounce * 0.005));

      if (loupe) loupe.rotation.z = working && !reducedMotionRef.current ? Math.sin(elapsed * 2.2) * 0.22 : 0;

      const gazeX = working && !reducedMotionRef.current ? 0.17 * Math.sin((elapsed % 4.8) / 4.8 * Math.PI * 2) : thinking ? 0.015 : 0;
      const gazeY = thinking ? 0.2 : 0;
      eyes.forEach(({ mesh, scale, position }) => {
        mesh.position.x = position.x + (pointerActive ? pointerX * 0.12 : gazeX);
        mesh.position.y = position.y + (pointerActive ? pointerY * 0.08 : gazeY);
        mesh.scale.set(scale.x, scale.y * (attention ? 1.18 : complete && elapsed < 0.42 ? 0.72 : 1 - blink * 0.94), scale.z);
      });

      camera.position.z = working ? interactionCameraDistance : cameraDistance;
      const delta = previousFrameAt ? Math.min((now - previousFrameAt) / 1000, 0.12) : 0;
      previousFrameAt = now;
      mixer?.update(delta);
      renderStatic();

      if (!reducedMotionRef.current && visibleRef.current && document.visibilityState === 'visible') {
        scheduleNextFrame(thinking || working || (complete && elapsed < 1.5) ? 40 : 100);
      } else frame = 0;
    };

    const startAnimation = () => {
      if (disposed || frame || nextFrameTimer || reducedMotionRef.current || !visibleRef.current || document.visibilityState !== 'visible') return;
      frame = window.requestAnimationFrame(renderFrame);
    };
    startAnimationRef.current = startAnimation;

    const onMotionChange = () => {
      reducedMotionRef.current = reducedMotion.matches;
      stop();
      if (reducedMotionRef.current) pointerActive = false;
      if (!reducedMotionRef.current && visibleRef.current) {
        pointerActive = false;
        applyAnimationRef.current(modeRef.current);
        startAnimation();
      }
      else {
        mixer?.stopAllAction();
        if (actor) {
          actor.position.y = 0;
          actor.rotation.set(0, modeRef.current === 'working' ? 0.5 : 0, 0);
          actor.scale.setScalar(actor.userData.baseScale);
        }
        if (leftHand) leftHand.position.y = leftHandBaseY;
        eyes.forEach(({ mesh, scale, position }) => {
          mesh.position.copy(position);
          mesh.scale.copy(scale);
        });
        renderStatic();
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') stop();
      else if (!reducedMotionRef.current && visibleRef.current && !frame) startAnimation();
      else renderStatic();
    };
    const onPointerMove = (event: PointerEvent) => {
      if (reducedMotionRef.current || event.pointerType !== 'mouse') return;
      const rect = host.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      // Relative to the mascot's center so Darwin follows the cursor anywhere on the page.
      const reach = Math.max(rect.width, 240);
      pointerX = THREE.MathUtils.clamp((event.clientX - (rect.left + rect.width / 2)) / reach, -1, 1);
      pointerY = THREE.MathUtils.clamp(-(event.clientY - (rect.top + rect.height / 2)) / reach, -1, 1);
      pointerActive = true;
      startAnimation();
    };
    const onPointerLeave = () => {
      if (!pointerActive) return;
      pointerActive = false;
      startAnimation();
    };

    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.setClearColor(0x000000, 0);
      scene = new THREE.Scene();
      scene.background = null;
      camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
      scene.add(new THREE.HemisphereLight(0xffe5c2, 0x527048, 1.35));
      const keyLight = new THREE.DirectionalLight(0xffffff, 2);
      keyLight.position.set(-4, 7, 8);
      scene.add(keyLight);
      const fillLight = new THREE.DirectionalLight(0xd7ffad, 0.5);
      fillLight.position.set(5, 0, 4);
      scene.add(fillLight);
      const rimLight = new THREE.DirectionalLight(0xb8f79b, 0.75);
      rimLight.position.set(-4, -2, -5);
      scene.add(rimLight);
    } catch (error) {
      renderer?.dispose();
      renderer?.forceContextLoss();
      if (process.env.NODE_ENV === 'development') console.error('[Darwin] Não foi possível iniciar o renderizador WebGL.', error);
      onUnavailable();
      return;
    }

    void loadDarwinAsset().then((gltf) => {
      if (disposed || !scene || !camera) return;
      const model = cloneSkeleton(gltf.scene);
      model.updateMatrixWorld(true);

      const palette = new Uint8Array([34, 62, 112, 188, 255]);
      gradient = new THREE.DataTexture(palette, 5, 1, THREE.RedFormat);
      gradient.minFilter = THREE.NearestFilter;
      gradient.magFilter = THREE.NearestFilter;
      gradient.generateMipmaps = false;
      gradient.needsUpdate = true;

      model.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        const sourceIsArray = Array.isArray(mesh.material);
        const originalMaterials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const objectName = object.name.replaceAll('_', ' ').toLowerCase();
        const converted = originalMaterials.map((original) => {
          const materialName = `${original.name} ${objectName}`.toLowerCase();
          // Same cel-shaded look as the Darwin gallery (mascote-v8.html).
          const baseColor = (original as THREE.MeshStandardMaterial).color?.clone() ?? new THREE.Color('#f2d9b9');
          let material: THREE.Material;
          if (materialName.includes('mint eyes')) {
            material = new THREE.MeshBasicMaterial({ color: '#92ffc0', toneMapped: false });
          } else {
            const toon = new THREE.MeshToonMaterial({ color: baseColor, gradientMap: gradient });
            if (materialName.includes('forest display')) toon.color.set('#0b2615');
            if (materialName.includes('warm ivory shell')) toon.color.set('#f7f7f2');
            if (materialName.includes('raised porcelain bezel')) toon.color.set('#ffffff');
            if (materialName.includes('fine warm visor seam')) toon.color.set('#d5d3c9');
            if (materialName.includes('floating green') || materialName.includes('hand module')) toon.color.set('#23723a');
            if (materialName.includes('sprout leaf')) toon.color.offsetHSL(0, 0.12, 0.045);
            material = toon;
          }
          if ('color' in material && material.color instanceof THREE.Color) baseColors.set(material, material.color.clone());
          if (materialName.includes('mint eyes')) eyeMaterials.push(material);
          if (objectName.includes('darwin convex capsule shell') || objectName.includes('hand socket side volume')) shellMaterials.push(material);
          if (objectName.includes('sculpted porcelain visor bezel') || objectName.includes('hand socket porcelain lip')) bezelMaterials.push(material);
          if (objectName.includes('convex forest glass visor')) visorMaterials.push(material);
          return material;
        });
        // A single material must stay single: an array without geometry groups renders nothing.
        mesh.material = sourceIsArray ? converted : converted[0];
        if (objectName.includes('mint eye')) eyes.push({ mesh, scale: mesh.scale.clone(), position: mesh.position.clone() });
        if (objectName.includes('l floating green hand module')) leftHand = object;
        if (/^(touch target|target mark|target contact pulse)$/.test(objectName)) {
          object.visible = false;
          targetNodes.push(object);
        }
      });

      addModelOutlines(model, outlineGeometries, outlineMaterials);
      model.updateMatrixWorld(true);
      const bounds = new THREE.Box3();
      model.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.isMesh && !/touch target|target mark|target contact pulse|toon outline/.test(mesh.name.toLowerCase())) bounds.expandByObject(mesh);
      });
      const center = bounds.getCenter(new THREE.Vector3());
      const dimensions = bounds.getSize(new THREE.Vector3());
      const baseScale = 4.25 / Math.max(dimensions.x, dimensions.y, dimensions.z);
      model.position.sub(center);

      const applyAppearance = (nextMode: DarwinMode) => {
        baseColors.forEach((color, material) => {
          if ('color' in material) (material as THREE.MeshStandardMaterial).color.copy(color);
        });
        baseEmissiveColors.forEach((color, material) => material.emissive.copy(color));
        if (nextMode === 'attention') {
          visorMaterials.forEach((material) => { if ('color' in material) (material as THREE.MeshStandardMaterial).color.set('#401716'); });
          eyeMaterials.forEach((material) => {
            if ('color' in material) (material as THREE.MeshStandardMaterial).color.set('#ff4135');
            if (material instanceof THREE.MeshStandardMaterial) material.emissive.set('#c21719');
          });
          shellMaterials.forEach((material) => { if ('color' in material) (material as THREE.MeshStandardMaterial).color.set('#fff0ed'); });
          bezelMaterials.forEach((material) => { if ('color' in material) (material as THREE.MeshStandardMaterial).color.set('#f8e7e3'); });
        }
      };
      applyAppearanceRef.current = (nextMode) => { applyAppearance(nextMode); renderStatic(); };
      applyAppearance(modeRef.current);

      mixer = new THREE.AnimationMixer(model);
      modeChangedAtRef.current = performance.now();
      const clipsByName = new Map(gltf.animations.map((clip) => [clip.name.toLowerCase(), clip]));
      const playClip = (needle: string, loop: boolean) => {
        const clip = [...clipsByName.entries()].find(([name]) => name.includes(needle))?.[1];
        if (!clip || !mixer) return;
        const action = mixer.clipAction(clip);
        action.reset();
        action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
        action.clampWhenFinished = !loop;
        action.play();
      };
      const workClips = ['l floating green hand moduleaction', 'l hand module highlightaction', 'target contact pulseaction', 'target markaction', 'touch targetaction'];
      setTapping = (next) => {
        if (!mixer || next === tapping) return;
        tapping = next;
        mixer.stopAllAction();
        // The hand cannot hold the loupe and press the button at the same time.
        if (loupe) loupe.visible = !next && modeRef.current === 'working';
        targetNodes.forEach((node) => { node.visible = next; });
        if (next) workClips.forEach((clip) => playClip(clip, false));
        mixer.update(0);
      };
      applyAnimationRef.current = (nextMode) => {
        if (!mixer) return;
        tapping = false;
        mixer.stopAllAction();
        if (loupe) loupe.visible = nextMode === 'working';
        targetNodes.forEach((node) => { node.visible = false; });
        if (cameraDistance) camera.position.z = nextMode === 'working' ? interactionCameraDistance : cameraDistance;
        mixer.update(0);
        renderStatic();
      };
      actor = new THREE.Group();
      actor.userData.baseScale = baseScale;
      actor.scale.setScalar(baseScale);
      actor.rotation.y = modeRef.current === 'working' ? 0.5 : 0;
      actor.add(model);
      scene.add(actor);
      if (leftHand) {
        leftHandBaseY = leftHand.position.y;
        loupe = createLoupe(THREE, leftHand, gradient);
        loupe.visible = modeRef.current === 'working';
      }
      cameraDistance = 4.25 / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.14;
      interactionCameraDistance = cameraDistance * 1.22;
      camera.position.z = cameraDistance;
      camera.lookAt(0, 0, 0);
      applyAnimationRef.current(modeRef.current);

      resizeObserver = new ResizeObserver(() => {
        if (!renderer || !camera || !host) return;
        const rect = host.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        renderer.setSize(rect.width, rect.height, false);
        camera.aspect = rect.width / rect.height;
        camera.updateProjectionMatrix();
        renderStatic();
      });
      resizeObserver.observe(host);
      if ('IntersectionObserver' in window) {
        intersectionObserver = new IntersectionObserver(([entry]) => {
          visibleRef.current = entry.isIntersecting;
          stop();
          if (entry.isIntersecting && !reducedMotionRef.current && document.visibilityState === 'visible') startAnimation();
          else renderStatic();
        });
        intersectionObserver.observe(host);
      } else {
        visibleRef.current = true;
        startAnimation();
      }

      renderStatic();
    }).catch((error: unknown) => {
      if (disposed) return;
      if (process.env.NODE_ENV === 'development') console.error('[Darwin] Não foi possível carregar public/darwin/darwin-v8-mascot.glb.', error);
      onUnavailable();
    });

    reducedMotion.addEventListener('change', onMotionChange);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pointermove', onPointerMove);
    document.documentElement.addEventListener('pointerleave', onPointerLeave);
    return () => {
      disposed = true;
      stop();
      reducedMotion.removeEventListener('change', onMotionChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pointermove', onPointerMove);
      document.documentElement.removeEventListener('pointerleave', onPointerLeave);
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      if (renderer) {
        renderer.dispose();
        renderer.forceContextLoss();
      }
      modelCleanup();
      applyAppearanceRef.current = () => undefined;
      applyAnimationRef.current = () => undefined;
      startAnimationRef.current = () => undefined;
      gradient?.dispose();
    };
  }, [onUnavailable]);

  return <span ref={hostRef} className="block size-full overflow-visible">
    <canvas ref={canvasRef} className="block size-full" />
  </span>;
}
