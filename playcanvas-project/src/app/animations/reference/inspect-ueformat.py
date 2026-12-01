"""Read FortnitePorting UEFORMAT v10 model and animation exports.

This utility exposes serialized source transforms and keys for inspection. It
does not retarget or claim that a source clip belongs on a project skeleton.
Format reference: https://github.com/h4lfheart/UEFormat/tree/main/docs
"""

import argparse
import json
import math
from pathlib import Path
import struct
import sys

try:
    import zstandard
except ImportError as error:
    raise SystemExit("UEFORMAT ZSTD exports require the Python 'zstandard' package") from error


class Reader:
    def __init__(self, data: bytes):
        self.data = data
        self.offset = 0

    def _take(self, size: int) -> bytes:
        end = self.offset + size
        if size < 0 or end > len(self.data):
            raise ValueError(f"Truncated UEFORMAT data at byte {self.offset}")
        value = self.data[self.offset:end]
        self.offset = end
        return value

    def int32(self) -> int:
        return struct.unpack("<i", self._take(4))[0]

    def uint8(self) -> int:
        return self._take(1)[0]

    def float32(self) -> float:
        return struct.unpack("<f", self._take(4))[0]

    def string(self) -> str:
        length = self.int32()
        encoding = "utf-8" if length >= 0 else "utf-16-le"
        return self._take(abs(length)).decode(encoding).rstrip("\0")

    def floats(self, count: int) -> list[float]:
        return list(struct.unpack(f"<{count}f", self._take(count * 4)))

    def attribute_set(self) -> dict[str, bytes]:
        attributes = {}
        for _ in range(self.int32()):
            name = self.string()
            size = self.int32()
            if name in attributes:
                raise ValueError(f"Duplicate UEFORMAT attribute: {name}")
            attributes[name] = self._take(size)
        return attributes


def load_container(path: Path) -> tuple[dict, dict[str, bytes]]:
    reader = Reader(path.read_bytes())
    if reader._take(8) != b"UEFORMAT":
        raise ValueError(f"Not a UEFORMAT file: {path}")
    identifier = reader.string()
    version = reader.uint8()
    name = reader.string()
    object_path = reader.string()
    compressed = bool(reader.uint8())
    compression = None
    payload = reader._take(len(reader.data) - reader.offset)
    if compressed:
        header = Reader(payload)
        compression = header.string()
        uncompressed_size = header.int32()
        compressed_size = header.int32()
        compressed_data = header._take(compressed_size)
        if compression != "ZSTD":
            raise ValueError(f"Unsupported UEFORMAT compression: {compression}")
        payload = zstandard.ZstdDecompressor().decompress(
            compressed_data, max_output_size=uncompressed_size
        )
    metadata = {
        "type": identifier,
        "formatVersion": version,
        "name": name,
        "objectPath": object_path,
        "compressed": compressed,
        "compression": compression,
    }
    return metadata, Reader(payload).attribute_set()


def vector(reader: Reader) -> list[float]:
    return reader.floats(3)


def read_model(path: Path, metadata: dict, attributes: dict[str, bytes]) -> dict:
    skeleton = Reader(attributes["SKELETON"]).attribute_set()
    bones_reader = Reader(skeleton["BONES"])
    bones = []
    for _ in range(bones_reader.int32()):
        bones.append(
            {
                "name": bones_reader.string(),
                "parentIndex": bones_reader.int32(),
                "position": vector(bones_reader),
                "rotation": bones_reader.floats(4),
                "scale": vector(bones_reader),
            }
        )
    return {"sourceFile": str(path), **metadata, "bones": bones}


