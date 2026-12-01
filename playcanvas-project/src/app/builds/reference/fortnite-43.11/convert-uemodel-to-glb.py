"""Convert static FortnitePorting UEFORMAT v10 UEMODEL data to GLB.

This keeps mesh geometry, UV channels, vertex colors and source material section
names. It does not recreate Unreal material graphs or runtime behavior.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import struct
import sys

try:
    import zstandard
except ImportError as error:
    raise SystemExit("UEMODEL ZSTD exports require Python package 'zstandard'") from error


class Reader:
    def __init__(self, data: bytes):
        self.data = data
        self.offset = 0

    def take(self, size: int) -> bytes:
        end = self.offset + size
        if size < 0 or end > len(self.data):
            raise ValueError(f"Truncated UEFORMAT payload at byte {self.offset}")
        result = self.data[self.offset:end]
        self.offset = end
        return result

    def int32(self) -> int:
        return struct.unpack("<i", self.take(4))[0]

    def uint32(self) -> int:
        return struct.unpack("<I", self.take(4))[0]

    def uint8(self) -> int:
        return self.take(1)[0]

    def float32(self) -> float:
        return struct.unpack("<f", self.take(4))[0]

    def string(self) -> str:
        length = self.int32()
        encoding = "utf-8" if length >= 0 else "utf-16-le"
        return self.take(abs(length)).decode(encoding).rstrip("\0")

    def attribute_set(self) -> dict[str, bytes]:
        attributes: dict[str, bytes] = {}
        for _ in range(self.int32()):
            name = self.string()
            size = self.int32()
            if name in attributes:
                raise ValueError(f"Duplicate UEFORMAT attribute {name!r}")
            attributes[name] = self.take(size)
        return attributes

    def finish(self, label: str) -> None:
        if self.offset != len(self.data):
            raise ValueError(f"Unexpected trailing data in {label}: {len(self.data) - self.offset} bytes")


def load_container(path: Path) -> tuple[dict, dict[str, bytes]]:
    reader = Reader(path.read_bytes())
    if reader.take(8) != b"UEFORMAT":
        raise ValueError(f"Not a UEFORMAT file: {path}")
    identifier = reader.string()
    version = reader.uint8()
    name = reader.string()
    object_path = reader.string()
    compressed = bool(reader.uint8())
    payload = reader.take(len(reader.data) - reader.offset)
    if compressed:
        header = Reader(payload)
        compression = header.string()
        uncompressed_size = header.int32()
        compressed_size = header.int32()
        compressed_data = header.take(compressed_size)
        header.finish("compression header")
        if compression != "ZSTD":
            raise ValueError(f"Unsupported UEFORMAT compression: {compression}")
        payload = zstandard.ZstdDecompressor().decompress(
            compressed_data, max_output_size=uncompressed_size
        )
        if len(payload) != uncompressed_size:
            raise ValueError("UEFORMAT decompressed size does not match the header")
    metadata = {
        "type": identifier,
        "formatVersion": version,
        "name": name,
        "objectPath": object_path,
        "compressed": compressed,
    }
    if compressed:
        metadata["compression"] = compression
    return metadata, Reader(payload).attribute_set()


def read_float_array(data: bytes, width: int) -> list[tuple[float, ...]]:
    reader = Reader(data)
    count = reader.int32()
    if count < 0:
        raise ValueError("Negative UEFORMAT array length")
    result = [struct.unpack("<" + "f" * width, reader.take(4 * width)) for _ in range(count)]
    reader.finish("float array")
    return result


def read_lod_attributes(data: bytes) -> list[tuple[str, dict[str, bytes]]]:
    reader = Reader(data)
    count = reader.int32()
    if count < 1:
        raise ValueError("UEMODEL contains no LODs")
    lods = []
    for _ in range(count):
        name = reader.string()
        lods.append((name, reader.attribute_set()))
    reader.finish("LODS")
    return lods


def read_normals(data: bytes) -> tuple[list[tuple[float, float, float]], list[float]]:
    reader = Reader(data)
    count = reader.int32()
    normals = []
    signs = []
    for _ in range(count):
        signs.append(reader.float32())
        x, y, z = struct.unpack("<3f", reader.take(12))
        normals.append((x, z, y))
    reader.finish("NORMALS")
    return normals, signs


def read_uv_channels(data: bytes) -> list[dict]:
    reader = Reader(data)
    count = reader.int32()
    channels = []
    for _ in range(count):
        name = reader.string()
        uv_count = reader.int32()
        values = [struct.unpack("<2f", reader.take(8)) for _ in range(uv_count)]
        channels.append({"name": name, "values": values})
    reader.finish("TEXCOORDS")
    return channels


def read_colors(data: bytes) -> list[dict]:
    reader = Reader(data)
    count = reader.int32()
    channels = []
    for _ in range(count):
        name = reader.string()
        color_count = reader.int32()
        channels.append({"name": name, "values": [tuple(reader.take(4)) for _ in range(color_count)]})
    reader.finish("VERTEXCOLORS")
    return channels


def read_materials(data: bytes) -> list[dict]:
    reader = Reader(data)
    count = reader.int32()
    materials = []
    for _ in range(count):
        materials.append(
            {
                "name": reader.string(),
                "path": reader.string(),
                "firstIndex": reader.int32(),
                "numFaces": reader.int32(),
            }
        )
    reader.finish("MATERIALS")
    return materials


def pack_glb(name: str, attributes: dict, materials: list[dict], output: Path, source: Path) -> None:
    positions_source = read_float_array(attributes["VERTICES"], 3)
    positions = [(x * 0.01, z * 0.01, y * 0.01) for x, y, z in positions_source]
    indices_reader = Reader(attributes["INDICES"])
    index_count = indices_reader.int32()
    indices = [indices_reader.uint32() for _ in range(index_count)]
    indices_reader.finish("INDICES")
    if not positions or not indices or len(indices) % 3:
        raise ValueError("UEMODEL geometry must contain vertices and triangle indices")
    if min(indices) < 0 or max(indices) >= len(positions):
        raise ValueError("UEMODEL contains an index outside its vertex array")

    normals: list[tuple[float, float, float]] = []
    signs: list[float] = []
    if "NORMALS" in attributes:
        normals, signs = read_normals(attributes["NORMALS"])
        if len(normals) != len(positions):
            raise ValueError("NORMALS count differs from VERTICES count")
    tangents_source = read_float_array(attributes["TANGENTS"], 3) if "TANGENTS" in attributes else []
    if tangents_source and len(tangents_source) != len(positions):
        raise ValueError("TANGENTS count differs from VERTICES count")
    tangents = [(x, z, y, signs[index] if signs else 1.0) for index, (x, y, z) in enumerate(tangents_source)]
    uv_channels = read_uv_channels(attributes["TEXCOORDS"]) if "TEXCOORDS" in attributes else []
    for channel in uv_channels:
        if len(channel["values"]) != len(positions):
            raise ValueError(f"UV channel {channel['name']!r} count differs from VERTICES count")
    colors = read_colors(attributes["VERTEXCOLORS"]) if "VERTEXCOLORS" in attributes else []
    for channel in colors:
        if len(channel["values"]) != len(positions):
            raise ValueError(f"Color channel {channel['name']!r} count differs from VERTICES count")

    blob = bytearray()
    buffer_views = []
    accessors = []

    def add_accessor(data: bytes, component_type: int, shape: str, count: int, target: int,
                     *, normalized: bool = False, limits: tuple | None = None) -> int:
        while len(blob) % 4:
            blob.append(0)
        offset = len(blob)
        blob.extend(data)
        view = {"buffer": 0, "byteOffset": offset, "byteLength": len(data), "target": target}
        buffer_views.append(view)
        accessor = {"bufferView": len(buffer_views) - 1, "componentType": component_type, "count": count, "type": shape}
        if normalized:
            accessor["normalized"] = True
        if limits:
            accessor["min"], accessor["max"] = limits
        accessors.append(accessor)
        return len(accessors) - 1

    position_bytes = b"".join(struct.pack("<3f", *value) for value in positions)
    position_min = tuple(min(value[i] for value in positions) for i in range(3))
    position_max = tuple(max(value[i] for value in positions) for i in range(3))
    attribute_accessors = {
        "POSITION": add_accessor(position_bytes, 5126, "VEC3", len(positions), 34962, limits=(position_min, position_max))
    }
    if normals:
        attribute_accessors["NORMAL"] = add_accessor(
            b"".join(struct.pack("<3f", *value) for value in normals), 5126, "VEC3", len(normals), 34962
        )
    if tangents:
        attribute_accessors["TANGENT"] = add_accessor(
            b"".join(struct.pack("<4f", *value) for value in tangents), 5126, "VEC4", len(tangents), 34962
        )
    for index, channel in enumerate(uv_channels):
        attribute_accessors[f"TEXCOORD_{index}"] = add_accessor(
            b"".join(struct.pack("<2f", *value) for value in channel["values"]),
            5126, "VEC2", len(channel["values"]), 34962
        )
    for index, channel in enumerate(colors[:1]):
        attribute_accessors[f"COLOR_{index}"] = add_accessor(
            b"".join(bytes(value) for value in channel["values"]), 5121, "VEC4", len(channel["values"]), 34962,
            normalized=True
        )
    for index, channel in enumerate(colors[1:], start=1):
        attribute_accessors[f"_COLOR_{index}"] = add_accessor(
            b"".join(bytes(value) for value in channel["values"]), 5121, "VEC4", len(channel["values"]), 34962,
            normalized=True
        )

    gltf_materials = [
        {"name": material["name"], "extras": {"unrealMaterialPath": material["path"]}}
        for material in materials
    ]
    primitives = []
    if materials:
        section_ranges = sorted(
            (material["firstIndex"], material["firstIndex"] + material["numFaces"] * 3, material["name"])
            for material in materials
        )
        section_cursor = 0
        for start, end, material_name in section_ranges:
            if start != section_cursor or end < start or end > len(indices):
                raise ValueError(f"Material sections are not a contiguous index partition at {material_name!r}")
            section_cursor = end
        if section_cursor != len(indices):
            raise ValueError(f"Material sections cover {section_cursor} indices but mesh has {len(indices)}")
        for material_index, material in sorted(
            enumerate(materials), key=lambda entry: entry[1]["firstIndex"]
        ):
            start = material["firstIndex"]
            end = start + material["numFaces"] * 3
            section_indices = indices[start:end]
            if not section_indices:
                continue
            index_accessor = add_accessor(
                b"".join(struct.pack("<I", value) for value in section_indices),
                5125, "SCALAR", len(section_indices), 34963,
                limits=((min(section_indices),), (max(section_indices),))
            )
            primitives.append({
                "attributes": attribute_accessors,
                "indices": index_accessor,
                "material": material_index,
                "mode": 4,
                "extras": {
                    "unrealMaterialName": material["name"],
                    "unrealMaterialPath": material["path"],
                    "firstIndex": start,
                    "numFaces": material["numFaces"],
                },
            })
    else:
        index_accessor = add_accessor(
            b"".join(struct.pack("<I", value) for value in indices),
            5125, "SCALAR", len(indices), 34963,
            limits=((min(indices),), (max(indices),))
        )
        primitives.append({"attributes": attribute_accessors, "indices": index_accessor, "mode": 4})

    document = {
        "asset": {"version": "2.0", "generator": "Fortnite UEMODEL to GLB converter"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"name": name, "mesh": 0}],
        "meshes": [{"name": name, "primitives": primitives}],
        "materials": gltf_materials,
        "buffers": [{"byteLength": len(blob)}],
        "bufferViews": buffer_views,
        "accessors": accessors,
        "extras": {
            "sourceFormat": "UEFORMAT UEMODEL",
            "sourceFormatVersion": 10,
            "sourceObjectPath": None,
            "sourceFile": source.name,
            "coordinateConversion": "FortnitePorting UEMODEL FVector cm (X,Y,Z) to GLB metres (X,Z,Y), calibrated against PBW_W1_Solid.",
            "sourceMaterialGraphsIncluded": False,
            "vertexColorChannelNames": [channel["name"] for channel in colors],
            "lodIndex": 0,
        },
    }
    document["extras"]["sourceObjectPath"] = source_metadata_path(source)
    while len(blob) % 4:
        blob.append(0)
    document["buffers"][0]["byteLength"] = len(blob)
    json_chunk = json.dumps(document, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    json_chunk += b" " * ((4 - len(json_chunk) % 4) % 4)
    binary_chunk = bytes(blob)
    total_length = 12 + 8 + len(json_chunk) + 8 + len(binary_chunk)
    glb = bytearray(struct.pack("<III", 0x46546C67, 2, total_length))
    glb.extend(struct.pack("<II", len(json_chunk), 0x4E4F534A))
    glb.extend(json_chunk)
    glb.extend(struct.pack("<II", len(binary_chunk), 0x004E4942))
    glb.extend(binary_chunk)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_bytes(glb)


def source_metadata_path(path: Path) -> str:
    """Return the object path directly from the UEFORMAT header."""
    reader = Reader(path.read_bytes())
    reader.take(8)
    reader.string()
    reader.uint8()
    reader.string()
    return reader.string()


def convert(source: Path, output: Path, lod_index: int) -> None:
    metadata, root = load_container(source)
    if metadata["type"] != "UEMODEL":
        raise ValueError(f"Expected UEMODEL, got {metadata['type']}")
    if metadata["formatVersion"] != 10:
        raise ValueError(f"This converter is calibrated for UEMODEL v10, got v{metadata['formatVersion']}")
    lods = read_lod_attributes(root["LODS"])
    if lod_index < 0 or lod_index >= len(lods):
        raise ValueError(f"LOD index {lod_index} is out of range; model has {len(lods)} LODs")
    lod_name, attributes = lods[lod_index]
    if "VERTICES" not in attributes or "INDICES" not in attributes:
        raise ValueError(f"{lod_name} is missing static mesh geometry")
    pack_glb(metadata["name"], attributes, read_materials(attributes["MATERIALS"]) if "MATERIALS" in attributes else [], output, source)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sources", nargs="+", type=Path, help="FortnitePorting .uemodel files")
    parser.add_argument("--output-dir", type=Path, required=True, help="Directory for converted .glb files")
    parser.add_argument("--lod", type=int, default=0, help="LOD array index to convert (default: 0)")
    args = parser.parse_args()
    for source in args.sources:
        output = args.output_dir / f"{source.stem}.glb"
        convert(source, output, args.lod)
        print(f"{source.name} -> {output}")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, struct.error, zstandard.ZstdError) as error:
        print(f"Conversion failed: {error}", file=sys.stderr)
        sys.exit(1)
