"""Exercise the player-facing group example without loading a browser."""

import runpy
from pathlib import Path
from types import SimpleNamespace

import pytest

SAMPLE = Path(__file__).resolve().parents[3] / "docs" / "robot-group-production.py"


class Finished(Exception):
    pass


def test_full_smelter_retries_after_output_is_cleared():
    smelter = SimpleNamespace(busy=False, input_capacity=1, input_count=lambda: 1)
    mine = SimpleNamespace(resource="iron_ore")
    group = SimpleNamespace(name="iron", mines=[mine], smelters=[smelter], deliveries=[object()])

    class Robot:
        capacity = 3
        cargo = 1
        output_full = True
        starts = 0

        @property
        def group(self):
            return group

        def cargo_count(self, item=None):
            return self.cargo if item in (None, "iron_ore") else 0

        def move_to(self, target):
            assert target is smelter

        def start(self, target):
            self.starts += 1
            if not self.output_full:
                target.input_count = lambda: 0

        def put(self, target, count=1):
            if target.input_count():
                return False
            self.cargo = 0
            raise Finished()

        def wait(self, seconds):
            assert self.cargo == 1
            self.output_full = False

    robot = Robot()
    with pytest.raises(Finished):
        runpy.run_path(str(SAMPLE))["produce"](robot, None)
    assert robot.starts == 2


def test_group_change_during_mining_preserves_original_destination():
    old_smelter = SimpleNamespace(busy=False, input_capacity=1, input_count=lambda: 0)
    new_smelter = SimpleNamespace(busy=False, input_capacity=1, input_count=lambda: 0)
    mine = SimpleNamespace(resource="iron_ore")
    old_group = SimpleNamespace(name="iron", mines=[mine], smelters=[old_smelter], deliveries=[object()])
    new_group = SimpleNamespace(name="copper", mines=[object()], smelters=[new_smelter], deliveries=[object()])

    class Robot:
        capacity = 3
        group = old_group
        cargo = 0

        def cargo_count(self, item=None):
            return self.cargo if item in (None, "iron_ore") else 0

        def move_to(self, target):
            pass

        def take(self, target, count=1):
            return False

        def start(self, target):
            pass

        def mine(self, target):
            self.cargo = 1
            self.group = new_group
            return True

        def put(self, target, count=1):
            assert target is old_smelter
            self.cargo = 0
            raise Finished()

        def wait(self, seconds):
            pass

    with pytest.raises(Finished):
        runpy.run_path(str(SAMPLE))["produce"](Robot(), None)


@pytest.mark.parametrize("cargo", [{"iron_ingot": 1}, {"iron_ingot": 1, "iron_ore": 1}])
def test_unknown_initial_cargo_is_not_delivered(cargo):
    mine = SimpleNamespace(resource="iron_ore")
    group = SimpleNamespace(name="iron", mines=[mine], smelters=[object()], deliveries=[object()])

    class Robot:
        capacity = 3

        @property
        def group(self):
            return group

        def cargo_count(self, item=None):
            return sum(cargo.values()) if item is None else cargo.get(item, 0)

        def wait(self, seconds):
            raise Finished()

    with pytest.raises(Finished):
        runpy.run_path(str(SAMPLE))["produce"](Robot(), None)
    assert cargo.get("iron_ingot") == 1
