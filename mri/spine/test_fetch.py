import io
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

import fetch


class WeightsTest(unittest.TestCase):
    def setUp(self):
        scratch = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.weights = scratch / "weights"
        self.results = self.weights / "nnUNet" / "results"
        self.outside = scratch / "outside"
        self.outside.mkdir()
        self.torch = SimpleNamespace(save=Mock())
        self.enterContext(patch.dict(sys.modules, {"torch": self.torch}))
        self.enterContext(patch.object(fetch, "TSS", {"sample": 1}))

    def test_writes_nested_files_and_final_checkpoint(self):
        archive_bytes = io.BytesIO()
        with zipfile.ZipFile(archive_bytes, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            archive.writestr("sample/plans.json", b"{}")
            archive.writestr("sample/fold_0/checkpoint_best.pth", b"sample checkpoint")
        data = archive_bytes.getvalue()
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            members = {info.filename: info for info in archive.infolist()}

        def open_range(_url, start, end):
            return io.BytesIO(data[start:end + 1])

        def load_checkpoint(path):
            self.assertEqual(path.read_bytes(), b"sample checkpoint")
            return {"network_weights": {}, "optimizer_state": {}}

        def save_checkpoint(state, path):
            self.assertEqual(state, {"network_weights": {}})
            path.write_bytes(b"stripped sample checkpoint")

        self.torch.save.side_effect = save_checkpoint
        with (
            patch.object(fetch, "listing", return_value=members),
            patch.object(fetch, "_open", side_effect=open_range),
            patch.object(fetch, "_load_checkpoint", side_effect=load_checkpoint),
        ):
            fetch.weights(self.weights)
            fetch.weights(self.weights)

        self.assertEqual((self.results / "sample/plans.json").read_bytes(), b"{}")
        checkpoint_dir = self.results / "sample/fold_0"
        self.assertEqual(list(checkpoint_dir.iterdir()), [checkpoint_dir / "checkpoint_final.pth"])
        self.assertEqual((checkpoint_dir / "checkpoint_final.pth").read_bytes(), b"stripped sample checkpoint")
        self.torch.save.assert_called_once()

    def test_rejects_member_outside_results(self):
        for name in ("../outside/plans.json", str(self.outside / "plans.json"), r"sample\plans.json"):
            with self.subTest(name=name):
                self.assert_blocked(name)

    def test_rejects_results_directory_pointing_outside_weights(self):
        self.results.parent.mkdir(parents=True)
        self.results.symlink_to(self.outside, target_is_directory=True)
        self.assert_blocked("sample/plans.json")

    def test_rejects_destination_directory_pointing_outside_results(self):
        self.results.mkdir(parents=True)
        (self.results / "sample").symlink_to(self.outside, target_is_directory=True)
        self.assert_blocked("sample/plans.json")

    def test_rejects_staging_files_pointing_outside_results(self):
        self.results.mkdir(parents=True)
        for member, staging in (
            ("plans.json", "plans.json.part"),
            ("checkpoint_best.pth", "checkpoint_best.pth.full"),
            ("checkpoint_best.pth", "checkpoint_best.pth.full.part"),
            ("checkpoint_best.pth", "checkpoint_final.pth.part"),
        ):
            with self.subTest(staging=staging):
                link = self.results / staging
                link.symlink_to(self.outside / staging)
                try:
                    self.assert_blocked(member)
                finally:
                    link.unlink()

    def assert_blocked(self, name):
        with (
            patch.object(fetch, "listing", return_value={name: SimpleNamespace(filename=name)}),
            patch.object(fetch, "fetch_member") as download,
        ):
            with self.assertRaises(fetch.FetchError):
                fetch.weights(self.weights)
        download.assert_not_called()
        self.assertEqual(list(self.outside.iterdir()), [])
