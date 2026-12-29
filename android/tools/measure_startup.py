"""Cold-start Orbit on one emulator, stopping its process before each trial.

FPS uses actual presentation intervals and their elapsed time. First-250-ms
stats include the whole interval crossing that boundary. Net shortfall
compares elapsed time with the nominal refresh period, allowing short
intervals to compensate for long ones. Frame-ready intervals compare the
same pairs by presentation time. Neither measure identifies dropped buffers.
"""

import argparse
from bisect import bisect_left
import csv
import json
import math
from pathlib import Path
import re
import shlex
import subprocess
import time


PACKAGE = "io.github.acopensource.orbit"
COMPONENT = PACKAGE + "/.MainActivity"
PENDING = (1 << 63) - 1
RING_CAPACITY = 127
SAMPLE_SECONDS = .9


def ms(ns):
    return round(ns / 1_000_000, 2)


def layer_name(layers):
    names = re.findall(
        r"^(?:RequestedLayerState\{)?((?:[0-9a-fA-F]+ )?SurfaceView\["
        + re.escape(PACKAGE) + r"/[^\]]+\]\(BLAST\)#(\d+))\b", layers, re.M)
    return max(names, key=lambda pair: int(pair[1]))[0] if names else None


def interval_stats(times, period):
    gaps = [b - a for a, b in zip(times, times[1:])]
    elapsed = sum(gaps)
    ordered = sorted(gaps)

    def percentile(q):
        return ms(ordered[math.ceil(q * len(gaps)) - 1]) if gaps else None

    return {
        "frames": len(times),
        "elapsed_ms": ms(elapsed) if gaps else None,
        "observed_fps": round(len(gaps) * 1e9 / elapsed, 2) if gaps else None,
        "first_intervals_ms": list(map(ms, gaps[:10])),
        "p50_ms": percentile(.50), "p95_ms": percentile(.95),
        "p99_ms": percentile(.99), "max_ms": percentile(1),
        "gaps_over_1_5_refreshes": sum(2 * g > 3 * period for g in gaps) if period and gaps else None,
        "sub_half_refresh_intervals": sum(2 * g < period for g in gaps) if period and gaps else None,
        "estimated_net_refresh_shortfall": max(0, round(elapsed / period) - len(gaps))
        if period and gaps else None,
    }


def readiness(times, ready, period):
    pairs = []
    for before, after in zip(times, times[1:]):
        start, end = ready.get(before), ready.get(after)
        if start and end and start < end:
            pairs.append((end - start, after - before))
    gaps = [duration for duration, _ in pairs]
    return {
        "comparable_intervals": len(pairs),
        "unavailable_intervals": max(0, len(times) - 1) - len(pairs),
        "max_ms": ms(max(gaps)) if gaps else None,
        "gaps_over_1_5_refreshes": sum(2 * g > 3 * period for g in gaps) if period and gaps else None,
        "long_presents_within_ready_budget": sum(2 * g <= 3 * period < 2 * shown for g, shown in pairs)
        if period and gaps else None,
    }


def presentation(raw, *later):
    seen, periods, warnings = set(), set(), set()
    counts, overlaps = [], []
    ready = {}
    full_ring = False
    for sample in (raw, *later):
        lines = sample.splitlines()
        if not lines or not lines[0].strip().isdigit():
            warnings.add("missing_or_invalid_snapshot")
            continue
        periods.add(int(lines[0]))
        stamps = []
        for line in lines[1:]:
            row = line.split()
            if not row:
                continue
            if len(row) != 3 or not row[1].isdigit():
                warnings.add("invalid_latency_row")
                continue
            timestamp = int(row[1])
            if 0 < timestamp <= PENDING:
                stamps.append(timestamp)
                if timestamp < PENDING and row[2].isdigit():
                    available = int(row[2])
                    if 0 < available < PENDING and ready.setdefault(timestamp, available) != available:
                        ready[timestamp] = None
        full_ring |= len(stamps) >= RING_CAPACITY
        current = [t for t in stamps if t < PENDING]
        if not current:
            warnings.add("no_presentations_in_snapshot")
            continue
        if any(b < a for a, b in zip(current, current[1:])):
            warnings.add("out_of_order_present_times")
        if len(set(current)) != len(current):
            warnings.add("duplicate_present_times")
        if seen:
            overlaps.append(len(seen.intersection(current)))
            if not overlaps[-1]:
                warnings.add("no_snapshot_overlap")
        elif len(stamps) >= RING_CAPACITY:
            warnings.add("first_snapshot_full")
        counts.append(len(current))
        seen.update(current)
    if not seen:
        return None
    period = next(iter(periods)) if len(periods) == 1 else None
    if not period:
        warnings.add("missing_or_variable_refresh_period")
    times = sorted(seen)
    if times[-1] - times[0] < 2_000_000_000:
        warnings.add("less_than_2s_observed")
    continuous = not warnings.intersection({"no_snapshot_overlap", "out_of_order_present_times"})
    result = interval_stats(times if continuous else [], period)
    if result["sub_half_refresh_intervals"]:
        warnings.add("sub_half_refresh_intervals")
    start_known = continuous and "first_snapshot_full" not in warnings
    end = bisect_left(times, times[0] + 250_000_000)
    first = None
    if start_known and end < len(times):
        early = times[:end + 1]
        first = {**interval_stats(early, period), "frame_ready": readiness(early, ready, period)}
    return {
        **result, "frames": len(times),
        "frame_ready": readiness(times, ready, period) if continuous else None,
        "first_250ms": first,
        "first_present_ns": times[0] if start_known else None,
        "ring_capacity": RING_CAPACITY, "may_have_wrapped": full_ring,
        "snapshot_frames": counts, "overlap_frames": overlaps,
        "refresh_ms": ms(period) if period else None, "timing_warnings": sorted(warnings),
    }


