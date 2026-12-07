"use client";

import * as React from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { CampusMapBlockData, CrowdLevel } from "@/lib/campus-map";

function getCrowdColorHex(level: CrowdLevel): number {
  switch (level) {
    case "GREEN":
      return 0x15803d;
    case "AMBER":
      return 0xd97706;
    case "RED":
      return 0xdc2626;
    default:
      return 0x94a3b8;
  }
}

function getCrowdBadgeBg(level: CrowdLevel): string {
  switch (level) {
    case "GREEN":
      return "#15803d";
    case "AMBER":
      return "#d97706";
    case "RED":
      return "#dc2626";
    default:
      return "#64748b";
  }
}

export interface ThreeSceneLayers {
  rooms: boolean;
  events: boolean;
  complaints: boolean;
}

export interface HoverInfo {
  block: CampusMapBlockData;
  floorNumber: number | null;
  x: number;
  y: number;
}

function getBlockFootprint(block: CampusMapBlockData): { w: number; d: number } {
  switch (block.buildingKind) {
    case "football_ground":
      return { w: 10.6, d: 6.4 };
    case "parking":
      return { w: 8.6, d: 4.5 };
    case "garden":
      return { w: 6.2, d: 5.0 };
    case "auditorium":
      return { w: 5.2, d: 4.4 };
    case "stadium":
      return { w: 5.2, d: 4.0 };
    case "handball_court":
      return { w: 4.8, d: 3.3 };
    case "hostel":
      return { w: 4.6, d: 3.8 };
    case "canteen":
      return { w: 3.8, d: 2.9 };
    case "library":
    case "admin":
      return { w: 4.4, d: 3.2 };
    default:
      return { w: 4.2, d: 3.4 };
  }
}

function addDashedRoadLine(
  parent: THREE.Group,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  mat: THREE.Material
) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  const count = Math.max(2, Math.floor(len / 1.4));
  const angle = Math.atan2(dx, dz);
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const dash = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.65), mat);
    dash.position.set(x1 + dx * t, 0.065, z1 + dz * t);
    dash.rotation.y = angle;
    parent.add(dash);
  }
}

