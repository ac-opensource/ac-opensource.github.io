import subprocess
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

if __package__:
    from . import measure_startup as startup
else:
    import measure_startup as startup


def ring(times_ms, period_ms=20, pending=False):
    rows = [f"{period_ms * 1_000_000}", "0 0 0"]
    rows.extend(f"1 {t * 1_000_000} 1" for t in times_ms)
    if pending:
        rows.append(f"1 {startup.PENDING} 1")
    return "\n".join(rows) + "\n"


class StartupTest(unittest.TestCase):
    def test_overlapping_snapshots_survive_wrap_and_pending_fences(self):
        stats = startup.presentation(ring(range(10, 910, 20), pending=True),
                                     ring(range(10, 1810, 20)), ring(range(170, 2710, 20)))
        self.assertEqual(stats["snapshot_frames"], [45, 90, 127])
        self.assertEqual(stats["overlap_frames"], [45, 82])
        self.assertEqual(stats["frames"], 135)
        self.assertEqual(stats["elapsed_ms"], 2680)
        self.assertEqual(stats["observed_fps"], 50)
        self.assertEqual(stats["first_250ms"]["elapsed_ms"], 260)
        self.assertEqual(stats["first_250ms"]["observed_fps"], 50)
        self.assertEqual(stats["timing_warnings"], [])

    def test_short_and_long_intervals_can_compensate(self):
        stats = startup.presentation(ring([10, 45, 50, 85, 90]))
        self.assertEqual(stats["gaps_over_1_5_refreshes"], 2)
        self.assertEqual(stats["sub_half_refresh_intervals"], 2)
        self.assertEqual(stats["estimated_net_refresh_shortfall"], 0)
        self.assertEqual(stats["max_ms"], 35)
        self.assertIsNone(stats["first_250ms"])
        self.assertIn("less_than_2s_observed", stats["timing_warnings"])

    def test_early_stall_and_non_overlapping_samples(self):
        stats = startup.presentation(ring([10, 310, 330]))
        self.assertEqual(stats["first_250ms"]["max_ms"], 300)
        self.assertEqual(stats["estimated_net_refresh_shortfall"], 14)
        disconnected = startup.presentation(ring([10, 30]), ring([3010, 3030]))
        self.assertIn("no_snapshot_overlap", disconnected["timing_warnings"])
        for key in ("observed_fps", "max_ms", "estimated_net_refresh_shortfall"):
            self.assertIsNone(disconnected[key])

    def test_missing_ambiguous_and_changing_samples(self):
        self.assertIsNone(startup.presentation("", ring([], pending=True)))
        full = startup.presentation(ring(range(1, 127), pending=True))
        self.assertIn("first_snapshot_full", full["timing_warnings"])
        self.assertIsNone(full["first_250ms"])
        changed = startup.presentation(ring([10, 30]), ring([10, 30, 40], period_ms=10))
        self.assertIsNone(changed["estimated_net_refresh_shortfall"])
        self.assertEqual(changed["elapsed_ms"], 30)
        self.assertIsNone(startup.presentation(ring([20, 10]))["observed_fps"])

    def test_ready_intervals_follow_the_same_frames_as_presentations(self):
        first = "20000000\n1 100000000 96000000\n1 136000000 116000000\n1 142000000 136000000"
        second = "20000000\n1 142000000 136000000\n1 190000000 180000000\n1 360000000 340000000"
        stats = startup.presentation(first, second)
        self.assertEqual(stats["first_250ms"]["gaps_over_1_5_refreshes"], 3)
        early = stats["first_250ms"]["frame_ready"]
        self.assertEqual(early["gaps_over_1_5_refreshes"], 2)
        self.assertEqual(early["long_presents_within_ready_budget"], 1)
        self.assertEqual(early["comparable_intervals"], 4)
        self.assertEqual(early["max_ms"], 160)

    def test_missing_or_conflicting_fences_do_not_bridge_gaps(self):
        shared = "1 200000000 198000000"
        one = f"20000000\n1 160000000 150000000\n1 180000000 {startup.PENDING}\n{shared}"
        two = f"20000000\n{shared}\n1 220000000 218000000\n1 240000000 207000000"
        stats = startup.presentation(one, two)
        self.assertEqual(stats["frame_ready"]["unavailable_intervals"], 3)
        self.assertEqual(stats["frame_ready"]["comparable_intervals"], 1)
        conflict = startup.presentation(one, two.replace("198000000", "199000000"))
        self.assertIsNone(conflict["frame_ready"]["max_ms"])
        self.assertEqual(conflict["observed_fps"], 50)
        self.assertIsNone(startup.presentation(one, ring([400, 420]))["frame_ready"])

    def test_mock_launch_preserves_raw_snapshots_and_targets_one_emulator(self):
        layer = "abc123 SurfaceView[io.github.acopensource.orbit/io.github.acopensource.orbit.MainActivity](BLAST)#12"
        latency = iter([ring([100, 120]), ring([100, 120, 140]), ring([100, 120, 140, 160])])
        adb = ["adb", "-s", "emulator-1234"]

        def run(args, **kwargs):
            self.assertEqual(args[:3], adb)
            if "am" in args:
                raw = "Status: ok\nLaunchState: COLD\nTotalTime: 302\n"
            elif "pidof" in args:
                raw = "123\n"
            elif "--list" in args:
                raw = "RequestedLayerState{" + layer + " parentId=11}\n"
            elif "--latency" in args:
                self.assertEqual(args[-1], "'" + layer + "'")
                raw = next(latency)
            elif "gfxinfo" in args:
                raw = "---PROFILEDATA---\nFlags,IntendedVsync,Vsync,FrameCompleted\n1,1000000,2000000,70000000\n---PROFILEDATA---"
            else:
                self.assertIn("--pid=123", args)
                raw = "Choreographer: Skipped 32 frames!"
            return subprocess.CompletedProcess(args, 0, stdout=raw.encode(), stderr=b"")

        with TemporaryDirectory() as temp, patch.object(startup.subprocess, "run", run), \
                patch.object(startup.time, "sleep") as sleep:
            folder = Path(temp) / "trial-01"
            result = startup.measure(adb, folder, 2.7)
            self.assertEqual(sleep.call_count, 3)
            self.assertEqual(len(list(folder.glob("latency*.tsv"))), 3)
            self.assertEqual((folder / "latency.tsv").read_text(), ring([100, 120, 140, 160]))
        self.assertEqual(result["cold_ttid_ms"], 302)
        self.assertEqual(result["reported_skip_bursts"], [32])
        self.assertEqual(result["surface"]["frames"], 4)
        self.assertEqual(result["surface"]["first_present_minus_gfx_completed_ms"], 30)


if __name__ == "__main__":
    unittest.main()
