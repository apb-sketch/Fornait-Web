import type { AppBase, ContainerResource, Material, StandardMaterial } from 'playcanvas';
import { BLEND_NORMAL, Entity, Ray, Vec3 } from 'playcanvas';

import { bindings } from '../../mechanics/keys/defaults';
import { androidManualWallEdit, projectGallery } from '../provenance.json';
import { verifiedNativeGridPlacement } from '../reference/provenance.json';
import { manualEditWoodPreview } from '../wood/provenance.json';

const layout = verifiedNativeGridPlacement.Android;
const { componentOriginsInWallLocalCmXyz } = layout.verifiedWallLocalOriginAndHitLookup;
const pulse = manualEditWoodPreview.Android.nativeActorVisibility.shaderOutput;

export const androidBuild = androidManualWallEdit.targetBuild;

function centimetersToWorld([x, y, z]: number[]): Vec3 {
    return new Vec3(x / 100, z / 100, -y / 100);
}

export function createAndroidGridStudy(
    app: AppBase,
    camera: Entity,
    gallery: Entity,
    assets: {
        tile: ContainerResource;
        wall: ContainerResource;
        blue: Material;
        selected: Material;
        wood: StandardMaterial;
    }
): void {
    const root = new Entity('android-grid-study');
    root.setLocalPosition(projectGallery.blueTileX, 0, projectGallery.firstRowZ);
    gallery.addChild(root);

    const overlays = new Entity('android-grid-cells');
    root.addChild(overlays);
    const [scaleX, scaleY, scaleZ] = layout.componentScaleXyz;
    const cells = componentOriginsInWallLocalCmXyz.map((position, index) => {
        const cell = assets.tile.instantiateRenderEntity({ castShadows: false });
        cell.name = `android-grid-cell-${index + 1}`;
        cell.setLocalPosition(centimetersToWorld(position));
        cell.setLocalScale(scaleX, scaleZ, scaleY);
        overlays.addChild(cell);
        const meshes = cell.findComponents('render').flatMap((render) => render.meshInstances);
        for (const mesh of meshes) mesh.material = assets.blue;
        return { meshes, selected: false };
    });

    const pulseMaterial = assets.wood.clone();
    pulseMaterial.name = 'Wood study · Android opacity curve';
    pulseMaterial.blendType = BLEND_NORMAL;
    pulseMaterial.depthWrite = false;
    pulseMaterial.opacity = (pulse.alphaMinimum + pulse.alphaMaximum) / 2;
    pulseMaterial.update();

    // Use the native wall-local frame and preserve the exported wooden frame and its pivot.
    const wall = assets.wall.instantiateRenderEntity({ castShadows: false });
    wall.name = 'android-pulse-sample';
    root.addChild(wall);
    for (const render of wall.findComponents('render')) {
        for (const mesh of render.meshInstances) mesh.material = pulseMaterial;
    }

    const canvas = app.graphicsDevice.canvas;
    const ray = new Ray();
    const hit = new Vec3();
    const canInteract = () =>
        (document.pointerLockElement === canvas || document.pointerLockElement === document.body) &&
        !document.body.classList.contains('settings-open') &&
        camera.getPosition().x >= projectGallery.detailsMinCameraX;

    function toggle(index: number) {
        const cell = cells[index];
        cell.selected = !cell.selected;
        for (const mesh of cell.meshes) mesh.material = cell.selected ? assets.selected : assets.blue;
    }

    const handleClick = (event: MouseEvent) => {
        if (event.defaultPrevented || event.button !== 0 || !canInteract() || !overlays.enabled) return;
        ray.origin.copy(camera.getPosition());
        ray.direction.copy(camera.forward);
        let nearest = Infinity;
        let index = -1;
        cells.forEach(({ meshes }, cellIndex) => {
            for (const mesh of meshes) {
                if (!mesh.aabb.intersectsRay(ray, hit)) continue;
                const distance = hit.distance(ray.origin);
                if (distance < nearest) {
                    nearest = distance;
                    index = cellIndex;
                }
            }
        });
        if (index >= 0) toggle(index);
    };
    const handleKey = (event: KeyboardEvent) => {
        if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || !canInteract()) return;
        const gridToggle = event.code === 'KeyP' && bindings.dance === 'KeyP';
        if (!gridToggle && Object.values(bindings).includes(event.code)) return;
        if (event.code === 'KeyP') {
            overlays.enabled = !overlays.enabled;
        } else if (event.code === 'KeyR') {
            cells.forEach((cell, index) => {
                if (cell.selected) toggle(index);
            });
        } else if (overlays.enabled && /^Digit[1-9]$/.test(event.code)) {
            toggle(Number(event.code.slice(-1)) - 1);
        }
    };

    const mean = (pulse.alphaMinimum + pulse.alphaMaximum) / 2;
    const amplitude = (pulse.alphaMaximum - pulse.alphaMinimum) / 2;
    const startedAt = performance.now();
    const update = () => {
        const elapsedSeconds = (performance.now() - startedAt) / 1000;
        const phase = ((elapsedSeconds % pulse.periodSeconds) / pulse.periodSeconds) * 2 * Math.PI + pulse.phaseRadians;
        pulseMaterial.opacity = mean + amplitude * Math.sin(phase);
        pulseMaterial.update();
    };
    update();
    app.on('update', update);
    canvas.addEventListener('mousedown', handleClick);
    window.addEventListener('keydown', handleKey);
    app.once('destroy', () => {
        canvas.removeEventListener('mousedown', handleClick);
        window.removeEventListener('keydown', handleKey);
        app.off('update', update);
        pulseMaterial.destroy();
    });
}
