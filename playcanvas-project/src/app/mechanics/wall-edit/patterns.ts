import patterns4311 from '../../builds/reference/fortnite-43.11/wall-edit-patterns.json';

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
    // The mask orientation is the existing local grid mapping; cell states now
    // come from the captured Windows 43.11 pattern metadata.
    const order = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    for (const entry of patterns4311) {
        const name = entry.name;
        const [mesh, mirrored = false] = variants[name] ?? [name];
        if (!availableMeshes.has(mesh)) continue;
        const tiles = entry.tileData;
        if (!tiles || tiles.length !== order.length || tiles.some((v) => v !== 'BTV_Active' && v !== 'BTV_Inactive'))
            continue;
        const mask = order.reduce((value, index, cell) => value | (Number(tiles[index] === 'BTV_Inactive') << cell), 0);
        if (mask !== solidWallPattern) patterns.set(mask, { mesh, mirrored, source: `43.11 EMP_Wall_${name}` });
    }
    return patterns;
}
