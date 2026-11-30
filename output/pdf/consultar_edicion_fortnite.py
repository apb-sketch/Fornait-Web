"""Consulta de solo lectura para el servidor local Fortnite Porting MCP."""

import argparse
from itertools import count
import json
from pathlib import Path
from urllib.request import Request, urlopen


BASE = "http://127.0.0.1:6010"
CONTENT = "FortniteGame/Content"
MATERIAL = f"{CONTENT}/Packages/Fortnite_UniqueMaterials_1/Effects/MGreen.uasset"


class Client:
    def __init__(self):
        self.ids = count(1)
        self.headers = {"Accept": "application/json, text/event-stream", "Content-Type": "application/json"}
        init = self.request("initialize", {
            "protocolVersion": "2025-06-18",
            "capabilities": {},
            "clientInfo": {"name": "consulta-edicion-fortnite", "version": "1.0"},
        })
        self.headers["MCP-Protocol-Version"] = init["protocolVersion"]
        self.request("notifications/initialized", notification=True)

    def request(self, method, params=None, *, notification=False):
        message = {"jsonrpc": "2.0", "method": method}
        if params is not None:
            message["params"] = params
        if not notification:
            message["id"] = next(self.ids)
        body = json.dumps(message).encode("utf-8")
        with urlopen(Request(f"{BASE}/mcp", data=body, headers=self.headers), timeout=30) as response:
            if notification:
                return None
            if response.headers.get_content_type() == "text/event-stream":
                packet = next(json.loads(line[6:]) for line in response if line.startswith(b"data: "))
            else:
                packet = json.load(response)
        if "error" in packet:
            raise RuntimeError(packet["error"])
        return packet["result"]

    def tool(self, name, **arguments):
        result = self.request("tools/call", {"name": name, "arguments": arguments})
        body = result["content"][0]["text"]
        if result.get("isError"):
            raise RuntimeError(body)
        try:
            data = json.loads(body)
        except json.JSONDecodeError as error:
            raise RuntimeError(f"{name} no devolvió JSON completo") from error
        if isinstance(data, dict) and "error" in data:
            raise RuntimeError(data["error"])
        return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--guardar", type=Path, help="Guarda la evidencia JSON en un archivo nuevo")
    args = parser.parse_args()
    try:
        with urlopen(f"{BASE}/health", timeout=5) as response:
            health = json.load(response)
        if not health.get("fortniteReady"):
            raise RuntimeError("Fortnite Porting sigue cargando los datos del juego")
        mcp = Client()
        files = mcp.tool("fortnite_search_files", query="BlueprintTest", path=f"{CONTENT}/Packages/DS_Fortnite_Mesh")
        container = mcp.tool("fortnite_get_file_info", path=MATERIAL)
        package = mcp.tool("fortnite_list_package_objects", path=MATERIAL)
        object_path = next(x["path"] for x in package["results"] if x["name"] == "MGreen")
        objects = mcp.tool("fortnite_get_asset_properties", path=object_path, maxCharacters=200000)
        material = next(x for x in objects if x.get("Name") == "MGreen")
        cache = material["CachedExpressionData"]
        names = [p["Name"] for p in cache["RuntimeEntries"]["ParameterInfoSet"]]
        scalars = dict(zip(names, cache["ScalarValues"], strict=True))
        payload = {
            "estado": health,
            "archivos": files["results"],
            "contenedor_material": container,
            "objetos_material": package["results"],
            "escalares_guardados": scalars,
            "volcado_material": material,
        }
        output = json.dumps(payload, ensure_ascii=False, indent=2)
        if args.guardar:
            with args.guardar.open("x", encoding="utf-8") as file:
                file.write(output + "\n")
            print(args.guardar.resolve())
        else:
            print(output)
    except (OSError, ValueError, KeyError, RuntimeError, StopIteration) as error:
        parser.exit(1, f"Error de consulta: {error}\n")


if __name__ == "__main__":
    main()
