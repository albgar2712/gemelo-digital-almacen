import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { CAPACITY, FAMILY_COLORS, ROTATION_COLORS } from '../../data/constants';
import { normalizeAisles } from '../../data/warehouseLayout';
import type {
  AgentView,
  MapLayer,
  RackModule,
  RackType,
  Rotation,
  SimulationResult,
  WarehouseState,
  ZoneItem,
} from '../../types/warehouse';

export type CameraPreset = 'iso' | 'top' | 'tunnel' | 'aisles';

interface OrbitState {
  theta: number;
  phi: number;
  radius: number;
  target: THREE.Vector3;
}

interface ThreeRegistry {
  renderer?: THREE.WebGLRenderer;
  scene?: THREE.Scene;
  camera?: THREE.PerspectiveCamera;
  world?: THREE.Group;
  agentsGroup?: THREE.Group;
  orbit?: OrbitState;
  desired?: OrbitState;
  selectable: THREE.Object3D[];
  raycaster?: THREE.Raycaster;
  selection?: THREE.Object3D;
  agentMeshes: THREE.Group[];
}

const RACK_HEIGHT = 3.35;

const ZONE_COLORS: Record<ZoneItem['t'], number> = {
  rec: 0x2563eb,
  des: 0x10b981,
  pick: 0x2dd4bf,
  stg: 0xa78bfa,
  esp: 0xfb7185,
  blk: 0x475569,
};

function disposeObject(root: THREE.Object3D): void {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(material)) {
      material.forEach((entry) => {
        const map = (entry as THREE.MeshStandardMaterial).map;
        if (map) map.dispose();
        entry.dispose();
      });
    } else if (material) {
      const map = (material as THREE.MeshStandardMaterial).map;
      if (map) map.dispose();
      material.dispose();
    }
  });
  while (root.children.length > 0) root.remove(root.children[0]);
}

function clearGroup(group: THREE.Group): void {
  disposeObject(group);
}

function makeLabel(
  text: string,
  color: string,
  x: number,
  y: number,
  z: number,
  scale = 1,
): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = '600 38px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(2,6,23,0.55)';
    const metrics = ctx.measureText(text);
    const padding = 18;
    ctx.fillRect(
      canvas.width / 2 - metrics.width / 2 - padding,
      canvas.height / 2 - 28,
      metrics.width + padding * 2,
      56,
    );
    ctx.fillStyle = color;
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.position.set(x, y, z);
  sprite.scale.set(scale * 4.8, scale * 0.9, 1);
  return sprite;
}

function heatColor(value: number): THREE.Color {
  const clamped = Math.max(0, Math.min(1, value));
  return new THREE.Color().setHSL((210 - 210 * clamped) / 360, 0.9, 0.52);
}

