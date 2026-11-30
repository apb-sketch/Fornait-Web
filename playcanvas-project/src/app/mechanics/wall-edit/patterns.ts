import reference from '../../builds/reference/provenance.json';

type Pattern = { mesh: string; mirrored: boolean; source: string };
const variants: Record<string, readonly [mesh: string, mirrored?: boolean]> = {
    ArchwayLarge_Left: ['ArchwayLarge', true],
    ArchwayLargeSupport: ['ArchwaySupportLarge'],
    ArchwayLargeSupport_Left: ['ArchwaySupportLarge', true],
    DoorSideR: ['DoorSide', true],
    Brace_TopRight: ['Brace', true],
    Brace_TopLeft: ['Brace'],
    RoofWall_TopLeft: ['RoofWall'],
    RoofWall_TopRight: ['RoofWall', true],
    HalfWallHalf_Right: ['HalfWallHalf', true],
    QuarterWallHalf_Right: ['QuarterWallHalf', true]
};

export const solidWallPattern = 0;

export function getWallPatterns(availableMeshes: ReadonlySet<string>): Map<number, Pattern> {
    const patterns = new Map<number, Pattern>([
        [solidWallPattern, { mesh: 'Solid', mirrored: false, source: 'Solid' }]
    ]);
    const order = reference.wallPatternEvidence.patternIndexRowsTopToBottomAlongPositiveX.flat();
    for (const entry of reference.entries) {
        const name = /^EMP_Wall_(.+)\.uasset$/.exec(entry.file)?.[1];
        if (!name) continue;
        const [mesh, mirrored = false] = variants[name] ?? [name];
        if (!availableMeshes.has(mesh)) continue;
        const properties = entry.versionEvidence.serializedProperties as { TileData?: string[] } | undefined;
        const tiles = properties?.TileData;
        if (!tiles || tiles.length !== order.length || tiles.some((v) => v !== 'BTV_Active' && v !== 'BTV_Inactive'))
            continue;
        const mask = order.reduce((value, index, cell) => value | (Number(tiles[index] === 'BTV_Inactive') << cell), 0);
        if (mask !== solidWallPattern) patterns.set(mask, { mesh, mirrored, source: entry.file });
    }
    return patterns;
}
