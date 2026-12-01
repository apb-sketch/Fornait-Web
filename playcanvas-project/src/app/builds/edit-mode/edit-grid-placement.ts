import buildPieceBounds from '../reference/fortnite-43.11/build-piece-bounds.json';
import { rampAndConeEditStudy } from '../reference/provenance.json';

import { getCollisionTriangles } from './collision-study';

export type HorizontalBuild = 'floor' | 'cone' | 'ramp';

const baseMesh = { floor: 'Floor', cone: 'RoofC', ramp: 'StairW' } as const;
// 43.11 BodySetup bounds center the viewer grid on the original asset footprint.
// This asset-local center offset is separate from the still-unverified player build-grid pitch.
export const footprintCenterDepth = buildPieceBounds.sharedHorizontalPieceFootprint.centerOffsetMeters;

export function getEditGridPlacement(kind: HorizontalBuild) {
    const layout = rampAndConeEditStudy[kind];
    const geometry = getCollisionTriangles(baseMesh[kind]);
    if (!geometry) throw new Error('Missing collision geometry for ' + kind);
    const vertices: { height: number; depth: number }[] = [];
    for (let i = 0; i < geometry.positions.length; i += 3) {
        vertices.push({ height: geometry.positions[i + 1], depth: geometry.positions[i + 2] });
    }
    const scale = 'componentScale' in layout ? layout.componentScale : 1;
    const halfThickness = (layout.extent.Z * scale) / 100;
    const spacing = 'extraSpacing' in layout ? layout.extraSpacing : 0;
    // The grids keep the source spacing and sit in the center of the 512 cm piece footprint.
    const columnStep = (layout.extent.X * 2 + spacing) / 100;
    const rowStep = (layout.extent.Y * 2 + spacing) / 100;
    let height;
    if (kind === 'cone') {
        height = Math.min(...vertices.map((vertex) => vertex.height)) + halfThickness;
    } else if (kind === 'floor') {
        height = Math.max(...vertices.map((vertex) => vertex.height)) - halfThickness;
    } else {
        const depths = vertices.map((vertex) => vertex.depth);
        const farthest = Math.max(...depths);
        const nearest = Math.min(...depths);
        const rimHeight = (depth: number) =>
            Math.max(...vertices.filter((vertex) => vertex.depth === depth).map((vertex) => vertex.height));
        height = Math.min(rimHeight(nearest), rimHeight(farthest)) - halfThickness;
    }
    return { dimension: layout.dimension, scale, columnStep, rowStep, height };
}
