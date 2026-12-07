import * as THREE from 'three';
import type { SimulationSettingsParams } from '../simulation/SimulationSettings';

export class SimScene {
  readonly scene = new THREE.Scene();
  readonly renderer: THREE.WebGLRenderer;
  readonly sun: THREE.DirectionalLight;
  private pixelRatioCap = 2;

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
    this.sun.position.set(20, 35, 12);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.left = -40;
    this.sun.shadow.camera.right = 40;
    this.sun.shadow.camera.top = 40;
    this.sun.shadow.camera.bottom = -40;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 80;
    this.scene.add(this.sun);

    const fill = new THREE.DirectionalLight(0xaaccff, 0.25);
    fill.position.set(-15, 10, -20);
    this.scene.add(fill);
  }

  applySettings(settings: SimulationSettingsParams): void {
    this.pixelRatioCap = settings.pixelRatioCap;
    this.renderer.shadowMap.enabled = settings.shadowsEnabled;
    this.sun.castShadow = settings.shadowsEnabled;
    if (
      this.sun.shadow.mapSize.x !== settings.shadowMapSize ||
      this.sun.shadow.mapSize.y !== settings.shadowMapSize
    ) {
      this.sun.shadow.mapSize.set(settings.shadowMapSize, settings.shadowMapSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    if (settings.fogEnabled) {
      if (!this.scene.fog) {
        this.scene.fog = new THREE.Fog(0x8eb4c8, 25, 80);
      }
    } else {
      this.scene.fog = null;
    }
    this.renderer.setPixelRatio(this.effectivePixelRatio());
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