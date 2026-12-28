"""cad/node_pod.py's own numbers for the options Yagi Studio offers, which tests/pod.js holds the app's pod to.

    python -I tests/pod_reference.py [name ...]        (a Python with OpenCascade: cadquery-ocp 8)

It needs the script itself, ../cad/node_pod.py, which is in the DuvYagi project and not in Yagi Studio's public repository. The numbers
it writes are here, so tests/pod.js runs without it.

Runs the script for each set of options in tests/pod_reference.json (or only the ones named), as it runs for anyone, and writes
back what it works out: the bore it settles on, where the board, the battery and the ports go, how tall it stands, and the
volumes of the parts listed with that set. To add a set, add its name, its options and the parts to measure (as "vol" keys) to
the JSON file, then run this with its name. Run it again when node_pod.py changes.

Left out: the M20 inserts (the SMA's and the plug), as the script's take the owner's 20 x 2 mm O-ring and the app's an 18 x 2.5,
the easier size to buy; and the cell packs in a printed cartridge and the tree node, which the app doesn't make.

node_pod.py works its sizes out as it loads, so each set gets a process of its own. A few run side by side; all of them take
some minutes, as the body's lace and the threads are slow to make.
"""
import datetime
import importlib.util
import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
FILE = HERE / "pod_reference.json"
SCRIPT = HERE.parent.parent / "cad" / "node_pod.py"
AT_ONCE = 5          # processes side by side: each needs about half a gigabyte


def load(args):
    """node_pod.py as it is with these options on its command line."""
    sys.argv = [str(SCRIPT)] + args
    spec = importlib.util.spec_from_file_location("node_pod", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    sys.modules["node_pod"] = module
    spec.loader.exec_module(module)
    return module


def measure(options, parts):
    args = [f"{k}={v}" if k != "battery" else v for k, v in options.items()]
    m = None
    if "bore" in options:
        m = load(args)
    else:
        # the app tries wider bores, 1 mm at a time, until everything fits; the script stops and says so, so do the same here
        try:
            m = load(args)
        except SystemExit:
            for bore in range(55, 91):
                try:
                    m = load(args + [f"bore={bore}"])
                    break
                except SystemExit:
                    pass
    make = {"pod_body": lambda: m.body()[0], "pod_core": m.core, "pod_ring": m.ring, "pod_ring_magnet": m.ring_magnet, "pod_seal_tpu": m.tpu_seal}
    if m.TOP == "solar":
        make.update(pod_finial=m.finial, pod_solar_stem=m.solar_stem, pod_solar_nut=m.solar_nut, pod_solar_cap=m.solar_cap)
    if m.TOP == "n":
        make.update(pod_top_n=lambda: m.top_insert("n", m.HOLE), pod_top_plug_n=lambda: m.top_insert("plug", m.HOLE))
    if m.SOCKET:
        make.update(pod_boom_wedge=m.boom_wedge, pod_solar_arm=m.side_arm, pod_solar_plate=lambda: m.solar_plate()[0])
    if m.PAD:
        make.update(pod_mount_block=m.block_mount, pod_mount_wall=m.wall_plate, pod_mount_magnet=m.magnet_plate)
    if m.OPTIONS["charger"] == "peakmesh":
        make["pod_peakmesh_test"] = m.peakmesh_test
    return dict(bore=m.BORE, board_z=m.BOARD_Z, rail_low=m.RAIL_LOW, cell_z=m.CELL_Z, core_top=m.CORE_TOP, z_top=m.Z_TOP, z_ceil=m.Z_CEIL,
                spine=list(m.SPINE), ports={where: [round(v, 3) for v in xy] for where, _, xy, _ in m.ports()},
                sma=[round(v, 3) for v in m.sma_at()] if m.OPTIONS["sma"] != "no" else None,
                vol={k: round(m.volume(make[k]()) / 1000, 3) for k in parts})


def main():
    if len(sys.argv) == 3 and sys.argv[1] == "--one":
        one = json.loads(sys.argv[2])
        print("JSON " + json.dumps(measure(one["options"], one["parts"])))
        return
    data, only = json.loads(FILE.read_text(encoding="utf-8")), sys.argv[1:]
    sets = [s for s in data["sets"] if not only or s["name"] in only]

    def run(s):
        ask = json.dumps(dict(options=s["options"], parts=list(s["script"]["vol"])))
        out = subprocess.run([sys.executable, "-I", str(Path(__file__).resolve()), "--one", ask], capture_output=True, text=True)
        line = next((l for l in out.stdout.splitlines() if l.startswith("JSON ")), None)
        print(s["name"], "ok" if line else "FAILED: " + out.stderr.strip().splitlines()[-1], flush=True)
        return json.loads(line[5:]) if line else None

    with ThreadPoolExecutor(AT_ONCE) as pool:
        for s, got in zip(sets, pool.map(run, sets)):
            if got:
                s["script"] = got
    data["date"] = datetime.date.today().isoformat()
    rows = ",\n".join("  " + json.dumps(s) for s in data["sets"])
    FILE.write_text('{\n "about": ' + json.dumps(data["about"]) + ',\n "date": ' + json.dumps(data["date"]) + ',\n "sets": [\n' + rows + "\n ]\n}\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