def compare_skeletons(source: dict, target: dict) -> dict:
    source_by_name = {bone["name"]: bone for bone in source["bones"]}
    target_by_name = {bone["name"]: bone for bone in target["bones"]}
    common = source_by_name.keys() & target_by_name.keys()

    def parent_name(rig: dict, bone: dict) -> str | None:
        index = bone["parentIndex"]
        return rig["bones"][index]["name"] if index >= 0 else None

    position_deltas = []
    rotation_deltas = []
    scale_deltas = []
    parent_mismatches = []
    for name in common:
        left = source_by_name[name]
        right = target_by_name[name]
        position_deltas.append((name, math.dist(left["position"], right["position"])))
        dot = abs(sum(a * b for a, b in zip(left["rotation"], right["rotation"])))
        rotation_deltas.append((name, math.degrees(2 * math.acos(min(1.0, dot)))))
        scale_deltas.append((name, max(abs(a - b) for a, b in zip(left["scale"], right["scale"]))))
        if parent_name(source, left) != parent_name(target, right):
            parent_mismatches.append(name)

    def differing(values: list[tuple[str, float]], threshold: float) -> int:
        return sum(delta > threshold for _, delta in values)

    def maximum(values: list[tuple[str, float]]) -> dict:
        name, delta = max(values, key=lambda value: value[1])
        return {"bone": name, "delta": delta}

    return {
        "sourceBoneCount": len(source["bones"]),
        "targetBoneCount": len(target["bones"]),
        "commonBoneCount": len(common),
        "thresholds": {"position": 0.01, "rotationDegrees": 0.01, "scale": 0.001},
        "positionDifferingCount": differing(position_deltas, 0.01),
        "rotationDifferingCount": differing(rotation_deltas, 0.01),
        "scaleDifferingCount": differing(scale_deltas, 0.001),
        "parentMismatches": sorted(parent_mismatches),
        "maximumPositionDelta": maximum(position_deltas),
        "maximumRotationDelta": maximum(rotation_deltas),
        "maximumScaleDelta": maximum(scale_deltas),
    }


def vector_keys(reader: Reader) -> list[dict]:
    return [
        {"frame": reader.int32(), "value": vector(reader)}
        for _ in range(reader.int32())
    ]


def rotation_keys(reader: Reader) -> list[dict]:
    return [
        {"frame": reader.int32(), "value": reader.floats(4)}
        for _ in range(reader.int32())
    ]


def read_animation(path: Path, metadata: dict, attributes: dict[str, bytes]) -> dict:
    anim = Reader(attributes["METADATA"])
    animation_metadata = {
        "numFrames": anim.int32(),
        "framesPerSecond": anim.float32(),
        "referencePosePath": anim.string(),
        "additiveAnimationType": anim.uint8(),
        "referencePoseType": anim.uint8(),
        "referenceFrameIndex": anim.int32(),
    }
    tracks_reader = Reader(attributes["TRACKS"])
    tracks = []
    for _ in range(tracks_reader.int32()):
        tracks.append(
            {
                "boneName": tracks_reader.string(),
                "positionKeys": vector_keys(tracks_reader),
                "rotationKeys": rotation_keys(tracks_reader),
                "scaleKeys": vector_keys(tracks_reader),
            }
        )
    curves = []
    if "CURVES" in attributes:
        curves_reader = Reader(attributes["CURVES"])
        for _ in range(curves_reader.int32()):
            name = curves_reader.string()
            keys = [
                {"frame": curves_reader.int32(), "value": curves_reader.float32()}
                for _ in range(curves_reader.int32())
            ]
            curves.append({"name": name, "keys": keys})
    return {
        "sourceFile": str(path),
        **metadata,
        "animationMetadata": animation_metadata,
        "tracks": tracks,
        "curves": curves,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="A FortnitePorting .uemodel or .ueanim export")
    parser.add_argument("--compare-skeleton", type=Path, help="Compare a .uemodel against another model's rest pose")
    parser.add_argument("--summary", action="store_true", help="Print names and counts only")
    args = parser.parse_args()
    metadata, attributes = load_container(args.source)
    if metadata["type"] == "UEMODEL":
        result = read_model(args.source, metadata, attributes)
        if args.compare_skeleton:
            target_metadata, target_attributes = load_container(args.compare_skeleton)
            if target_metadata["type"] != "UEMODEL":
                raise ValueError("--compare-skeleton requires a UEMODEL file")
            target = read_model(args.compare_skeleton, target_metadata, target_attributes)
            result["skeletonComparison"] = compare_skeletons(result, target)
        if args.summary:
            result["bones"] = [bone["name"] for bone in result["bones"]]
    elif metadata["type"] == "UEANIM":
        result = read_animation(args.source, metadata, attributes)
        if args.summary:
            result["tracks"] = [track["boneName"] for track in result["tracks"]]
            result["curves"] = [curve["name"] for curve in result["curves"]]
    else:
        raise ValueError(f"Unsupported UEFORMAT type: {metadata['type']}")
    json.dump(result, sys.stdout, ensure_ascii=False, indent=2)
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
