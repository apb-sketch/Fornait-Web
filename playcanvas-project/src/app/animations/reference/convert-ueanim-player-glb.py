"""Convert a Fortnite Porting UEANIM clip onto the viewer's named joint rig.

This is the project's pragmatic name-mapped transfer for local iteration. It
keeps source clip timing and keys, applies source-local rotation deltas to the
target bind pose, and copies translated motion. It is not Unreal's full
retarget pipeline.
"""
import importlib.util
import json
import math
from pathlib import Path
import struct
import sys

SOURCE_ANIMATION, SOURCE_SKELETON, TARGET_GLB, OUTPUT_GLB = map(Path, sys.argv[1:5])
CLIP_NAME = sys.argv[5]


def load_ueformat(path: Path):
    tool = Path(__file__).with_name("inspect-ueformat.py")
    spec = importlib.util.spec_from_file_location("inspect_ueformat", tool)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    metadata, attributes = module.load_container(path)
    if metadata["type"] == "UEANIM":
        return metadata, module.read_animation(path, metadata, attributes)
    if metadata["type"] == "UEMODEL":
        return metadata, module.read_model(path, metadata, attributes)
    raise ValueError(f"Unsupported Fortnite Porting export: {metadata['type']}")


def glb_json(path: Path):
    raw = path.read_bytes()
    if raw[:4] != b"glTF":
        raise ValueError(f"Not a GLB: {path}")
    size = struct.unpack_from("<I", raw, 12)[0]
    return json.loads(raw[20 : 20 + size])


def quat_ue_to_gltf(q):
    x, y, z, w = q
    result = (-x, -z, -y, w)
    length = math.sqrt(sum(v * v for v in result))
    return tuple(v / length for v in result)


def quat_mul(a, b):
    x, y, z, w = a
    u, v, s, t = b
    return (
        w * u + x * t + y * s - z * v,
        w * v - x * s + y * t + z * u,
        w * s + x * v - y * u + z * t,
        w * t - x * u - y * v - z * s,
    )


def quat_inverse(q):
    return (-q[0], -q[1], -q[2], q[3])


def write_glb(path: Path, document: dict, binary: bytearray):
    while len(binary) % 4:
        binary.append(0)
    document["buffers"] = [{"byteLength": len(binary)}]
    encoded = json.dumps(document, separators=(",", ":"), ensure_ascii=False).encode()
    encoded += b" " * ((-len(encoded)) % 4)
    packed = struct.pack("<I4s", len(encoded), b"JSON") + encoded
    packed += struct.pack("<I4s", len(binary), b"BIN\x00") + binary
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(struct.pack("<4sII", b"glTF", 2, 12 + len(packed)) + packed)


anim_meta, animation = load_ueformat(SOURCE_ANIMATION)
_, skeleton = load_ueformat(SOURCE_SKELETON)
target = glb_json(TARGET_GLB)
source_bones = {bone["name"]: bone for bone in skeleton["bones"]}
joint_indexes = set(target["skins"][0]["joints"])
target_by_name = {}
for index in joint_indexes:
    name = target["nodes"][index].get("name")
    if name and name not in target_by_name:
        target_by_name[name] = index

nodes = []
for node in target["nodes"]:
    clone = {key: node[key] for key in ("name", "children", "translation", "rotation", "scale") if key in node}
    nodes.append(clone)

binary = bytearray()
buffer_views = []
accessors = []


def accessor(values, kind, minimum=None, maximum=None):
    while len(binary) % 4:
        binary.append(0)
    offset = len(binary)
    flat = [value for row in values for value in row] if kind != "SCALAR" else values
    binary.extend(struct.pack(f"<{len(flat)}f", *flat))
    view = len(buffer_views)
    buffer_views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(binary) - offset})
    result = {"bufferView": view, "componentType": 5126, "count": len(values), "type": kind}
    if minimum is not None:
        result["min"] = minimum
        result["max"] = maximum
    index = len(accessors)
    accessors.append(result)
    return index


channels = []
samplers = []
fps = animation["animationMetadata"]["framesPerSecond"]
duration = animation["animationMetadata"]["numFrames"] / fps
for track in animation["tracks"]:
    name = track["boneName"]
    if name not in source_bones or name not in target_by_name:
        continue
    source_bone = source_bones[name]
    target_index = target_by_name[name]
    target_node = target["nodes"][target_index]
    times = set()
    for channel_name in ("rotationKeys", "positionKeys"):
        times.update(key["frame"] for key in track[channel_name])
    if not times:
        continue
    frame_ids = sorted(times)
    if frame_ids[0] != 0:
        frame_ids.insert(0, 0)
    if frame_ids[-1] / fps < duration:
        frame_ids.append(animation["animationMetadata"]["numFrames"] - 1)
    input_times = [frame / fps for frame in frame_ids]
    input_accessor = accessor(input_times, "SCALAR", [min(input_times)], [max(input_times)])
    source_bind_rotation = quat_ue_to_gltf(source_bone["rotation"])
    target_bind_rotation = tuple(target_node.get("rotation", [0, 0, 0, 1]))
    rotations = {key["frame"]: quat_ue_to_gltf(key["value"]) for key in track["rotationKeys"]}
    if rotations:
        default_rotation = target_bind_rotation
        values = []
        for frame in frame_ids:
            source_rotation = rotations.get(frame)
            if source_rotation is None:
                values.append(values[-1] if values else default_rotation)
            else:
                delta = quat_mul(quat_inverse(source_bind_rotation), source_rotation)
                value = quat_mul(target_bind_rotation, delta)
                length = math.sqrt(sum(component * component for component in value))
                values.append(tuple(component / length for component in value))
        sampler = len(samplers)
        samplers.append({"input": input_accessor, "output": accessor(values, "VEC4"), "interpolation": "LINEAR"})
        channels.append({"sampler": sampler, "target": {"node": target_index, "path": "rotation"}})
    positions = {key["frame"]: key["value"] for key in track["positionKeys"]}
    if positions:
        source_bind_position = source_bone["position"]
        target_bind_position = target_node.get("translation", [0, 0, 0])
        values = []
        previous = target_bind_position
        for frame in frame_ids:
            source_position = positions.get(frame)
            if source_position is None:
                values.append(previous)
                continue
            dx, dy, dz = (source_position[i] - source_bind_position[i] for i in range(3))
            previous = [target_bind_position[0] + dx / 100, target_bind_position[1] + dz / 100, target_bind_position[2] + dy / 100]
            values.append(previous)
        sampler = len(samplers)
        samplers.append({"input": input_accessor, "output": accessor(values, "VEC3"), "interpolation": "LINEAR"})
        channels.append({"sampler": sampler, "target": {"node": target_index, "path": "translation"}})

if not channels:
    raise ValueError("No source animation tracks matched the target rig joints")
roots = target["scenes"][target.get("scene", 0)]["nodes"]
document = {
    "asset": {"version": "2.0", "generator": "Fortnite UEANIM named-joint transfer"},
    "scene": 0,
    "scenes": [{"nodes": roots}],
    "nodes": nodes,
    "buffers": [],
    "bufferViews": buffer_views,
    "accessors": accessors,
    "animations": [{"name": CLIP_NAME, "samplers": samplers, "channels": channels}],
}
write_glb(OUTPUT_GLB, document, binary)
print(json.dumps({"clip": CLIP_NAME, "source": anim_meta["objectPath"], "frames": animation["animationMetadata"]["numFrames"], "fps": fps, "durationSeconds": duration, "matchedChannels": len(channels), "output": str(OUTPUT_GLB), "bytes": OUTPUT_GLB.stat().st_size}))