def first_draw(raw):
    for block in raw.split("---PROFILEDATA---")[1::2]:
        for row in csv.DictReader(block.strip().splitlines()):
            try:
                intended = int(row["IntendedVsync"])
                actual = int(row["Vsync"])
                done = int(row["FrameCompleted"])
            except (ValueError, KeyError, TypeError):
                continue
            if 0 < intended <= actual < done < PENDING:
                return {"flags": row.get("Flags"), "completed_ns": done, "total_ms": ms(done - intended),
                        "vsync_delay_ms": ms(actual - intended), "after_vsync_ms": ms(done - actual)}
    return None


def measure(adb, folder, seconds):
    folder.mkdir()
    errors = []

    def capture(name, *command):
        result = subprocess.run(adb + list(command), capture_output=True, timeout=60)
        (folder / name).write_bytes(result.stdout)
        if result.stderr:
            (folder / (name + ".stderr")).write_bytes(result.stderr)
        if result.returncode:
            errors.append(f"{name} exited {result.returncode}")
            return ""
        return result.stdout.decode(errors="replace")

    launch = capture("launch.txt", "shell", "am", "start", "-S", "-W", "-n", COMPONENT)
    started = time.monotonic()
    fields = dict(re.findall(r"^(\w+):[ \t]*(.*)$", launch, re.M))
    total = fields.get("TotalTime", "")
    cold = fields.get("Status") == "ok" and fields.get("LaunchState") == "COLD"
    pid = capture("pid.txt", "shell", "pidof", PACKAGE).strip()
    if not pid.isdigit():
        raise RuntimeError(f"No unique app PID. Inspect {folder}")
    samples, captured_ms = [], []
    count = math.ceil(seconds / SAMPLE_SECONDS)
    for i in range(1, count + 1):
        time.sleep(max(0, seconds * i / count - (time.monotonic() - started)))
        suffix = "" if i == count else f"-{i:02d}"
        layers = capture(f"layers{suffix}.txt", "shell", "dumpsys", "SurfaceFlinger", "--list")
        layer = layer_name(layers)
        samples.append(capture(f"latency{suffix}.tsv", "shell", "dumpsys", "SurfaceFlinger",
                               "--latency", shlex.quote(layer)) if layer else "")
        captured_ms.append(round(1000 * (time.monotonic() - started)))
    gfx = capture("framestats.txt", "shell", "dumpsys", "gfxinfo", PACKAGE, "framestats")
    logs = capture("logcat.txt", "logcat", "-d", "--pid=" + pid, "-v", "threadtime")
    skipped = [int(n) for n in re.findall(r"Choreographer.*?Skipped (\d+) frames!", logs)]
    if capture("pid-end.txt", "shell", "pidof", PACKAGE).strip() != pid:
        raise RuntimeError(f"App PID changed during capture. Inspect {folder}")
    first = first_draw(gfx)
    surface = presentation(*samples)
    if surface and first and surface["first_present_ns"] is not None:
        surface["first_present_minus_gfx_completed_ms"] = ms(surface["first_present_ns"] - first["completed_ns"])
    return {
        "trial": folder.name, "pid": int(pid), "status": fields.get("Status"),
        "launch_state": fields.get("LaunchState"),
        "cold_ttid_ms": int(total) if cold and total.isdigit() and int(total) > 0 else None,
        "reported_skip_bursts": skipped if logs.strip() else None,
        "first_gfx_frame": first, "surface": surface,
        "surface_capture_after_am_ms": captured_ms[-1],
        "snapshot_times_after_am_ms": captured_ms, "command_errors": errors,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--serial", required=True)
    parser.add_argument("--output", type=Path, required=True, help="New directory for raw files and summary.json")
    parser.add_argument("--trials", type=int, default=3)
    parser.add_argument("--seconds", type=float, default=2.7, help="Window after am start -W returns (default 2.7s)")
    args = parser.parse_args()
    if not re.fullmatch(r"emulator-\d+", args.serial):
        parser.error("Pass an exact emulator serial from adb devices -l")
    if args.trials < 1 or not math.isfinite(args.seconds) or args.seconds <= 0:
        parser.error("Trials and seconds must be positive")
    devices = subprocess.check_output(["adb", "devices", "-l"], text=True)
    if not re.search(r"^" + re.escape(args.serial) + r"\s+device\b", devices, re.M):
        parser.error("Selected emulator is not online")
    adb = ["adb", "-s", args.serial]
    apk = subprocess.check_output(adb + ["shell", "pm", "path", PACKAGE], text=True)
    if not apk.startswith("package:"):
        parser.error(f"Install {PACKAGE} on {args.serial} first")
    args.output.mkdir(parents=True, exist_ok=False)
    results = []
    for i in range(1, args.trials + 1):
        result = measure(adb, args.output / f"trial-{i:02d}", args.seconds)
        results.append(result)
        print(json.dumps(result), flush=True)
        (args.output / "summary.json").write_text(json.dumps(
            {"serial": args.serial, "package": PACKAGE, "trials": results}, indent=2) + "\n")


if __name__ == "__main__":
    main()
