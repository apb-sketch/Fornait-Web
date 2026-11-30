"""Inspect cooked animation graphs and evaluate their transform layers offline."""
import argparse
import hashlib
import json
import math
from pathlib import Path

GRAPH_NAMES = {
    "Fortnite_M_Avg_Player_AnimBlueprint_C",
    "Player_OldInAir_AnimBP_C",
    "Player_Land_Proto_AnimBP_C",
}
NODE_FIELDS = (
    "Name", "Layer", "LayerGroup", "Group", "SlotName", "CachePoseName", "InputPoseNames",
    "AlphaInputType", "Alpha", "AlphaCurveName", "BlendMode", "BlendTime", "BlendType",
    "TransitionType", "LayerSetup", "BlendWeights", "BlendMasks", "bMeshSpaceRotationBlend",
    "bMeshSpaceScaleBlend", "bRootSpaceRotationBlend", "StateMachineIndexInClass",
    "bCanEnterTransition", "bLoopAnimation", "PlayRate", "StartPosition",
)


def provenance(path):
    raw = path.read_bytes()
    return {"path": path.as_posix(), "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}


def walk(value, prefix=""):
    if isinstance(value, dict):
        yield prefix, value
        for key, child in value.items():
            yield from walk(child, f"{prefix}.{key}" if prefix else key)
    elif isinstance(value, list):
        for i, child in enumerate(value):
            yield from walk(child, f"{prefix}[{i}]")


def references(value):
    return {pin: item for pin, item in walk(value) if "ObjectName" in item and "ObjectPath" in item}


def extract_graph(graph, default):
    graph_props, default_props = graph["Properties"], default["Properties"]
    # Include Fortnite-specific anim node structs as well as Engine nodes.
    nodes = [f for f in graph["ChildProperties"] if "AnimNode_" in (f.get("Struct") or {}).get("ObjectName", "")]
    assert len(nodes) == len(graph_props["AnimNodeData"])
    assert all(row["NodeIndex"] == i for i, row in enumerate(graph_props["AnimNodeData"]))

    def forward(index):
        assert index == -1 or 0 <= index < len(nodes), index
        return nodes[index]["Name"] if index >= 0 else None

    def compiled(index):
        return forward(len(nodes) - 1 - index) if index >= 0 else None

    decoded = []
    for index, field in enumerate(nodes):
        name = field["Name"]
        state = default_props.get(name, {})
        decoded.append({
            "index": index, "name": name, "struct": field["Struct"]["ObjectName"],
            "poseLinks": {
                pin: {"index": v["LinkID"], "node": forward(v["LinkID"])}
                for pin, v in walk(state) if "LinkID" in v
            },
            "references": references(state),
            "serialized": {key: state[key] for key in NODE_FIELDS if key in state},
        })

    machines = []
    for machine in graph_props["BakedStateMachines"]:
        states = []
        for state in machine["States"]:
            result = compiled(state["StateRootNodeIndex"])
            assert not result or result.startswith("AnimGraphNode_StateResult"), (machine["MachineName"], result)
            rules = []
            for rule in state["Transitions"]:
                delegate = compiled(rule["CanTakeDelegateIndex"])
                assert not delegate or delegate.startswith("AnimGraphNode_TransitionResult"), delegate
                rules.append({
                    **rule,
                    "delegateNode": delegate,
                    "customResultNode": compiled(rule["CustomResultNodeIndex"]),
                })
            states.append({
                **state, "resultNode": result,
                "assetPlayers": [compiled(i) for i in state["PlayerNodeIndices"]],
                "layers": [compiled(i) for i in state["LayerNodeIndices"]],
                "Transitions": rules,
            })
        machines.append({
            "name": machine["MachineName"], "initialState": machine["InitialState"],
            "states": states, "transitions": machine["Transitions"],
        })
    return {"nodes": decoded, "stateMachines": machines,
            "mutableReferences": references(default_props.get("__AnimBlueprintMutables", {}))}


def extract(decoded_report):
    output = {"decodedReport": provenance(decoded_report), "graphs": {}}
    for package in json.loads(decoded_report.read_bytes()):
        exports = {entry["Name"]: entry for entry in package["Fields"]}
        for name in sorted(GRAPH_NAMES & exports.keys()):
            output["graphs"][name] = {
                "archivePath": package["path"], "package": provenance(Path(package["original"])),
                **extract_graph(exports[name], exports["Default__" + name]),
            }
    assert output["graphs"].keys() == GRAPH_NAMES
    return output


def branch_weights(parents, filters):
    """Accumulate the ordered branch filters of a single target pose."""
    assert all(-1 <= parent < bone for bone, parent in enumerate(parents))
    weights = [0.0] * len(parents)
    for root, depth in filters:
        assert 0 <= root < len(parents)
        step = 1 / depth if depth else 1
        distance = {}
        for bone in range(root, len(parents)):
            if bone == root:
                distance[bone] = 0
            elif parents[bone] in distance:
                distance[bone] = distance[parents[bone]] + 1
            else:
                continue
            weights[bone] = min(1.0, max(0.0, weights[bone] + (distance[bone] + 1) * step))
    return weights


def dot(a, b):
    return sum(x * y for x, y in zip(a, b, strict=True))


def normalized(q):
    norm = math.sqrt(dot(q, q))
    return tuple(x / norm for x in q)


def lerp(a, b, weight):
    return tuple(x + (y - x) * weight for x, y in zip(a, b, strict=True))


def nlerp(a, b, weight):
    if dot(a, b) < 0:
        b = tuple(-x for x in b)
    return normalized(lerp(a, b, weight))


def multiply(a, b):
    x, y, z, w = a
    i, j, k, l = b
    return (w*i + x*l + y*k - z*j, w*j - x*k + y*l + z*i,
            w*k + x*j - y*i + z*l, w*l - x*i - y*j - z*k)


def inverse(q):
    return (-q[0], -q[1], -q[2], q[3])


IDENTITY = (0.0, 0.0, 0.0, 1.0)
WEIGHT_THRESHOLD = 0.00001


def threshold_weight(weight):
    if weight <= WEIGHT_THRESHOLD:
        return 0.0
    if weight >= 1.0 - WEIGHT_THRESHOLD:
        return 1.0
    return weight


def blend_transforms(parents, base, target, weights, mesh_rotation, mesh_scale=False):
    """Blend translations locally, with optional mesh-space rotations and scales."""
    output = []
    base_mesh, target_mesh, out_mesh = [], [], []
    base_scale, target_scale, out_scale = [], [], []
    for parent, a, b, weight in zip(parents, base, target, weights, strict=True):
        weight = threshold_weight(weight)
        aq, bq = a["rotation"], b["rotation"]
        asc, bsc = a["scale"], b["scale"]
        if mesh_rotation:
            if parent >= 0:
                aq = multiply(base_mesh[parent], aq)
                bq = multiply(target_mesh[parent], bq)
            base_mesh.append(aq)
            target_mesh.append(bq)
        rotation = nlerp(aq, bq, weight)
        if mesh_rotation:
            out_mesh.append(rotation)
            if parent >= 0:
                rotation = normalized(multiply(inverse(out_mesh[parent]), rotation))
        if mesh_scale:
            if parent >= 0:
                asc = tuple(x * y for x, y in zip(base_scale[parent], asc, strict=True))
                bsc = tuple(x * y for x, y in zip(target_scale[parent], bsc, strict=True))
            base_scale.append(asc)
            target_scale.append(bsc)
        scale = lerp(asc, bsc, weight)
        if mesh_scale:
            out_scale.append(scale)
            if parent >= 0:
                scale = tuple(x / y if abs(y) > 1e-8 else 0.0
                              for x, y in zip(scale, out_scale[parent], strict=True))
        output.append({"rotation": rotation, "translation": lerp(a["translation"], b["translation"], weight),
                       "scale": scale})
    return output


def local_additive(base, delta, weight):
    """Apply local-space transform deltas whose additive scale identity is zero."""
    if weight <= WEIGHT_THRESHOLD:
        return base
    rotation_weight = threshold_weight(weight)
    return [
        {
            "rotation": normalized(multiply(nlerp(IDENTITY, overlay["rotation"], rotation_weight), joint["rotation"])),
            "translation": tuple(x + y * weight for x, y in zip(joint["translation"], overlay["translation"], strict=True)),
            "scale": tuple(x * (1 + y * weight) for x, y in zip(joint["scale"], overlay["scale"], strict=True)),
        }
        for joint, overlay in zip(base, delta, strict=True)
    ]


def mesh_rotation_additive(parents, base, delta, weight):
    mesh_pose = []
    for parent, joint in zip(parents, base, strict=True):
        rotation = joint["rotation"]
        if parent >= 0:
            rotation = multiply(mesh_pose[parent]["rotation"], rotation)
        mesh_pose.append({**joint, "rotation": rotation})
    result = local_additive(mesh_pose, delta, weight)
    return [
        {**joint, "rotation": normalized(multiply(inverse(result[parent]["rotation"]), joint["rotation"]))}
        if parent >= 0 else joint
        for parent, joint in zip(parents, result, strict=True)
    ]


def evaluate_layer(sample):
    mode = sample["mode"]
    if mode == "two-way":
        weight = max(0.0, min(1.0, sample["curves"].get(sample["alphaCurve"], 0)))
        bones = blend_transforms(sample["parents"], sample["base"], sample["target"],
                                 [weight] * len(sample["parents"]), False)
        return {"weight": weight, "bones": bones}
    weight = sample["weight"]
    if mode == "local-additive":
        return {"bones": local_additive(sample["base"], sample["delta"], weight)}
    parents = sample["parents"]
    if mode == "mesh-rotation-additive":
        return {"bones": mesh_rotation_additive(parents, sample["base"], sample["delta"], weight)}
    if mode == "branch-filter":
        filters = [(f["index"], f["depth"]) for f in sample["filters"]]
        mask = branch_weights(parents, filters)
    elif mode == "blend-profile":
        mask = [0.0] * len(parents)
        for entry in sample["entries"]:
            assert 0 <= entry["index"] < len(parents)
            mask[entry["index"]] = entry["weight"]
    else:
        raise ValueError(f"Unsupported mode: {mode}")
    weights = [w * weight for w in mask]
    return {"weights": weights, "bones": blend_transforms(parents, sample["base"], sample["target"], weights,
                                                          sample["meshRotation"], sample.get("meshScale", False))}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("extract", "evaluate"))
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    result = extract(args.input) if args.mode == "extract" else evaluate_layer(json.loads(args.input.read_bytes()))
    args.output.write_bytes((json.dumps(result, indent=2) + "\n").encode())


if __name__ == "__main__":
    main()

