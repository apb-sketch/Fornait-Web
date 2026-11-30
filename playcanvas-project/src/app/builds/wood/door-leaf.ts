import type { ContainerResource, Entity, Material } from 'playcanvas';

import { doorActorDefaults } from '../reference/wood-variants-evidence.json';

const offsets = new Map(
    doorActorDefaults.map(({ serializedProperties: props }) => [props.StaticMesh.ObjectName, props.DoorOffset])
);

export function addDoorLeaf(parent: Entity, frame: string, resource: ContainerResource, material: Material) {
    const offset = offsets.get("StaticMesh'PBW_W1_" + frame + "'");
    if (!offset) return undefined;
    const leaf = resource.instantiateRenderEntity({ castShadows: false });
    leaf.name = 'wood-door-leaf';
    leaf.setLocalPosition(offset.X / 100, offset.Z / 100, offset.Y / 100);
    for (const render of leaf.findComponents('render')) {
        for (const mesh of render.meshInstances) mesh.material = material;
    }
    parent.addChild(leaf);
    return leaf;
}
