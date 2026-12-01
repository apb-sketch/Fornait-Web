import type { AppBase, Material } from 'playcanvas';
import { Entity, Mesh, MeshInstance, PRIMITIVE_LINES } from 'playcanvas';

import { assets as basePieceCollisionAssets } from '../reference/fortnite-43.11/build-piece-collisions.json';
import { wallCollisionStudy } from '../reference/provenance.json';

type Hull = { vertices: number[][]; indices: number[] };
const basePieceNames = ['Floor', 'RoofC', 'StairW', 'Solid'] as const;
const source43_11Hulls = Object.fromEntries(basePieceCollisionAssets.map(({ name, hulls }) => [name, hulls])) as Record<
    (typeof basePieceNames)[number],
    Hull[]
>;
const hulls: Readonly<Record<string, Hull[]>> = {
    ...wallCollisionStudy.hulls,
    ...Object.fromEntries(basePieceNames.map((name) => [name, source43_11Hulls[name]]))
};
export const collisionStudyNames = Object.keys(hulls);

export function getCollisionHulls(name: string): readonly Hull[] | undefined {
    return hulls[name];
}

export function getCollisionTriangles(name: string) {
    if (!hulls[name]?.length) return undefined;
    const positions: number[] = [];
    const indices: number[] = [];
    for (const hull of hulls[name]) {
        const base = positions.length / 3;
        // The FortnitePorting GLBs store Unreal asset-local (X, Z, Y) in meters.
        for (const [x, y, z] of hull.vertices) positions.push(x / 100, z / 100, y / 100);
        for (const index of hull.indices) indices.push(base + index);
    }
    return { positions, indices };
}

export function createCollisionWire(app: AppBase, name: string, material: Material): Entity | undefined {
    const geometry = getCollisionTriangles(name);
    if (!geometry) return undefined;
    const edges = new Set<string>();
    const lines: number[] = [];
    for (let i = 0; i < geometry.indices.length; i += 3) {
        const a = geometry.indices[i];
        const b = geometry.indices[i + 1];
        const c = geometry.indices[i + 2];
        for (const [u, v] of [
            [a, b],
            [b, c],
            [c, a]
        ]) {
            const key = u < v ? `${u}:${v}` : `${v}:${u}`;
            if (edges.has(key)) continue;
            edges.add(key);
            lines.push(u, v);
        }
    }
    const mesh = new Mesh(app.graphicsDevice);
    mesh.setPositions(geometry.positions);
    mesh.setIndices(lines);
    mesh.update(PRIMITIVE_LINES);
    const entity = new Entity(`hitbox-${name}`);
    const instance: MeshInstance = new MeshInstance(mesh, material, entity);
    entity.addComponent('render', { meshInstances: [instance], castShadows: false, receiveShadows: false });
    return entity;
}
