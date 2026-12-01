import type { ContainerResource, Material, MeshInstance, StandardMaterial } from 'playcanvas';
import { BLEND_NORMAL, Color, Entity, Ray, StandardMaterial as PreviewMaterial, Vec3 } from 'playcanvas';

import type { EditInput } from '../../builds/edit-mode/edit-input';
import { verifiedNativeGridPlacement } from '../../builds/reference/provenance.json';
import { addDoorLeaf } from '../../builds/wood/door-leaf';
import { manualEditWoodPreview } from '../../builds/wood/provenance.json';

import { getWallPatterns, solidWallPattern } from './patterns';

const layout = verifiedNativeGridPlacement.Android;
const pulse = manualEditWoodPreview.Android.nativeActorVisibility.shaderOutput;

function renderMeshes(entity: Entity): MeshInstance[] {
    return entity.findComponents('render').flatMap((render) => render.meshInstances);
}

export function createEditableWall(
    root: Entity,
    input: EditInput,
    assets: {
        tile: ContainerResource;
        walls: ReadonlyMap<string, ContainerResource>;
        door: ContainerResource;
        doorMaterial: Material;
        blue: Material;
        selected: Material;
        wood: StandardMaterial;
    }
): void {
    const patterns = getWallPatterns(new Set(assets.walls.keys()));
    const grid = new Entity('wall-edit-grid');
    root.addChild(grid);
    grid.enabled = false;
    const [sx, sy, sz] = layout.componentScaleXyz;
    const cells = layout.verifiedWallLocalOriginAndHitLookup.componentOriginsInWallLocalCmXyz.map(
        ([x, y, z], index) => {
            const cell = assets.tile.instantiateRenderEntity({ castShadows: false });
            cell.name = `wall-edit-cell-${index + 1}`;
            cell.setLocalPosition(x / 100, z / 100, -y / 100);
            cell.setLocalScale(sx, sz, sy);
            grid.addChild(cell);
            const meshes = renderMeshes(cell);
            for (const mesh of meshes) mesh.material = assets.blue;
            return meshes;
        }
    );
    const pulseMaterial = new PreviewMaterial();
    pulseMaterial.name = 'Editable wall · untextured pulse study';
    pulseMaterial.diffuse = new Color(0.68, 0.71, 0.75);
    pulseMaterial.gloss = 0;
    pulseMaterial.blendType = BLEND_NORMAL;
    pulseMaterial.depthWrite = false;
    const mean = (pulse.alphaMinimum + pulse.alphaMaximum) / 2;
    const amplitude = (pulse.alphaMaximum - pulse.alphaMinimum) / 2;
    pulseMaterial.opacity = mean;
    pulseMaterial.update();

    let committed = solidWallPattern;
    let selection = committed;
    let editing = false;
    let dragging = false;
    let dragSourceSelected: boolean | undefined;
    let startedAt = 0;

    type WallPiece = {
        entity: Entity;
        meshes: MeshInstance[];
        name: string;
        leaf?: Entity;
        leafMeshes: MeshInstance[];
    };
    const pieces = new Map<number, WallPiece>();
    let visible: WallPiece | undefined;
    function showWall(mask: number): WallPiece {
        const pattern = patterns.get(mask);
        const resource = pattern && assets.walls.get(pattern.mesh);
        if (!resource || !pattern) throw new Error(`Missing wall model for edit pattern ${mask}`);
        let piece = pieces.get(mask);
        if (!piece) {
            const entity = resource.instantiateRenderEntity({ castShadows: false });
            entity.name = `editable-wall-${pattern.mesh}${pattern.mirrored ? '-mirrored' : ''}`;
            if (pattern.mirrored) entity.setLocalScale(-1, 1, 1);
            root.addChild(entity);
            const meshes = renderMeshes(entity);
            const leaf = addDoorLeaf(entity, pattern.mesh, assets.door, assets.doorMaterial);
            piece = {
                entity,
                meshes,
                name: pattern.mesh,
                leaf,
                leafMeshes: leaf ? renderMeshes(leaf) : []
            };
            pieces.set(mask, piece);
        }
        if (visible && visible !== piece) visible.entity.enabled = false;
        for (const mesh of piece.meshes) mesh.material = editing ? pulseMaterial : assets.wood;
        for (const mesh of piece.leafMeshes) mesh.material = editing ? pulseMaterial : assets.doorMaterial;
        piece.entity.enabled = true;
        return piece;
    }
    visible = showWall(committed);

    const ray = new Ray();
    const hit = new Vec3();

    function aim() {
        const aimed = input.aim();
        ray.origin.copy(aimed.origin);
        ray.direction.copy(aimed.direction);
    }

    function showSelection() {
        cells.forEach((meshes, index) => {
            const material = selection & (1 << index) ? assets.selected : assets.blue;
            for (const mesh of meshes) mesh.material = material;
        });
        visible = showWall(patterns.has(selection) ? selection : committed);
    }

    function begin() {
        editing = true;
        selection = committed;
        startedAt = performance.now();
        grid.enabled = true;
        showSelection();
    }

    function volumes(piece: WallPiece) {
        const shapes = [{ node: piece.entity, name: piece.name }];
        if (piece.leaf) shapes.push({ node: piece.leaf, name: 'Door' });
        return shapes;
    }

    function finish(mask: number) {
        dragging = false;
        dragSourceSelected = undefined;
        editing = false;
        grid.enabled = false;
        if (mask !== committed) {
            visible = showWall(mask);
            if (input.commit(root, volumes(visible))) committed = mask;
        }
        visible = showWall(committed);
        input.close();
    }

    function selectAimedCell() {
        aim();
        let nearest = Infinity;
        let index = -1;
        cells.forEach((meshes, cellIndex) => {
            for (const mesh of meshes) {
                if (!mesh.aabb.intersectsRay(ray, hit)) continue;
                const distance = hit.distanceSq(ray.origin);
                if (distance < nearest) {
                    nearest = distance;
                    index = cellIndex;
                }
            }
        });
        if (index < 0) return;
        const bit = 1 << index;
        const isSelected = (selection & bit) !== 0;
        dragSourceSelected ??= isSelected;
        if (isSelected !== dragSourceSelected) return;
        selection ^= bit;
        showSelection();
    }

    input.register(
        root,
        {
            begin,
            cancel: () => finish(committed),
            reset: () => finish(solidWallPattern),
            down() {
                dragging = true;
                dragSourceSelected = undefined;
                selectAimedCell();
            },
            up() {
                if (!dragging) return;
                selectAimedCell();
                finish(patterns.has(selection) ? selection : committed);
            },
            update() {
                if (dragging) selectAimedCell();
                const t = (performance.now() - startedAt) / 1000;
                const phase = ((t % pulse.periodSeconds) / pulse.periodSeconds) * 2 * Math.PI + pulse.phaseRadians;
                pulseMaterial.opacity = mean + amplitude * Math.sin(phase);
                pulseMaterial.update();
            }
        },
        volumes(visible)
    );
    root.once('destroy', () => pulseMaterial.destroy());
}