export function WarehouseScene3D({
  state,
  simulation,
  layer,
  selectedId,
  agents,
  cameraPreset,
  onSelect,
}: {
  state: WarehouseState;
  simulation: SimulationResult;
  layer: MapLayer;
  selectedId: number | null;
  agents: AgentView[];
  cameraPreset: CameraPreset;
  onSelect: (id: number | null) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const registry = useRef<ThreeRegistry>({ selectable: [], agentMeshes: [] });
  const agentsRef = useRef<AgentView[]>(agents);
  const widthRef = useRef(state.grid.width);
  const selectRef = useRef(onSelect);
  agentsRef.current = agents;
  widthRef.current = state.grid.width;
  selectRef.current = onSelect;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const refs = registry.current;
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060913);
    scene.fog = new THREE.Fog(0x060913, 60, 190);

    const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 500);
    const world = new THREE.Group();
    const agentsGroup = new THREE.Group();
    scene.add(world);
    scene.add(agentsGroup);

    const hemisphere = new THREE.HemisphereLight(0xcbd5f5, 0x0b1120, 1.15);
    scene.add(hemisphere);
    const ambient = new THREE.AmbientLight(0xffffff, 0.35);
    scene.add(ambient);
    const key = new THREE.DirectionalLight(0xffffff, 2.1);
    key.position.set(28, 46, 18);
    key.castShadow = true;
    key.shadow.mapSize.set(1536, 1536);
    key.shadow.camera.left = -50;
    key.shadow.camera.right = 50;
    key.shadow.camera.top = 50;
    key.shadow.camera.bottom = -50;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 130;
    key.shadow.bias = -0.0004;
    scene.add(key);
    const fill = new THREE.DirectionalLight(0x93c5fd, 0.6);
    fill.position.set(-24, 26, -14);
    scene.add(fill);
    const warm = new THREE.PointLight(0xf59e0b, 0.8, 70);
    warm.position.set(8, 12, 18);
    scene.add(warm);

    const orbit: OrbitState = {
      theta: 0.6,
      phi: 0.9,
      radius: 42,
      target: new THREE.Vector3(13, 0, 11),
    };
    const desired: OrbitState = {
      theta: orbit.theta,
      phi: orbit.phi,
      radius: orbit.radius,
      target: orbit.target.clone(),
    };

    refs.renderer = renderer;
    refs.scene = scene;
    refs.camera = camera;
    refs.world = world;
    refs.agentsGroup = agentsGroup;
    refs.orbit = orbit;
    refs.desired = desired;
    refs.raycaster = new THREE.Raycaster();
    refs.selectable = [];
    refs.agentMeshes = [];
    refs.selection = undefined;

    const resize = () => {
      const width = container.clientWidth || 800;
      const height = container.clientHeight || 520;
      renderer.setSize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    let pointerDown: { x: number; y: number; button: number; shift: boolean; moved: boolean } | null =
      null;

    const onPointerDown = (event: PointerEvent) => {
      pointerDown = {
        x: event.clientX,
        y: event.clientY,
        button: event.button,
        shift: event.shiftKey,
        moved: false,
      };
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!pointerDown) return;
      const dx = event.clientX - pointerDown.x;
      const dy = event.clientY - pointerDown.y;
      pointerDown.x = event.clientX;
      pointerDown.y = event.clientY;
      if (Math.abs(dx) + Math.abs(dy) > 2) pointerDown.moved = true;

      if (pointerDown.button === 2 || pointerDown.shift) {
        const k = desired.radius * 0.0016;
        desired.target.x -=
          (Math.cos(desired.theta) * dx + Math.sin(desired.theta) * dy) * k;
        desired.target.z -=
          (-Math.sin(desired.theta) * dx + Math.cos(desired.theta) * dy) * k;
      } else {
        desired.theta -= dx * 0.006;
        desired.phi = Math.max(
          0.03,
          Math.min(1.5, desired.phi - dy * 0.006),
        );
      }
    };

    const onPointerUp = (event: PointerEvent) => {
      const wasClick = pointerDown && !pointerDown.moved && pointerDown.button === 0;
      pointerDown = null;
      if (!wasClick || !refs.raycaster || !refs.camera) return;
      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      );
      refs.raycaster.setFromCamera(ndc, refs.camera);
      const hits = refs.raycaster.intersectObjects(refs.selectable, false);
      const hit = hits[0];
      const itemId = hit?.object.userData.itemId;
      selectRef.current(typeof itemId === 'number' ? itemId : null);
    };

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      desired.radius = Math.max(
        7,
        Math.min(150, desired.radius * (1 + event.deltaY * 0.0012)),
      );
    };

    const onContextMenu = (event: Event) => event.preventDefault();

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    renderer.domElement.addEventListener('contextmenu', onContextMenu);

    const clock = new THREE.Clock();
    let frame = 0;

    const animate = () => {
      frame = requestAnimationFrame(animate);
      const delta = Math.min(0.06, clock.getDelta());

      const lerp = 1 - Math.exp(-delta * 7);
      orbit.theta += (desired.theta - orbit.theta) * lerp;
      orbit.phi += (desired.phi - orbit.phi) * lerp;
      orbit.radius += (desired.radius - orbit.radius) * lerp;
      orbit.target.lerp(desired.target, lerp);

      const sinPhi = Math.sin(orbit.phi);
      camera.position.set(
        orbit.target.x + orbit.radius * sinPhi * Math.sin(orbit.theta),
        orbit.target.y + orbit.radius * Math.cos(orbit.phi),
        orbit.target.z + orbit.radius * sinPhi * Math.cos(orbit.theta),
      );
      camera.lookAt(orbit.target);

      const liveAgents = agentsRef.current;
      refs.agentMeshes.forEach((mesh, index) => {
        const agent = liveAgents[index];
        if (!agent || agent.cell == null) {
          mesh.visible = false;
          return;
        }
        mesh.visible = true;
        const width = widthRef.current;
        const targetX = (agent.cell % width) + 0.5;
        const targetZ = Math.floor(agent.cell / width) + 0.5;
        const follow = 1 - Math.exp(-delta * 8);
        mesh.position.x += (targetX - mesh.position.x) * follow;
        mesh.position.z += (targetZ - mesh.position.z) * follow;
      });

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      clearGroup(world);
      clearGroup(agentsGroup);
      renderer.dispose();
      if (renderer.forceContextLoss) renderer.forceContextLoss();
      if (renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
      registry.current = { selectable: [], agentMeshes: [] };
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const refs = registry.current;
    const world = refs.world;
    const agentsGroup = refs.agentsGroup;
    if (!world || !agentsGroup) return;

    refs.selection = undefined;
    clearGroup(world);
    clearGroup(agentsGroup);
    refs.selectable = [];
    refs.agentMeshes = [];

    const { width: W, height: H } = state.grid;
    const centerX = W / 2;
    const centerZ = H / 2;

    const floorGeometry = new THREE.PlaneGeometry(W + 4, H + 4);
    const floorMaterial = new THREE.MeshStandardMaterial({
      color: 0x080d18,
      roughness: 0.92,
      metalness: 0.1,
    });
    const floor = new THREE.Mesh(floorGeometry, floorMaterial);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(centerX, -0.03, centerZ);
    floor.receiveShadow = true;
    world.add(floor);

    const grid = new THREE.GridHelper(
      Math.max(W, H) + 4,
      Math.max(W, H) + 4,
      0x1b2940,
      0x101a2c,
    );
    grid.position.set(centerX, 0, centerZ);
    world.add(grid);

    const pickingLength = (rack: RackModule) =>
      0.42 + (CAPACITY[rack.tp] / 9) * 0.42;

    const cargoGeometry = new THREE.BoxGeometry(0.84, 1, 0.84);
    const familyMaterials = new Map<string, THREE.MeshStandardMaterial>();
    const materialFor = (color: string) => {
      const existing = familyMaterials.get(color);
      if (existing) return existing;
      const material = new THREE.MeshStandardMaterial({
        color: new THREE.Color(color),
        roughness: 0.62,
        metalness: 0.08,
      });
      familyMaterials.set(color, material);
      return material;
    };

    const offMaterial = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.85,
      transparent: true,
      opacity: 0.4,
    });
    const violationMaterial = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0x4c0519,
      roughness: 0.55,
    });

    const heatMaterials = Array.from({ length: 10 }, (_, index) =>
      new THREE.MeshStandardMaterial({
        color: heatColor(index / 9),
        roughness: 0.6,
        emissive: heatColor(index / 9),
        emissiveIntensity: 0.08,
      }),
    );
    const abcMaterials: Record<Rotation, THREE.MeshStandardMaterial> = {
      A: materialFor(ROTATION_COLORS.A),
      B: materialFor(ROTATION_COLORS.B),
      C: materialFor(ROTATION_COLORS.C),
    };

    const racks = state.items.filter((item): item is RackModule => item.t === 'rack');
    const dense = racks.length > 340;
    const showPicking = layer !== 'alt';
    const showReserve = layer !== 'pick';

    const materialForRack = (rack: RackModule, reserve: boolean): THREE.Material => {
      if (rack.off) return offMaterial;
      if (rack.fam !== rack.zf || rack.hf !== rack.hz) return violationMaterial;
      if (layer === 'abc') return abcMaterials[rack.c];
      if (layer === 'heat') {
        const cell = rack.y * W + rack.x;
        const value = Math.min(1, simulation.eff[cell] / 0.6);
        return heatMaterials[Math.max(0, Math.min(9, Math.round(value * 9)))];
      }
      if (layer === 'alt') return materialFor(FAMILY_COLORS[rack.hf]);
      return materialFor(FAMILY_COLORS[rack.fam]);
    };

    for (const rack of racks) {
      const cx = rack.x + 0.5;
      const cz = rack.y + 0.5;

      if (showPicking && rack.tp !== '0') {
        const height = pickingLength(rack);
        const mesh = new THREE.Mesh(cargoGeometry, materialForRack(rack, false));
        mesh.scale.y = height;
        mesh.position.set(cx, height / 2 + 0.02, cz);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.itemId = rack.id;
        world.add(mesh);
        refs.selectable.push(mesh);
      }

      if (showReserve) {
        const levels = dense ? 1 : 2;
        const levelHeight = dense ? 2.05 : 0.78;
        const startY = dense ? 1.15 : 1.08;
        for (let level = 0; level < levels; level += 1) {
          const mesh = new THREE.Mesh(cargoGeometry, materialForRack(rack, true));
          const y = startY + level * (levelHeight + 0.08) + levelHeight / 2;
          mesh.scale.y = levelHeight;
          mesh.position.set(cx, y, cz);
          mesh.castShadow = !dense;
          mesh.receiveShadow = true;
          mesh.userData.itemId = rack.id;
          world.add(mesh);
          refs.selectable.push(mesh);
        }
      }
    }

    const metalMaterial = new THREE.MeshStandardMaterial({
      color: 0x9aa7ba,
      roughness: 0.32,
      metalness: 0.86,
    });
    const pillarGeometry = new THREE.BoxGeometry(0.075, RACK_HEIGHT, 0.075);
    const pillars = new THREE.InstancedMesh(
      pillarGeometry,
      metalMaterial,
      racks.length * 4,
    );
    const beamXGeometry = new THREE.BoxGeometry(0.92, 0.07, 0.07);
    const beamZGeometry = new THREE.BoxGeometry(0.07, 0.07, 0.92);
    const beamX = new THREE.InstancedMesh(beamXGeometry, metalMaterial, racks.length);
    const beamZ = new THREE.InstancedMesh(beamZGeometry, metalMaterial, racks.length);
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3(1, 1, 1);
    let pillarIndex = 0;

    racks.forEach((rack, rackIndex) => {
      const corners = [
        [rack.x + 0.06, rack.y + 0.06],
        [rack.x + 0.94, rack.y + 0.06],
        [rack.x + 0.06, rack.y + 0.94],
        [rack.x + 0.94, rack.y + 0.94],
      ];
      corners.forEach(([x, z]) => {
        matrix.compose(
          new THREE.Vector3(x, RACK_HEIGHT / 2, z),
          quaternion.identity(),
          scale,
        );
        pillars.setMatrixAt(pillarIndex, matrix);
        pillarIndex += 1;
      });
      matrix.compose(
        new THREE.Vector3(rack.x + 0.5, RACK_HEIGHT - 0.12, rack.y + 0.08),
        quaternion.identity(),
        scale,
      );
      beamX.setMatrixAt(rackIndex, matrix);
      matrix.compose(
        new THREE.Vector3(rack.x + 0.08, RACK_HEIGHT - 0.12, rack.y + 0.5),
        quaternion.identity(),
        scale,
      );
      beamZ.setMatrixAt(rackIndex, matrix);
    });
    pillars.instanceMatrix.needsUpdate = true;
    beamX.instanceMatrix.needsUpdate = true;
    beamZ.instanceMatrix.needsUpdate = true;
    pillars.castShadow = true;
    pillarGeometry.computeBoundingSphere();
    world.add(pillars);
    world.add(beamX);
    world.add(beamZ);

    for (const item of state.items) {
      if (item.t === 'rack') continue;
      const zone = item as ZoneItem;
      const color = ZONE_COLORS[zone.t];
      if (zone.t === 'blk') {
        const geometry = new THREE.BoxGeometry(zone.w - 0.1, 1.2, zone.h - 0.1);
        const material = new THREE.MeshStandardMaterial({
          color,
          roughness: 0.9,
          metalness: 0.05,
        });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(zone.x + zone.w / 2, 0.6, zone.y + zone.h / 2);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        world.add(mesh);
      } else {
        const geometry = new THREE.PlaneGeometry(zone.w - 0.08, zone.h - 0.08);
        const material = new THREE.MeshStandardMaterial({
          color,
          transparent: true,
          opacity: zone.t === 'esp' ? 0.36 : 0.24,
          roughness: 0.4,
          metalness: 0.2,
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(zone.x + zone.w / 2, 0.02, zone.y + zone.h / 2);
        mesh.receiveShadow = true;
        world.add(mesh);

        if (zone.t === 'esp') {
          const volume = new THREE.Mesh(
            new THREE.BoxGeometry(zone.w - 0.2, 1.5, zone.h - 0.2),
            new THREE.MeshStandardMaterial({
              color: 0xfb7185,
              transparent: true,
              opacity: 0.16,
              roughness: 0.4,
            }),
          );
          volume.position.set(zone.x + zone.w / 2, 0.75, zone.y + zone.h / 2);
          world.add(volume);
        }
      }
    }

    const zoneLabels: Record<ZoneItem['t'], string> = {
      rec: 'Recepción',
      des: 'Despacho',
      pick: 'Picking / Packing',
      stg: 'Staging',
      esp: 'ESPECIALES · 44',
      blk: '',
    };
    const seenZones = new Set<string>();
    for (const item of state.items) {
      if (item.t === 'rack') continue;
      const zone = item as ZoneItem;
      const label = zoneLabels[zone.t];
      if (!label || seenZones.has(zone.t)) continue;
      if (zone.t === 'rec' || zone.t === 'des') continue;
      seenZones.add(zone.t);
      world.add(
        makeLabel(
          label,
          `#${new THREE.Color(ZONE_COLORS[zone.t]).getHexString()}`,
          zone.x + zone.w / 2,
          0.5,
          zone.y + zone.h / 2,
          zone.t === 'esp' ? 0.9 : 1,
        ),
      );
    }

    if (state.tunnel) {
      const tunnel = state.tunnel;
      const geometry = new THREE.PlaneGeometry(tunnel.w - 0.1, tunnel.h - 0.1);
      const material = new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.18,
        roughness: 0.5,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(tunnel.x + tunnel.w / 2, 0.04, tunnel.y + tunnel.h / 2);
      world.add(mesh);
      world.add(
        makeLabel(
          'TÚNEL CENTRAL',
          '#facc15',
          tunnel.x + tunnel.w / 2,
          0.55,
          tunnel.y + tunnel.h / 2,
          1,
        ),
      );
    }

    const orderedAisles = normalizeAisles(state.aisles);
    orderedAisles.forEach((aisle, index) => {
      world.add(
        makeLabel(
          `Pasillo ${aisle.number}`,
          aisle.crossesTunnel ? '#facc15' : '#cbd5f5',
          2 + 3 * index + 0.5,
          0.38,
          1.25,
          0.72,
        ),
      );
    });

    const operatorMaterial = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      roughness: 0.55,
    });
    const operatorHeadMaterial = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      roughness: 0.5,
    });
    const forkliftMaterial = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.45,
      metalness: 0.3,
    });
    const forkMaterial = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.3,
      metalness: 0.8,
    });
    const bodyGeometry = new THREE.BoxGeometry(0.24, 0.42, 0.24);
    const headGeometry = new THREE.SphereGeometry(0.14, 12, 12);
    const chassisGeometry = new THREE.BoxGeometry(0.72, 0.34, 0.92);
    const mastGeometry = new THREE.BoxGeometry(0.08, 0.9, 0.08);
    const forkGeometry = new THREE.BoxGeometry(0.5, 0.06, 0.08);

    const forklifts = Math.max(1, Math.min(12, state.forklifts ?? 2));
    const agentCount = state.operators + forklifts;
    for (let index = 0; index < agentCount; index += 1) {
      const group = new THREE.Group();
      if (index < state.operators) {
        const body = new THREE.Mesh(bodyGeometry, operatorMaterial);
        body.position.y = 0.21;
        body.castShadow = true;
        const head = new THREE.Mesh(headGeometry, operatorHeadMaterial);
        head.position.y = 0.56;
        head.castShadow = true;
        group.add(body, head);
      } else {
        const chassis = new THREE.Mesh(chassisGeometry, forkliftMaterial);
        chassis.position.y = 0.17;
        chassis.castShadow = true;
        const mast = new THREE.Mesh(mastGeometry, forkMaterial);
        mast.position.set(0.28, 0.55, 0);
        mast.castShadow = true;
        const fork = new THREE.Mesh(forkGeometry, forkMaterial);
        fork.position.set(0.28, 0.12, 0.4);
        group.add(chassis, mast, fork);
      }
      group.position.set(centerX, 0, centerZ);
      agentsGroup.add(group);
      refs.agentMeshes.push(group);
    }

    return () => {
      clearGroup(world);
      clearGroup(agentsGroup);
      refs.selectable = [];
      refs.agentMeshes = [];
      refs.selection = undefined;
    };
  }, [state, layer, simulation.eff]);

  useEffect(() => {
    const refs = registry.current;
    const world = refs.world;
    if (!world) return;
    if (refs.selection) {
      world.remove(refs.selection);
      disposeObject(refs.selection);
      refs.selection = undefined;
    }
    if (selectedId == null) return;
    const item = state.items.find((entry) => entry.id === selectedId);
    if (!item) return;
    const geometry = new THREE.BoxGeometry(
      item.w + 0.12,
      RACK_HEIGHT + 0.2,
      item.h + 0.12,
    );
    const edges = new THREE.EdgesGeometry(geometry);
    geometry.dispose();
    const material = new THREE.LineBasicMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.95,
    });
    const line = new THREE.LineSegments(edges, material);
    line.position.set(item.x + item.w / 2, (RACK_HEIGHT + 0.2) / 2, item.y + item.h / 2);
    if (item.t !== 'rack') {
      line.scale.y = 0.05;
      line.position.y = 0.15;
    }
    world.add(line);
    refs.selection = line;
    return () => {
      if (refs.selection === line) {
        world.remove(line);
        geometry.dispose();
        edges.dispose();
        material.dispose();
        refs.selection = undefined;
      }
    };
  }, [selectedId, state, layer]);

  useEffect(() => {
    const refs = registry.current;
    if (!refs.desired) return;
    const { width: W, height: H } = state.grid;
    const longest = Math.max(W, H);
    const center = new THREE.Vector3(W / 2, 0, H / 2);
    const presets: Record<CameraPreset, OrbitState> = {
      iso: { theta: 0.62, phi: 0.9, radius: longest * 1.65, target: center },
      top: { theta: 0.03, phi: 0.04, radius: longest * 1.65, target: center },
      tunnel: {
        theta: 1.58,
        phi: 1.05,
        radius: longest * 0.95,
        target: center,
      },
      aisles: {
        theta: 0.32,
        phi: 1.0,
        radius: longest * 1.2,
        target: new THREE.Vector3(W / 2, 0, H / 2 - 1.5),
      },
    };
    const next = presets[cameraPreset];
    refs.desired.theta = next.theta;
    refs.desired.phi = next.phi;
    refs.desired.radius = next.radius;
    refs.desired.target.copy(next.target);
  }, [cameraPreset, state.grid.width, state.grid.height]);

  return (
    <div
      ref={containerRef}
      className="relative h-[520px] w-full overflow-hidden rounded-lg bg-[#060913]"
      aria-label="Vista 3D del almacén"
    />
  );
}