export function ThreeCampusScene({
  blocks,
  selectedBlockId,
  selectedFloor,
  viewMode,
  resetSignal,
  isDark,
  editLayoutMode,
  layers,
  onSelectBlock,
  onSelectFloor,
  onMoveBlock,
  onHover,
}: {
  blocks: CampusMapBlockData[];
  selectedBlockId: string | null;
  selectedFloor: number | null;
  viewMode: "3d" | "2d";
  resetSignal: number;
  isDark: boolean;
  editLayoutMode: boolean;
  layers: ThreeSceneLayers;
  onSelectBlock: (blockId: string) => void;
  onSelectFloor: (blockId: string, floorNumber: number) => void;
  onMoveBlock?: (blockId: string, posX: number, posZ: number) => void;
  onHover: (info: HoverInfo | null) => void;
}) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const labelsRef = React.useRef<Record<string, HTMLButtonElement | null>>({});
  const [webglUnsupported, setWebglUnsupported] = React.useState(false);

  const blocksRef = React.useRef(blocks);
  const selectedBlockRef = React.useRef(selectedBlockId);
  const selectedFloorRef = React.useRef(selectedFloor);
  const editLayoutRef = React.useRef(editLayoutMode);
  const onSelectBlockRef = React.useRef(onSelectBlock);
  const onSelectFloorRef = React.useRef(onSelectFloor);
  const onMoveBlockRef = React.useRef(onMoveBlock);
  const onHoverRef = React.useRef(onHover);

  React.useEffect(() => {
    blocksRef.current = blocks;
    selectedBlockRef.current = selectedBlockId;
    selectedFloorRef.current = selectedFloor;
    editLayoutRef.current = editLayoutMode;
    onSelectBlockRef.current = onSelectBlock;
    onSelectFloorRef.current = onSelectFloor;
    onMoveBlockRef.current = onMoveBlock;
    onHoverRef.current = onHover;
  });

  const sceneRef = React.useRef<THREE.Scene | null>(null);
  const cameraRef = React.useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = React.useRef<OrbitControls | null>(null);
  const dynamicRootRef = React.useRef<THREE.Group | null>(null);
  const blockGroupsRef = React.useRef<
    Map<
      string,
      {
        group: THREE.Group;
        slabs: Array<{
          mesh: THREE.Mesh;
          floorNumber: number;
          baseY: number;
        }>;
        topY: number;
        posX: number;
        posZ: number;
      }
    >
  >(new Map());
  const hoveredMeshRef = React.useRef<THREE.Mesh | null>(null);
  const draggingRef = React.useRef<{
    blockId: string;
    offsetX: number;
    offsetZ: number;
  } | null>(null);
  const desiredCamPosRef = React.useRef(new THREE.Vector3(28, 25, 31));
  const desiredTargetRef = React.useRef(new THREE.Vector3(1.0, 0.8, 0.5));
  const cameraAnimatingRef = React.useRef(false);

  React.useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let hasWebgl = false;
    try {
      const testCanvas = document.createElement("canvas");
      hasWebgl = Boolean(
        testCanvas.getContext("webgl2") || testCanvas.getContext("webgl")
      );
    } catch {
      hasWebgl = false;
    }
    if (!hasWebgl) {
      queueMicrotask(() => setWebglUnsupported(true));
      return;
    }

    const width = Math.max(300, container.clientWidth);
    const height = Math.max(380, container.clientHeight);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(isDark ? 0x0b1220 : 0xeff3f8);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 240);
    camera.position.set(28, 25, 31);
    cameraRef.current = camera;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: "high-performance",
      });
    } catch {
      queueMicrotask(() => setWebglUnsupported(true));
      return;
    }
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2.12;
    controls.minDistance = 12;
    controls.maxDistance = 72;
    controls.target.set(1.0, 0.8, 0.5);
    controlsRef.current = controls;

    const stopTween = () => {
      cameraAnimatingRef.current = false;
    };
    controls.addEventListener("start", stopTween);

    // Campus daylight / night illumination
    const ambient = new THREE.AmbientLight(0xffffff, 0.88);
    scene.add(ambient);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.15);
    dirLight.position.set(24, 36, 22);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 1024;
    dirLight.shadow.mapSize.height = 1024;
    dirLight.shadow.camera.near = 2;
    dirLight.shadow.camera.far = 110;
    dirLight.shadow.camera.left = -30;
    dirLight.shadow.camera.right = 30;
    dirLight.shadow.camera.top = 30;
    dirLight.shadow.camera.bottom = -30;
    scene.add(dirLight);

    const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.35);
    fillLight.position.set(-20, 14, -18);
    scene.add(fillLight);

    // Campus base ground & blueprint grid
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(54, 44),
      new THREE.MeshStandardMaterial({
        color: isDark ? 0x111b2e : 0xdbe5ef,
        roughness: 0.95,
      })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    ground.name = "campus-ground";
    scene.add(ground);

    const grid = new THREE.GridHelper(
      54,
      27,
      isDark ? 0x1e3a5f : 0x94a3b8,
      isDark ? 0x182742 : 0xcbd5e1
    );
    grid.position.y = 0.015;
    scene.add(grid);

    // Internal Campus Roads with White Lane Markings
    const roadsGroup = new THREE.Group();
    const roadMat = new THREE.MeshStandardMaterial({
      color: isDark ? 0x1e293b : 0x475569,
      roughness: 0.9,
    });
    const laneMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });

    const roadSegments: Array<[number, number, number, number]> = [
      // [x, z, width, depth]
      [1.0, 10.75, 36.0, 1.5], // Front boulevard near Gate/Parking/Admin/Library
      [1.0, -0.8, 30.0, 1.3], // Central spine road
      [2.0, -7.2, 36.0, 1.4], // Sports perimeter road
      [-8.75, 2.0, 1.3, 18.5], // Left vertical academic avenue
      [-1.1, 2.0, 1.3, 18.5], // Center academic avenue
      [6.3, 1.5, 1.3, 21.0], // East avenue separating academic & Golden Jubilee/Auditorium
      [5.5, 14.5, 2.0, 6.5], // Main Gate entry driveway
    ];
    for (const [rx, rz, rw, rd] of roadSegments) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.04, rd), roadMat);
      m.position.set(rx, 0.03, rz);
      m.receiveShadow = true;
      roadsGroup.add(m);
    }

    addDashedRoadLine(roadsGroup, -16.5, 10.75, 18.5, 10.75, laneMat);
    addDashedRoadLine(roadsGroup, -13.5, -0.8, 15.5, -0.8, laneMat);
    addDashedRoadLine(roadsGroup, -15.5, -7.2, 19.5, -7.2, laneMat);
    addDashedRoadLine(roadsGroup, -8.75, -7.0, -8.75, 10.5, laneMat);
    addDashedRoadLine(roadsGroup, 6.3, -7.0, 6.3, 10.75, laneMat);
    scene.add(roadsGroup);

    // Campus Perimeter Boundary Wall + Main Entrance Gate + Barrier
    const wallMat = new THREE.MeshStandardMaterial({
      color: isDark ? 0x334155 : 0x94a3b8,
      roughness: 0.8,
    });
    const wallSections: Array<[number, number, number, number]> = [
      [1.0, -17.5, 42.0, 0.35], // Back North wall
      [-20.0, 0.0, 0.35, 35.3], // Left West wall
      [22.0, 0.0, 0.35, 35.3], // Right East wall
      [-8.5, 17.5, 23.0, 0.35], // Front South-West wall (up to gate)
      [15.0, 17.5, 14.0, 0.35], // Front South-East wall (after gate)
    ];
    for (const [wx, wz, ww, wd] of wallSections) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(ww, 0.65, wd), wallMat);
      wall.position.set(wx, 0.325, wz);
      wall.castShadow = true;
      scene.add(wall);
    }

    // Main Gate Archway at (x: 5.5, z: 17.5)
    const gateGroup = new THREE.Group();
    gateGroup.position.set(5.5, 0, 17.5);
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x0f2a4a });
    const leftPillar = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.2, 0.55), pillarMat);
    leftPillar.position.set(-2.2, 1.1, 0);
    const rightPillar = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.2, 0.55), pillarMat);
    rightPillar.position.set(2.2, 1.1, 0);
    const archBeam = new THREE.Mesh(
      new THREE.BoxGeometry(5.1, 0.45, 0.6),
      new THREE.MeshStandardMaterial({ color: 0x0e7c86 })
    );
    archBeam.position.set(0, 2.3, 0);
    const barrierArm = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 0.1, 0.1),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    barrierArm.position.set(0, 0.85, 0);
    gateGroup.add(leftPillar, rightPillar, archBeam, barrierArm);
    scene.add(gateGroup);

    // Perimeter & Avenue Trees
    const treePositions: Array<[number, number]> = [
      [-17.8, -14.5],
      [-17.8, -8.5],
      [-17.8, 13.5],
      [-11.0, 14.8],
      [-1.8, 14.8],
      [18.8, 14.8],
      [19.5, 6.2],
      [19.5, -2.5],
      [14.5, -15.5],
      [-14.5, -15.5],
    ];
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x16a34a });
    for (const [tx, tz] of treePositions) {
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.18, 0.7, 6),
        trunkMat
      );
      trunk.position.set(tx, 0.35, tz);
      trunk.castShadow = true;
      const canopy = new THREE.Mesh(
        new THREE.ConeGeometry(0.62, 1.35, 7),
        leafMat
      );
      canopy.position.set(tx, 1.25, tz);
      canopy.castShadow = true;
      scene.add(trunk, canopy);
    }

    const dynamicRoot = new THREE.Group();
    scene.add(dynamicRoot);
    dynamicRootRef.current = dynamicRoot;

    // Raycasting for Hover, Click & Layout Drag
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const groundHitPoint = new THREE.Vector3();
    let pointerDownPos = { x: 0, y: 0 };

    const getHitMesh = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const targets: THREE.Object3D[] = [];
      blockGroupsRef.current.forEach((entry) => {
        for (const s of entry.slabs) targets.push(s.mesh);
      });
      const hits = raycaster.intersectObjects(targets, false);
      return hits[0]?.object as THREE.Mesh | undefined;
    };

    const getGroundPoint = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      return raycaster.ray.intersectPlane(groundPlane, groundHitPoint);
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (draggingRef.current && editLayoutRef.current) {
        const pt = getGroundPoint(e.clientX, e.clientY);
        const entry = blockGroupsRef.current.get(draggingRef.current.blockId);
        if (pt && entry) {
          const snappedX = Math.max(
            -19,
            Math.min(20, Math.round((pt.x - draggingRef.current.offsetX) * 2) / 2)
          );
          const snappedZ = Math.max(
            -16,
            Math.min(16, Math.round((pt.z - draggingRef.current.offsetZ) * 2) / 2)
          );
          entry.posX = snappedX;
          entry.posZ = snappedZ;
          entry.group.position.set(snappedX, 0, snappedZ);
        }
        renderer.domElement.style.cursor = "grabbing";
        onHoverRef.current(null);
        return;
      }

      const hit = getHitMesh(e.clientX, e.clientY);
      hoveredMeshRef.current = hit ?? null;
      renderer.domElement.style.cursor = hit
        ? editLayoutRef.current
          ? "move"
          : "pointer"
        : "grab";
      if (!hit) {
        onHoverRef.current(null);
        return;
      }
      const { blockId, floorNumber } = hit.userData as {
        blockId?: string;
        floorNumber?: number;
      };
      const block = blocksRef.current.find((b) => b.id === blockId);
      if (block) {
        const rect = container.getBoundingClientRect();
        onHoverRef.current({
          block,
          floorNumber: floorNumber ?? null,
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
        });
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
      if (!editLayoutRef.current) return;
      const hit = getHitMesh(e.clientX, e.clientY);
      if (!hit) return;
      const { blockId } = hit.userData as { blockId?: string };
      if (!blockId) return;
      const entry = blockGroupsRef.current.get(blockId);
      const pt = getGroundPoint(e.clientX, e.clientY);
      if (entry && pt) {
        controls.enabled = false;
        draggingRef.current = {
          blockId,
          offsetX: pt.x - entry.posX,
          offsetZ: pt.z - entry.posZ,
        };
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (draggingRef.current) {
        const { blockId } = draggingRef.current;
        const entry = blockGroupsRef.current.get(blockId);
        draggingRef.current = null;
        controls.enabled = true;
        if (entry && onMoveBlockRef.current) {
          onMoveBlockRef.current(blockId, entry.posX, entry.posZ);
        }
        return;
      }

      const dx = Math.abs(e.clientX - pointerDownPos.x);
      const dy = Math.abs(e.clientY - pointerDownPos.y);
      if (dx > 6 || dy > 6) return;
      const hit = getHitMesh(e.clientX, e.clientY);
      if (!hit) return;
      const { blockId, floorNumber } = hit.userData as {
        blockId?: string;
        floorNumber?: number;
      };
      if (!blockId) return;
      if (selectedBlockRef.current === blockId && floorNumber) {
        onSelectFloorRef.current(blockId, floorNumber);
      } else {
        onSelectBlockRef.current(blockId);
      }
    };

    renderer.domElement.addEventListener("pointermove", handlePointerMove);
    renderer.domElement.addEventListener("pointerdown", handlePointerDown);
    renderer.domElement.addEventListener("pointerup", handlePointerUp);

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(300, container.clientWidth);
      const h = Math.max(380, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    let animId = 0;
    const tempProj = new THREE.Vector3();

    const animate = () => {
      animId = requestAnimationFrame(animate);

      if (cameraAnimatingRef.current) {
        camera.position.lerp(desiredCamPosRef.current, 0.09);
        controls.target.lerp(desiredTargetRef.current, 0.09);
        if (
          camera.position.distanceTo(desiredCamPosRef.current) < 0.08 &&
          controls.target.distanceTo(desiredTargetRef.current) < 0.08
        ) {
          cameraAnimatingRef.current = false;
        }
      }
      controls.update();

      const activeBlockId = selectedBlockRef.current;
      const activeFloor = selectedFloorRef.current;
      blockGroupsRef.current.forEach((entry, bId) => {
        const isExploded = bId === activeBlockId && !editLayoutRef.current;
        let highestY = 0;
        for (const slab of entry.slabs) {
          const isHovered = hoveredMeshRef.current === slab.mesh;
          const isSelectedFloor = isExploded && activeFloor === slab.floorNumber;
          const explodeOffset =
            isExploded && entry.slabs.length > 1
              ? (slab.floorNumber - 1) * 0.65
              : 0;
          const lift = isHovered || isSelectedFloor ? 0.14 : 0;
          const targetY = slab.baseY + explodeOffset + lift;
          slab.mesh.position.y += (targetY - slab.mesh.position.y) * 0.15;
          highestY = Math.max(highestY, slab.mesh.position.y + 0.75);
        }
        entry.topY = Math.max(entry.topY, highestY);

        const labelEl = labelsRef.current[bId];
        if (labelEl) {
          tempProj.set(entry.posX, entry.topY + 0.55, entry.posZ);
          tempProj.project(camera);
          if (tempProj.z > 1) {
            labelEl.style.opacity = "0";
          } else {
            const xPx = (tempProj.x * 0.5 + 0.5) * container.clientWidth;
            const yPx = (-tempProj.y * 0.5 + 0.5) * container.clientHeight;
            labelEl.style.opacity = "1";
            labelEl.style.transform = `translate(-50%, -100%) translate(${xPx.toFixed(1)}px, ${yPx.toFixed(1)}px)`;
          }
        }
      });

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
      controls.removeEventListener("start", stopTween);
      renderer.domElement.removeEventListener("pointermove", handlePointerMove);
      renderer.domElement.removeEventListener("pointerdown", handlePointerDown);
      renderer.domElement.removeEventListener("pointerup", handlePointerUp);
      controls.dispose();
      renderer.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    scene.background = new THREE.Color(isDark ? 0x0b1220 : 0xeff3f8);
    const ground = scene.getObjectByName("campus-ground") as THREE.Mesh | undefined;
    if (ground && ground.material instanceof THREE.MeshStandardMaterial) {
      ground.material.color.setHex(isDark ? 0x111b2e : 0xdbe5ef);
    }
  }, [isDark]);

  React.useEffect(() => {
    if (editLayoutMode) return;
    const selected = blocks.find((b) => b.id === selectedBlockId);
    if (viewMode === "2d") {
      desiredCamPosRef.current.set(
        selected ? selected.posX : 1.0,
        44,
        selected ? selected.posZ + 0.01 : 0.51
      );
      desiredTargetRef.current.set(
        selected ? selected.posX : 1.0,
        0,
        selected ? selected.posZ : 0.5
      );
      cameraAnimatingRef.current = true;
      return;
    }

    if (selected) {
      desiredCamPosRef.current.set(
        selected.posX + 9.5,
        11.0,
        selected.posZ + 11.0
      );
      desiredTargetRef.current.set(
        selected.posX,
        Math.max(1.2, selected.floorsCount * 0.45),
        selected.posZ
      );
      cameraAnimatingRef.current = true;
    } else {
      desiredCamPosRef.current.set(28, 25, 31);
      desiredTargetRef.current.set(1.0, 0.8, 0.5);
      cameraAnimatingRef.current = true;
    }
  }, [selectedBlockId, viewMode, resetSignal, blocks, editLayoutMode]);

  // Build authentic landmark meshes per block
  React.useEffect(() => {
    const root = dynamicRootRef.current;
    if (!root) return;

    while (root.children.length > 0) {
      root.remove(root.children[0]);
    }
    blockGroupsRef.current.clear();

    for (const block of blocks) {
      const group = new THREE.Group();
      group.position.set(block.posX, 0, block.posZ);

      const { w: buildingW, d: buildingD } = getBlockFootprint(block);
      const crowdColorHex = getCrowdColorHex(block.crowdLevel);

      // Plinth + crowd heat halo
      const plinth = new THREE.Mesh(
        new THREE.BoxGeometry(buildingW + 0.55, 0.14, buildingD + 0.55),
        new THREE.MeshStandardMaterial({
          color: isDark ? 0x1e293b : 0xf8fafc,
          roughness: 0.75,
        })
      );
      plinth.position.y = 0.07;
      plinth.receiveShadow = true;
      group.add(plinth);

      const heatRing = new THREE.Mesh(
        new THREE.BoxGeometry(buildingW + 0.85, 0.06, buildingD + 0.85),
        new THREE.MeshBasicMaterial({
          color: crowdColorHex,
          transparent: true,
          opacity: editLayoutMode
            ? 0.9
            : block.crowdLevel === "NO_DATA"
            ? 0.35
            : 0.85,
        })
      );
      heatRing.position.y = 0.035;
      group.add(heatRing);

      const slabs: Array<{ mesh: THREE.Mesh; floorNumber: number; baseY: number }> = [];
      let topY = 1.6;

      if (block.buildingKind === "garden") {
        // H: Garden — Green Lawn + Paths + Trees + Central Fountain
        const lawn = new THREE.Mesh(
          new THREE.BoxGeometry(buildingW, 0.22, buildingD),
          new THREE.MeshStandardMaterial({
            color:
              block.crowdLevel === "NO_DATA"
                ? 0x16a34a
                : new THREE.Color(0x16a34a).lerp(new THREE.Color(crowdColorHex), 0.3),
            roughness: 0.9,
          })
        );
        lawn.position.y = 0.22;
        lawn.receiveShadow = true;
        lawn.userData = { blockId: block.id, floorNumber: 1 };
        group.add(lawn);
        slabs.push({ mesh: lawn, floorNumber: 1, baseY: 0.22 });

        const pathMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0 });
        const pH = new THREE.Mesh(new THREE.BoxGeometry(buildingW - 0.3, 0.05, 0.7), pathMat);
        pH.position.y = 0.35;
        const pV = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.05, buildingD - 0.3), pathMat);
        pV.position.y = 0.35;
        group.add(pH, pV);

        // Fountain
        const rim = new THREE.Mesh(
          new THREE.CylinderGeometry(0.95, 1.05, 0.28, 16),
          new THREE.MeshStandardMaterial({ color: 0xcbd5e1 })
        );
        rim.position.y = 0.45;
        const water = new THREE.Mesh(
          new THREE.CylinderGeometry(0.78, 0.78, 0.31, 16),
          new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.2 })
        );
        water.position.y = 0.46;
        const spout = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.24, 0.65, 10),
          new THREE.MeshStandardMaterial({ color: 0x38bdf8 })
        );
        spout.position.y = 0.75;
        group.add(rim, water, spout);

        // 4 corner garden trees
        const tTrunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f });
        const tLeafMat = new THREE.MeshStandardMaterial({ color: 0x15803d });
        for (const [gx, gz] of [
          [-2.0, -1.6],
          [2.0, -1.6],
          [-2.0, 1.6],
          [2.0, 1.6],
        ]) {
          const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.45, 6), tTrunkMat);
          tr.position.set(gx, 0.55, gz);
          const lf = new THREE.Mesh(new THREE.SphereGeometry(0.48, 8, 8), tLeafMat);
          lf.position.set(gx, 1.05, gz);
          group.add(tr, lf);
        }
        topY = 1.6;
      } else if (block.buildingKind === "football_ground") {
        // K: Football Ground — Red Oval Running Track + Green Turf Pitch + White Lines
        const track = new THREE.Mesh(
          new THREE.BoxGeometry(buildingW, 0.16, buildingD),
          new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.85 })
        );
        track.position.y = 0.2;
        track.receiveShadow = true;
        track.userData = { blockId: block.id, floorNumber: 1 };
        group.add(track);
        slabs.push({ mesh: track, floorNumber: 1, baseY: 0.2 });

        const pitch = new THREE.Mesh(
          new THREE.BoxGeometry(buildingW - 1.6, 0.19, buildingD - 1.5),
          new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.9 })
        );
        pitch.position.y = 0.22;
        group.add(pitch);

        const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        const midLine = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.21, buildingD - 1.6), lineMat);
        midLine.position.y = 0.23;
        const centerRing = new THREE.Mesh(new THREE.RingGeometry(0.85, 0.95, 24), lineMat);
        centerRing.rotation.x = -Math.PI / 2;
        centerRing.position.y = 0.33;
        const goalLeft = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.55, 1.6), lineMat);
        goalLeft.position.set(-(buildingW - 1.8) / 2, 0.52, 0);
        const goalRight = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.55, 1.6), lineMat);
        goalRight.position.set((buildingW - 1.8) / 2, 0.52, 0);
        group.add(midLine, centerRing, goalLeft, goalRight);
        topY = 1.1;
      } else if (block.buildingKind === "handball_court") {
        // L: Handball Court — Terracotta Court + Markings + Goals
        const court = new THREE.Mesh(
          new THREE.BoxGeometry(buildingW, 0.2, buildingD),
          new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.85 })
        );
        court.position.y = 0.22;
        court.userData = { blockId: block.id, floorNumber: 1 };
        group.add(court);
        slabs.push({ mesh: court, floorNumber: 1, baseY: 0.22 });

        const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        const mid = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.22, buildingD - 0.3), lineMat);
        mid.position.y = 0.23;
        const border = new THREE.Mesh(new THREE.BoxGeometry(buildingW - 0.35, 0.21, 0.06), lineMat);
        border.position.set(0, 0.23, buildingD / 2 - 0.2);
        const border2 = border.clone();
        border2.position.z = -buildingD / 2 + 0.2;
        group.add(mid, border, border2);
        topY = 1.0;
      } else if (block.buildingKind === "parking") {
        // N: Parking — Slate Lot + White Two-Wheeler & Four-Wheeler Painted Bays
        const lot = new THREE.Mesh(
          new THREE.BoxGeometry(buildingW, 0.16, buildingD),
          new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 })
        );
        lot.position.y = 0.2;
        lot.userData = { blockId: block.id, floorNumber: 1 };
        group.add(lot);
        slabs.push({ mesh: lot, floorNumber: 1, baseY: 0.2 });

        const stripeMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
        // Divider between 4-wheeler & 2-wheeler zones
        const divider = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, buildingD - 0.4), stripeMat);
        divider.position.set(0.3, 0.21, 0);
        group.add(divider);

        // Left half: Four-wheeler wider bays
        for (let i = 0; i < 4; i++) {
          const bx = -buildingW / 2 + 0.7 + i * 1.1;
          const line = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 1.3), stripeMat);
          line.position.set(bx, 0.21, -1.1);
          const lineB = line.clone();
          lineB.position.z = 1.1;
          group.add(line, lineB);
        }
        // Right half: Two-wheeler narrow bike bays
        for (let i = 0; i < 6; i++) {
          const bx = 0.8 + i * 0.56;
          const bikeLine = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.18, 1.0), stripeMat);
          bikeLine.position.set(bx, 0.21, -1.15);
          const bikeLineB = bikeLine.clone();
          bikeLineB.position.z = 1.15;
          group.add(bikeLine, bikeLineB);
        }
        topY = 1.0;
      } else if (block.buildingKind === "auditorium") {
        // I: Main Auditorium — Cream/Red base + Prominent Red Rounded Dome Roof
        const hallBody = new THREE.Mesh(
          new THREE.BoxGeometry(buildingW, 1.35, buildingD),
          new THREE.MeshStandardMaterial({
            color:
              block.crowdLevel === "NO_DATA"
                ? 0xf1f5f9
                : new THREE.Color(0xf1f5f9).lerp(new THREE.Color(crowdColorHex), 0.25),
            roughness: 0.5,
          })
        );
        hallBody.position.y = 0.82;
        hallBody.castShadow = true;
        hallBody.userData = { blockId: block.id, floorNumber: 1 };
        group.add(hallBody);
        slabs.push({ mesh: hallBody, floorNumber: 1, baseY: 0.82 });

        const dome = new THREE.Mesh(
          new THREE.SphereGeometry(2.1, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2),
          new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 })
        );
        dome.scale.set(1.15, 0.82, 0.98);
        dome.position.y = 1.48;
        dome.castShadow = true;
        group.add(dome);
        topY = 3.2;
      } else if (block.buildingKind === "stadium") {
        // J: Indoor Stadium — Low sports hall with curved sky-blue roof
        const stBody = new THREE.Mesh(
          new THREE.BoxGeometry(buildingW, 1.1, buildingD),
          new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.45 })
        );
        stBody.position.y = 0.7;
        stBody.castShadow = true;
        stBody.userData = { blockId: block.id, floorNumber: 1 };
        group.add(stBody);
        slabs.push({ mesh: stBody, floorNumber: 1, baseY: 0.7 });

        const vault = new THREE.Mesh(
          new THREE.CylinderGeometry(buildingD / 2, buildingD / 2, buildingW + 0.1, 14, 1, false, 0, Math.PI),
          new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.4 })
        );
        vault.rotation.z = Math.PI / 2;
        vault.scale.set(0.42, 1, 1);
        vault.position.y = 1.22;
        group.add(vault);
        topY = 2.3;
      } else {
        // Multi-floor stacked slabs: Academic (6-7F), Hostel (6F), Library (2F), Admin (2F), Canteen (1F awning), Default
        const slabHeight = block.buildingKind === "canteen" ? 0.95 : 0.66;
        const slabGap = 0.08;
        const baseColor = new THREE.Color(block.colorHex);

        for (let i = 0; i < block.floors.length; i++) {
          const floor = block.floors[i];
          const yCenter = 0.16 + slabHeight / 2 + i * (slabHeight + slabGap);
          const floorCrowdHex = new THREE.Color(getCrowdColorHex(floor.crowdLevel));

          const blendedColor =
            floor.crowdLevel === "NO_DATA"
              ? baseColor.clone().lerp(new THREE.Color(0x94a3b8), 0.25)
              : baseColor.clone().lerp(floorCrowdHex, 0.42);

          const slabMat = new THREE.MeshStandardMaterial({
            color: blendedColor,
            roughness: 0.45,
            metalness: 0.08,
            emissive:
              floor.crowdLevel === "RED"
                ? new THREE.Color(0x7f1d1d)
                : selectedBlockId === block.id && selectedFloor === floor.floorNumber
                ? new THREE.Color(0x0e7c86)
                : new THREE.Color(0x000000),
            emissiveIntensity: floor.crowdLevel === "RED" ? 0.32 : 0.24,
          });

          const slabMesh = new THREE.Mesh(
            new THREE.BoxGeometry(buildingW, slabHeight, buildingD),
            slabMat
          );
          slabMesh.position.y = yCenter;
          slabMesh.castShadow = true;
          slabMesh.receiveShadow = true;
          slabMesh.userData = {
            blockId: block.id,
            floorNumber: floor.floorNumber,
          };

          const winStrip = new THREE.Mesh(
            new THREE.BoxGeometry(buildingW + 0.04, 0.18, buildingD + 0.04),
            new THREE.MeshBasicMaterial({
              color: isDark ? 0x0f172a : 0xf1f5f9,
              transparent: true,
              opacity: 0.72,
            })
          );
          slabMesh.add(winStrip);

          const heatStrip = new THREE.Mesh(
            new THREE.BoxGeometry(0.18, slabHeight * 0.82, buildingD + 0.08),
            new THREE.MeshBasicMaterial({ color: getCrowdColorHex(floor.crowdLevel) })
          );
          heatStrip.position.set(-buildingW / 2 - 0.02, 0, 0);
          slabMesh.add(heatStrip);

          // Canteen cheerful awning canopy
          if (block.buildingKind === "canteen" && i === 0) {
            const awning = new THREE.Mesh(
              new THREE.BoxGeometry(buildingW - 0.4, 0.12, 0.75),
              new THREE.MeshStandardMaterial({ color: 0xdc2626 })
            );
            awning.position.set(0, 0.2, buildingD / 2 + 0.35);
            awning.rotation.x = 0.22;
            slabMesh.add(awning);
          }

          // Rooms Free (Green) / Busy (Red) cubes
          if (layers.rooms && floor.rooms.length > 0) {
            const maxDots = Math.min(floor.rooms.length, 6);
            for (let rIdx = 0; rIdx < maxDots; rIdx++) {
              const room = floor.rooms[rIdx];
              const dot = new THREE.Mesh(
                new THREE.BoxGeometry(0.3, 0.22, 0.14),
                new THREE.MeshBasicMaterial({
                  color: room.status === "FREE" ? 0x16a34a : 0xdc2626,
                })
              );
              dot.position.set(-1.3 + rIdx * 0.52, 0.14, buildingD / 2 + 0.08);
              slabMesh.add(dot);
            }
          }

          // Open Complaint Pins
          if (layers.complaints && floor.complaintPins.length > 0) {
            const pinGroup = new THREE.Group();
            const stem = new THREE.Mesh(
              new THREE.CylinderGeometry(0.05, 0.05, 0.52, 8),
              new THREE.MeshBasicMaterial({ color: 0xb91c1c })
            );
            stem.position.y = 0.24;
            const head = new THREE.Mesh(
              new THREE.SphereGeometry(0.22, 12, 12),
              new THREE.MeshBasicMaterial({ color: 0xef4444 })
            );
            head.position.y = 0.56;
            pinGroup.add(stem, head);
            pinGroup.position.set(buildingW / 2 + 0.3, 0, buildingD / 2 - 0.4);
            slabMesh.add(pinGroup);
          }

          group.add(slabMesh);
          slabs.push({
            mesh: slabMesh,
            floorNumber: floor.floorNumber,
            baseY: yCenter,
          });
        }
        topY = 0.2 + block.floors.length * (slabHeight + slabGap) + 0.15;
      }

      // Layer: Event Flag atop blocks hosting an event today
      if (layers.events && block.hasEventToday) {
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.05, 0.05, 1.9, 8),
          new THREE.MeshStandardMaterial({ color: 0xf8fafc })
        );
        pole.position.set(0, topY + 0.95, 0);
        const flag = new THREE.Mesh(
          new THREE.BoxGeometry(1.25, 0.65, 0.08),
          new THREE.MeshBasicMaterial({ color: 0x0e7c86 })
        );
        flag.position.set(0.65, topY + 1.55, 0);
        group.add(pole, flag);
      }

      root.add(group);
      blockGroupsRef.current.set(block.id, {
        group,
        slabs,
        topY,
        posX: block.posX,
        posZ: block.posZ,
      });
    }
  }, [blocks, isDark, layers, selectedBlockId, selectedFloor, editLayoutMode]);

  if (webglUnsupported) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-card p-6 text-center min-h-[440px] space-y-4">
        <p className="text-sm font-semibold">
          3D WebGL Renderer Unavailable on This Device
        </p>
        <p className="text-xs text-muted-foreground max-w-md">
          Showing interactive 2D campus landmark cards with live occupancy, floors, rooms, events, and complaints.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 w-full max-w-4xl text-left">
          {blocks.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => onSelectBlock(b.id)}
              className="rounded-xl border border-border p-3 text-left hover:border-[var(--accent)] transition-colors cursor-pointer bg-background"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-xs flex items-center gap-2">
                  <span
                    className="h-3 w-3 rounded-full shrink-0"
                    style={{ backgroundColor: b.colorHex }}
                  />
                  {b.landmarkCode ? `${b.landmarkCode}: ` : ""}
                  {b.name}
                </span>
                <span
                  className="rounded-full px-2 py-0.5 text-[10px] font-semibold text-white shrink-0"
                  style={{ backgroundColor: getCrowdBadgeBg(b.crowdLevel) }}
                >
                  {b.crowdLevel === "NO_DATA" ? "No data yet" : `${b.pctFull}%`}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {b.floorsCount}F • {b.occupancyCount}/{b.capacity}
              </p>
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-[480px] sm:h-[600px] rounded-xl border border-border overflow-hidden bg-background">
      <div ref={containerRef} className="w-full h-full touch-none" />

      {/* Projected Camera-Facing Landmark & Crowd Labels */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {blocks.map((b) => (
          <button
            key={b.id}
            ref={(el) => {
              labelsRef.current[b.id] = el;
            }}
            type="button"
            onClick={() => !editLayoutMode && onSelectBlock(b.id)}
            style={{ opacity: 0 }}
            className="pointer-events-auto absolute left-0 top-0 flex items-center gap-1.5 rounded-full border border-white/25 bg-slate-900/90 px-2 py-0.5 text-[10px] font-medium text-white shadow-md backdrop-blur-xs hover:bg-slate-800 transition-opacity cursor-pointer whitespace-nowrap"
          >
            <span
              className="h-2 w-2 rounded-full shrink-0"
              style={{ backgroundColor: b.colorHex }}
            />
            {b.landmarkCode && (
              <span className="font-bold text-[#2DB5C0]">{b.landmarkCode}:</span>
            )}
            <span>{b.name}</span>
            <span
              className="rounded-full px-1.5 py-0.2 text-[9px] font-semibold text-white"
              style={{ backgroundColor: getCrowdBadgeBg(b.crowdLevel) }}
            >
              {b.crowdLevel === "NO_DATA" ? "No data yet" : `${b.pctFull}%`}
            </span>
            {layers.events && b.hasEventToday && (
              <span title="Event Today" className="text-[#2DB5C0] font-bold">
                ⚑
              </span>
            )}
            {layers.complaints && b.openComplaintsCount > 0 && (
              <span className="rounded-full bg-red-600 px-1.5 text-[9px] font-bold">
                !{b.openComplaintsCount}
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
