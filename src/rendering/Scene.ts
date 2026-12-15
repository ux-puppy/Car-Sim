import * as THREE from 'three';
import type {
  ShadowMapFilter,
  SimulationSettingsParams,
} from '../simulation/SimulationSettings';

const SUN_OFFSET = new THREE.Vector3(20, 35, 12);
const _focus = new THREE.Vector3();

function shadowMapType(filter: ShadowMapFilter): THREE.ShadowMapType {
  if (filter === 'basic') return THREE.BasicShadowMap;
  if (filter === 'pcf') return THREE.PCFShadowMap;
  if (filter === 'vsm') return THREE.VSMShadowMap;
  return THREE.PCFSoftShadowMap;
}

export class SimScene {
  readonly scene = new THREE.Scene();
  readonly renderer: THREE.WebGLRenderer;
  readonly sun: THREE.DirectionalLight;
  private pixelRatioCap = 2;
  private shadowFollow = true;
  private shadowFrustumM = 40;
  private shadowsEnabled = true;

  constructor(canvas: HTMLCanvasElement) {
    this.scene.background = new THREE.Color(0x8eb4c8);
    this.scene.fog = new THREE.Fog(0x8eb4c8, 40, 120);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
    });
    if (!this.renderer.getContext()) {
      throw new Error(
        'WebGL is unavailable. Try updating your GPU drivers or disabling hardware acceleration blockers.',
      );
    }
    this.pixelRatioCap = 2;
    this.renderer.setPixelRatio(this.effectivePixelRatio());
    this.renderer.setClearColor(0x8eb4c8, 1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const hemi = new THREE.HemisphereLight(0xddeeff, 0x445533, 0.55);
    this.scene.add(hemi);

    this.sun = new THREE.DirectionalLight(0xfff5e6, 1.1);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.radius = 1;
    this.sun.shadow.blurSamples = 8;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    this.placeSun(_focus.set(0, 0, 0), false);

    const fill = new THREE.DirectionalLight(0xaaccff, 0.25);
    fill.position.set(-15, 10, -20);
    this.scene.add(fill);
  }

  applySettings(settings: SimulationSettingsParams): void {
    this.pixelRatioCap = settings.pixelRatioCap;
    this.shadowsEnabled = settings.shadowsEnabled;
    this.shadowFollow = settings.shadowFollow;
    this.shadowFrustumM = settings.shadowFrustumM;
    this.renderer.shadowMap.enabled = settings.shadowsEnabled;
    this.sun.castShadow = settings.shadowsEnabled;

    const nextType = shadowMapType(settings.shadowFilter);
    if (this.renderer.shadowMap.type !== nextType) {
      this.renderer.shadowMap.type = nextType;
      this.disposeShadowMap();
    }
    if (
      this.sun.shadow.mapSize.x !== settings.shadowMapSize ||
      this.sun.shadow.mapSize.y !== settings.shadowMapSize
    ) {
      this.sun.shadow.mapSize.set(settings.shadowMapSize, settings.shadowMapSize);
      this.disposeShadowMap();
    }

    this.sun.shadow.bias = settings.shadowBias;
    this.sun.shadow.normalBias = settings.shadowNormalBias;
    this.sun.shadow.radius = settings.shadowRadius;
    this.sun.shadow.blurSamples = settings.shadowBlurSamples;
    this.applyShadowVolume();

    if (settings.fogEnabled) {
      if (!this.scene.fog) {
        this.scene.fog = new THREE.Fog(0x8eb4c8, 25, 80);
      }
    } else {
      this.scene.fog = null;
    }
    this.renderer.setPixelRatio(this.effectivePixelRatio());
  }

  /** Recentres the sun’s shadow volume on the chassis when follow is on. */
  updateShadows(focus: THREE.Vector3): void {
    if (!this.shadowsEnabled) return;
    this.placeSun(focus, this.shadowFollow);
  }

  private placeSun(focus: THREE.Vector3, follow: boolean): void {
    if (follow) {
      this.sun.position.copy(focus).add(SUN_OFFSET);
      this.sun.target.position.copy(focus);
    } else {
      this.sun.position.copy(SUN_OFFSET);
      this.sun.target.position.set(0, 0, 0);
    }
    this.sun.target.updateMatrixWorld();
    this.sun.updateMatrixWorld();
    this.applyShadowVolume();
  }

  private applyShadowVolume(): void {
    const half = this.shadowFrustumM;
    const cam = this.sun.shadow.camera;
    cam.left = -half;
    cam.right = half;
    cam.top = half;
    cam.bottom = -half;
    cam.near = 1;
    cam.far = SUN_OFFSET.length() + half * 1.6 + 8;
    cam.updateProjectionMatrix();
  }

  private disposeShadowMap(): void {
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.renderer.shadowMap.needsUpdate = true;
  }

  private effectivePixelRatio(): number {
    return Math.min(window.devicePixelRatio || 1, this.pixelRatioCap);
  }

  resize(width: number, height: number): void {
    const cssW = Math.max(1, Math.floor(width));
    const cssH = Math.max(1, Math.floor(height));
    this.renderer.setPixelRatio(this.effectivePixelRatio());
    this.renderer.setSize(cssW, cssH, false);
    const el = this.renderer.domElement;
    el.style.width = `${cssW}px`;
    el.style.height = `${cssH}px`;
    el.style.display = 'block';
    el.style.maxWidth = '100%';
    el.style.maxHeight = '100%';
  }

  render(camera: THREE.Camera): void {
    this.renderer.render(this.scene, camera);
  }
}
