/// <reference lib="webworker" />
import { loadPython } from '../../factory/python/loadPython'
import type { RobotActionCommand } from '../engine/simulation'
import type { RobotWorkerCommand, RobotWorkerEvent } from './protocol'

const worker = self as unknown as DedicatedWorkerGlobalScope
const send = (event: RobotWorkerEvent) => worker.postMessage(event)

export const ROBOT_PYTHON_BOOTSTRAP = `
import ast
import asyncio
import bisect
import collections
import contextvars
from contextlib import contextmanager
import functools
import heapq
import importlib.abc
import importlib.machinery
import inspect
import itertools
import json
import math
import random
import symtable
import sys
import traceback
import types

MAX_FILE_LEN = 20000
MAX_STEPS_WITHOUT_ACTION = 6000
MAX_LOG_LEN = 240
ROBOT_ACTION_METHODS = frozenset({"move_to", "mine", "take", "put", "start", "deliver", "wait"})
ALLOWED_STDLIB = frozenset({"math", "collections", "heapq", "bisect", "random", "itertools", "functools"})

_CURRENT_ROBOT = contextvars.ContextVar("_current_robot", default="__main__")
_ROLE_RUN = contextvars.ContextVar("role_run", default=None)
_ROLE_TEST = contextvars.ContextVar("role_test", default=None)

@contextmanager
def _role_branch():
    token = _ROLE_TEST.set({"reading": True})
    try:
        yield
    finally:
        _ROLE_TEST.reset(token)

def _role_condition(value):
    _ROLE_TEST.get()["reading"] = False
    return value

def _record_check(fid, check):
    test = _ROLE_TEST.get()
    if test and test["reading"]:
        test[fid] = check

_STEP_COUNTS = {}
_SHARED_DATA = {}
_VIRTUAL_FILES = {}
_PLAYER_MODULE_NAMES = set()
_ASYNC_FN_NAMES = set()
_ACTIVE_ENTRY_FILE = "main.py"
_SNAPSHOT = {"time": 0, "money": 0, "total_revenue": 0, "recipes": [], "robots": [], "facilities": [], "groups": {}, "groups_by_id": {}}
_PENDING_FUTURES = {}
_ROBOT_TASKS = {}
_NEXT_CALL_ID = 1

class _SandboxError(Exception):
    pass

class _StepLimitError(Exception):
    pass

def _step_guard():
    rid = _CURRENT_ROBOT.get()
    cnt = _STEP_COUNTS.get(rid, 0) + 1
    if cnt > MAX_STEPS_WITHOUT_ACTION:
        raise _StepLimitError("基本動作や待機を含まない無限ループ（または計算過多）のため、このロボットを停止しました。")
    _STEP_COUNTS[rid] = cnt

def _reset_steps(rid):
    _STEP_COUNTS[rid] = 0

async def _maybe_await(val):
    if inspect.isawaitable(val):
        return await val
    return val

def _safe_pow(a, b):
    if isinstance(a, (int, float)) and isinstance(b, (int, float)) and abs(b) <= 32:
        return pow(a, b)
    raise _SandboxError("pow の指数が大きすぎます（32以下にしてください）")

def _safe_range(*args):
    r = range(*args)
    if len(r) > 50000:
        raise _SandboxError("range の要素数が上限(50000)を超えています")
    return r

def _safe_print(*args, sep=" "):
    rid = _CURRENT_ROBOT.get()
    text = sep.join(str(a) for a in args)[:MAX_LOG_LEN]
    _js_emit(json.dumps({"type": "robotLog", "robotId": rid, "line": text}, ensure_ascii=False))

def _safe_import(name, globals=None, locals=None, fromlist=(), level=0):
    if level != 0:
        raise _SandboxError("相対インポートはサポートされていません")
    root = name.split(".")[0]
    if root in ALLOWED_STDLIB:
        return __import__(name, globals, locals, fromlist, 0)
    if f"{root}.py" in _VIRTUAL_FILES:
        return __import__(root, globals, locals, fromlist, 0)
    raise _SandboxError(f"モジュール '{name}' のインポートは許可されていません（自分の .py ファイルまたは math 等のみ利用可能）")

_SAFE_BUILTINS = {
    "None": None,
    "True": True,
    "False": False,
    "__import__": _safe_import,
    "__build_class__": __build_class__,
    "abs": abs,
    "all": all,
    "any": any,
    "bool": bool,
    "callable": callable,
    "dict": dict,
    "divmod": divmod,
    "enumerate": enumerate,
    "filter": filter,
    "float": float,
    "frozenset": frozenset,
    "int": int,
    "isinstance": isinstance,
    "len": len,
    "list": list,
    "map": map,
    "max": max,
    "min": min,
    "object": object,
    "pow": _safe_pow,
    "print": _safe_print,
    "range": _safe_range,
    "repr": repr,
    "reversed": reversed,
    "round": round,
    "set": set,
    "sorted": sorted,
    "str": str,
    "sum": sum,
    "tuple": tuple,
    "zip": zip,
    "ValueError": ValueError,
    "KeyError": KeyError,
    "TypeError": TypeError,
    "IndexError": IndexError,
    "ZeroDivisionError": ZeroDivisionError,
    "RuntimeError": RuntimeError,
    "Exception": Exception,
}

def _validate_ast(tree, filename):
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split(".")[0]
                if root not in ALLOWED_STDLIB and f"{root}.py" not in _VIRTUAL_FILES:
                    raise _SandboxError(f"{filename}: モジュール '{alias.name}' はインポートできません")
        elif isinstance(node, ast.ImportFrom):
            mod = (node.module or "").split(".")[0]
            if node.level != 0 or (mod not in ALLOWED_STDLIB and f"{mod}.py" not in _VIRTUAL_FILES):
                raise _SandboxError(f"{filename}: モジュール '{node.module}' はインポートできません")
        elif isinstance(node, ast.Attribute) and node.attr.startswith("_"):
            raise _SandboxError(f"{filename}: 保護された属性 '{node.attr}' にはアクセスできません")
        elif isinstance(node, ast.Name) and node.id.startswith("__") and node.id not in ("__name__",):
            raise _SandboxError(f"{filename}: 保護された識別子 '{node.id}' は使用できません")

def _assigned_names(scope):
    names = {
        symbol.get_name()
        for symbol in scope.get_symbols()
        if symbol.is_assigned() or symbol.is_parameter()
        or (scope.get_type() != symtable.SymbolTableType.MODULE and symbol.is_imported())
    }
    for child in scope.get_children():
        names.update(_assigned_names(child))
    return names

def _player_import_aliases(tree, filename):
    aliases = {
        alias.asname: alias.name
        for node in tree.body
        if isinstance(node, ast.ImportFrom) and node.level == 0 and f"{node.module}.py" in _VIRTUAL_FILES
        for alias in node.names
        if alias.asname
    }
    if not aliases:
        return aliases
    # Infer only aliases with a single import site and no other known binding.
    import_counts = collections.Counter(
        alias.asname or alias.name.split(".")[0]
        for node in ast.walk(tree)
        if isinstance(node, (ast.Import, ast.ImportFrom))
        for alias in node.names
    )
    if import_counts["*"]:
        return {}
    rebound = _assigned_names(symtable.symtable(_VIRTUAL_FILES[filename], filename, "exec"))
    return {
        name: target for name, target in aliases.items()
        if import_counts[name] == 1 and name not in rebound
    }

def _collect_async_functions(trees_by_file):
    fn_calls = {}
    async_names = set()

    for filename, tree in trees_by_file.items():
        import_aliases = _player_import_aliases(tree, filename)
        for node in ast.walk(tree):
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                calls = set()
                direct_action = isinstance(node, ast.AsyncFunctionDef)
                for sub in ast.walk(node):
                    if isinstance(sub, ast.Call):
                        if isinstance(sub.func, ast.Attribute) and sub.func.attr in ROBOT_ACTION_METHODS:
                            direct_action = True
                        elif isinstance(sub.func, ast.Name):
                            name = sub.func.id
                            calls.update((name, import_aliases.get(name, name)))
                        elif isinstance(sub.func, ast.Attribute):
                            calls.add(sub.func.attr)
                fn_calls.setdefault(node.name, set()).update(calls)
                if direct_action:
                    async_names.add(node.name)

    changed = True
    while changed:
        changed = False
        for fname, calls in fn_calls.items():
            if fname in async_names:
                continue
            if calls & async_names:
                async_names.add(fname)
                changed = True
    return async_names

class _RobotCodeTransformer(ast.NodeTransformer):
    def __init__(self, async_names, import_aliases):
        self.async_names = async_names
        self.import_aliases = import_aliases
        self._in_async = False

    def _guard_stmt(self):
        return ast.Expr(value=ast.Call(func=ast.Name(id="_step_guard", ctx=ast.Load()), args=[], keywords=[]))

    def visit_If(self, node):
        self.generic_visit(node)
        if not self._in_async or "tutorialRun" not in _SNAPSHOT:
            return node
        # Keep reads local to the executed condition and its branch, even across awaits.
        node.test = ast.Call(func=ast.Name(id="__role_condition", ctx=ast.Load()), args=[node.test], keywords=[])
        scope = ast.Call(func=ast.Name(id="__role_branch", ctx=ast.Load()), args=[], keywords=[])
        return ast.copy_location(ast.With(items=[ast.withitem(context_expr=scope)], body=[node]), node)

    def visit_While(self, node):
        self.generic_visit(node)
        node.body.insert(0, self._guard_stmt())
        return node

    def visit_For(self, node):
        self.generic_visit(node)
        node.body.insert(0, self._guard_stmt())
        return node

    def visit_FunctionDef(self, node):
        if node.name in self.async_names:
            prev = self._in_async
            self._in_async = True
            new_node = ast.AsyncFunctionDef(
                name=node.name,
                args=node.args,
                body=[self.visit(stmt) for stmt in node.body],
                decorator_list=[self.visit(d) for d in node.decorator_list],
                returns=node.returns,
                type_comment=node.type_comment,
            )
            ast.copy_location(new_node, node)
            self._in_async = prev
            return new_node
        prev = self._in_async
        self._in_async = False
        self.generic_visit(node)
        self._in_async = prev
        return node

    def visit_AsyncFunctionDef(self, node):
        prev = self._in_async
        self._in_async = True
        self.generic_visit(node)
        self._in_async = prev
        return node

    def visit_Await(self, node):
        # Prevent double-awaiting if user already wrote await
        if isinstance(node.value, ast.Call):
            node.value.args = [self.visit(a) for a in node.value.args]
            node.value.keywords = [self.visit(k) for k in node.value.keywords]
            node.value.func = self.visit(node.value.func)
            return node
        return self.generic_visit(node)

    def visit_Call(self, node):
        self.generic_visit(node)
        if not self._in_async:
            return node
        should_await = False
        if isinstance(node.func, ast.Attribute) and (node.func.attr in ROBOT_ACTION_METHODS or node.func.attr in self.async_names):
            should_await = True
        elif isinstance(node.func, ast.Name):
            name = node.func.id
            should_await = name in self.async_names or self.import_aliases.get(name) in self.async_names
        if should_await:
            wrapped = ast.Await(
                value=ast.Call(
                    func=ast.Name(id="_maybe_await", ctx=ast.Load()),
                    args=[node],
                    keywords=[],
                )
            )
            ast.copy_location(wrapped, node)
            return wrapped
        return node

class _PlayerModuleLoader(importlib.abc.Loader):
    def __init__(self, filename):
        self.filename = filename

    def create_module(self, spec):
        mod = types.ModuleType(spec.name)
        mod.__file__ = self.filename
        mod.__builtins__ = _SAFE_BUILTINS
        mod._step_guard = _step_guard
        mod._maybe_await = _maybe_await
        mod.__dict__.update(__role_branch=_role_branch, __role_condition=_role_condition)
        mod.__dict__["_source_file"] = self.filename
        return mod

    def exec_module(self, module):
        code = _VIRTUAL_FILES[self.filename]
        tree = ast.parse(code, filename=self.filename, mode="exec")
        _validate_ast(tree, self.filename)
        transformed = _RobotCodeTransformer(_ASYNC_FN_NAMES, _player_import_aliases(tree, self.filename)).visit(tree)
        ast.fix_missing_locations(transformed)
        compiled = compile(transformed, self.filename, "exec")
        exec(compiled, module.__dict__, module.__dict__)
        if self.filename != _ACTIVE_ENTRY_FILE:
            _js_emit(json.dumps({"type": "crossFileImport", "file": self.filename}, ensure_ascii=False))

class _PlayerModuleFinder(importlib.abc.MetaPathFinder):
    def find_spec(self, fullname, path, target=None):
        fname = f"{fullname}.py"
        if fname in _VIRTUAL_FILES:
            return importlib.machinery.ModuleSpec(fullname, _PlayerModuleLoader(fname))
        return None

sys.meta_path.insert(0, _PlayerModuleFinder())

def _reload_virtual_files(files_dict):
    global _VIRTUAL_FILES, _ASYNC_FN_NAMES
    for name, src in files_dict.items():
        if len(src) > MAX_FILE_LEN:
            raise _SandboxError(f"{name}: ファイルが長すぎます（上限 {MAX_FILE_LEN} 文字）")
    _VIRTUAL_FILES = dict(files_dict)
    for mod_name in list(_PLAYER_MODULE_NAMES):
        sys.modules.pop(mod_name, None)
    _PLAYER_MODULE_NAMES.clear()
    trees = {}
    for fname, src in _VIRTUAL_FILES.items():
        if fname.endswith(".py"):
            mod_name = fname[:-3]
            _PLAYER_MODULE_NAMES.add(mod_name)
            sys.modules.pop(mod_name, None)
            tree = ast.parse(src, filename=fname, mode="exec")
            _validate_ast(tree, fname)
            trees[fname] = tree
    _ASYNC_FN_NAMES = _collect_async_functions(trees)

class ActionResult:
    __slots__ = ("ok", "reason", "item", "count")
    def __init__(self, ok, reason="ok", item=None, count=0):
        self.ok = bool(ok)
        self.reason = str(reason)
        self.item = item
        self.count = int(count)
    def __bool__(self):
        return self.ok
    def __repr__(self):
        return f"ActionResult(ok={self.ok}, reason={self.reason!r}, item={self.item!r}, count={self.count})"

class FacilityProxy:
    def __init__(self, fac_id):
        self._id = fac_id
    def _data(self):
        for f in _SNAPSHOT["facilities"]:
            if f["id"] == self._id:
                return f
        return None
    @property
    def id(self): return self._id
    @property
    def name(self):
        d = self._data()
        return d["name"] if d else self._id
    @property
    def type(self):
        d = self._data()
        return d["type"] if d else "unknown"
    @property
    def x(self):
        d = self._data()
        return d["x"] if d else 0
    @property
    def y(self):
        d = self._data()
        return d["y"] if d else 0
    @property
    def resource(self):
        d = self._data()
        return d["resource"] if d else None
    @property
    def busy(self):
        d = self._data()
        return bool(d["busy"]) if d else False
    @property
    def progress(self):
        d = self._data()
        return d["progress"] if d else 0.0
    @property
    def recipe(self):
        d = self._data()
        return d["recipe"] if d else None
    @property
    def max_workers(self):
        d = self._data()
        return d["max_workers"] if d else 0
    @property
    def active_workers(self):
        d = self._data()
        return d["active_workers"] if d else 0
    @property
    def input_capacity(self):
        d = self._data()
        return d["input_capacity"] if d else 0
    @property
    def output_capacity(self):
        d = self._data()
        return d["output_capacity"] if d else 0
    @property
    def inventory(self):
        d = self._data()
        return dict(d["inventory"]) if d else {}
    @property
    def input_inventory(self):
        d = self._data()
        return dict(d["input_inventory"]) if d else {}
    @property
    def output_inventory(self):
        d = self._data()
        return dict(d["output_inventory"]) if d else {}
    def count(self, item=None):
        inv = self.inventory
        return inv.get(item, 0) if item else sum(inv.values())
    def input_count(self, item=None):
        inv = self.input_inventory
        if item in (None, "iron_ore") and inv.get("iron_ore", 0) > 0:
            _record_check(self.id, "ore")
        return inv.get(item, 0) if item else sum(inv.values())
    def output_count(self, item=None):
        inv = self.output_inventory
        return inv.get(item, 0) if item else sum(inv.values())
    def is_full(self):
        if self.type == "warehouse":
            return self.count() >= self.input_capacity
        full = self.input_count() >= self.input_capacity
        _record_check(self.id, None if full else "space")
        return full
    def __repr__(self):
        return f"Facility({self.id!r}, type={self.type!r}, pos=({self.x}, {self.y}))"

def _resolve_facility_id(target):
    if target is None:
        return None
    if isinstance(target, FacilityProxy):
        return target.id
    if isinstance(target, str):
        for f in _SNAPSHOT["facilities"]:
            if f["id"] == target or f["name"] == target:
                return f["id"]
        return target
    return None

def _nearest_facility_id(robot_id, ftype):
    r = next((rb for rb in _SNAPSHOT["robots"] if rb["id"] == robot_id), None)
    rx, ry = (r["x"], r["y"]) if r else (0, 0)
    best = None
    best_d = 1e9
    for f in _SNAPSHOT["facilities"]:
        if f["type"] != ftype:
            continue
        d = math.hypot(f["x"] - rx, f["y"] - ry)
        if d < best_d:
            best_d = d
            best = f["id"]
    return best

class GroupProxy:
    def __init__(self, robot_id):
        self._robot_id = robot_id
    def _group_data(self):
        rb = next((r for r in _SNAPSHOT["robots"] if r["id"] == self._robot_id), None)
        if not rb:
            return None
        gid = rb.get("group_id")
        if not gid:
            return None
        return _SNAPSHOT.get("groups_by_id", {}).get(gid)
    def _member_facilities(self, ftype=None):
        g = self._group_data()
        if not g:
            return []
        fac_by_id = {f["id"]: f for f in _SNAPSHOT["facilities"]}
        out = []
        for fid in g.get("facility_ids", []):
            f = fac_by_id.get(fid)
            if f is not None and (ftype is None or f["type"] == ftype):
                out.append(FacilityProxy(fid))
        return out
    @property
    def name(self):
        g = self._group_data()
        return g["name"] if g else ""
    @property
    def facilities(self):
        return self._member_facilities()
    @property
    def mines(self):
        return self._member_facilities("mine")
    @property
    def smelters(self):
        return self._member_facilities("smelter")
    @property
    def warehouses(self):
        return self._member_facilities("warehouse")
    @property
    def assemblers(self):
        return self._member_facilities("assembler")
    @property
    def deliveries(self):
        return self._member_facilities("delivery")
    def __bool__(self):
        return self._group_data() is not None
    def __repr__(self):
        g = self._group_data()
        return f"Group({g['name']!r}, facilities={len(self.facilities)})" if g else "Group(None)"

class RobotProxy:
    def __init__(self, robot_id):
        self._id = robot_id
    def _data(self):
        for r in _SNAPSHOT["robots"]:
            if r["id"] == self._id:
                return r
        return None
    @property
    def id(self): return self._id
    @property
    def name(self):
        d = self._data()
        return d["name"] if d else self._id
    @property
    def x(self):
        d = self._data()
        return d["x"] if d else 0.0
    @property
    def y(self):
        d = self._data()
        return d["y"] if d else 0.0
    @property
    def capacity(self):
        d = self._data()
        return d["capacity"] if d else 3
    @property
    def cargo(self):
        d = self._data()
        return dict(d["cargo"]) if d else {}
    @property
    def state(self):
        d = self._data()
        return d["state"] if d else "idle"
    @property
    def group(self):
        return GroupProxy(self._id)
    def cargo_count(self, item=None):
        c = self.cargo
        return c.get(item, 0) if item else sum(c.values())
    def is_full(self):
        return self.cargo_count() >= self.capacity
    def is_empty(self):
        return self.cargo_count() == 0

    async def _call_action(self, command):
        global _NEXT_CALL_ID
        _reset_steps(self._id)
        call_id = _NEXT_CALL_ID
        _NEXT_CALL_ID += 1
        loop = asyncio.get_running_loop()
        fut = loop.create_future()
        _PENDING_FUTURES[(self._id, call_id)] = fut
        role = _ROLE_RUN.get()
        if role and self._id == _CURRENT_ROBOT.get():
            # Attribute nested helpers to the outer player function, up to the script wrapper.
            fn = role[2] if role[1] else None
            frame = sys._getframe(1)
            while frame and not role[1]:
                if frame.f_code.co_filename in _VIRTUAL_FILES:
                    if frame.f_code.co_name in ("__script_entry__", "<module>"):
                        break
                    fn = frame.f_code.co_name
                frame = frame.f_back
            if fn:
                test = _ROLE_TEST.get()
                command["role"] = {
                    "run": role[0], "assigned": role[1], "fn": fn,
                    "guard": test.get(command.get("facilityId")) if test and not test["reading"] else None,
                }
            del frame
        _js_emit(json.dumps({
            "type": "actionRequest",
            "robotId": self._id,
            "callId": call_id,
            "command": command,
        }, ensure_ascii=False))
        res_dict = await fut
        return ActionResult(
            res_dict.get("ok", False),
            res_dict.get("reason", "unknown"),
            res_dict.get("item"),
            res_dict.get("count", 0),
        )

    async def move_to(self, target, y=None):
        if y is not None and isinstance(target, (int, float)) and isinstance(y, (int, float)):
            return await self._call_action({"kind": "move_to", "x": float(target), "y": float(y)})
        if isinstance(target, (tuple, list)) and len(target) == 2:
            return await self._call_action({"kind": "move_to", "x": float(target[0]), "y": float(target[1])})
        fid = _resolve_facility_id(target)
        if not fid:
            return ActionResult(False, "not_found")
        return await self._call_action({"kind": "move_to", "targetFacilityId": fid})

    async def mine(self, target=None):
        fid = _resolve_facility_id(target) if target is not None else _nearest_facility_id(self._id, "mine")
        if not fid:
            return ActionResult(False, "not_found")
        return await self._call_action({"kind": "mine", "facilityId": fid})

    async def take(self, target, item=None, count=1):
        fid = _resolve_facility_id(target)
        if not fid:
            return ActionResult(False, "not_found")
        return await self._call_action({"kind": "take", "facilityId": fid, "item": item, "count": int(count)})

    async def put(self, target, item=None, count=1):
        fid = _resolve_facility_id(target)
        if not fid:
            return ActionResult(False, "not_found")
        return await self._call_action({"kind": "put", "facilityId": fid, "item": item, "count": int(count)})

    async def start(self, target, recipe=None):
        fid = _resolve_facility_id(target)
        if not fid:
            return ActionResult(False, "not_found")
        return await self._call_action({"kind": "start", "facilityId": fid, "recipeId": recipe})

    async def deliver(self, target=None, item=None, count=None):
        fid = _resolve_facility_id(target) if target is not None else _nearest_facility_id(self._id, "delivery")
        if not fid:
            return ActionResult(False, "not_found")
        return await self._call_action({
            "kind": "deliver",
            "facilityId": fid,
            "item": item,
            "count": int(count) if count is not None else None,
        })

    async def wait(self, target=0.5):
        if isinstance(target, bool):
            raise TypeError("robot.wait() には秒数（数値）または設備（smelter 等）を指定してください")
        if isinstance(target, (int, float)):
            secs = float(target)
            if math.isnan(secs) or math.isinf(secs) or secs < 0:
                raise ValueError("robot.wait() の待機秒数には 0 以上の数値を指定してください")
            return await self._call_action({"kind": "wait", "seconds": secs})
        if isinstance(target, (FacilityProxy, str)):
            fid = _resolve_facility_id(target)
            if not fid:
                return ActionResult(False, "not_found")
            return await self._call_action({"kind": "wait", "facilityId": fid})
        raise TypeError("robot.wait() には秒数（数値）または設備（smelter 等）を指定してください")

    def __repr__(self):
        return f"Robot({self.id!r}, name={self.name!r}, pos=({self.x:.1f}, {self.y:.1f}))"

class FactoryProxy:
    def __init__(self, pending_assignments=None):
        self._pending_assignments = pending_assignments
    @property
    def time(self): return _SNAPSHOT["time"]
    @property
    def money(self): return _SNAPSHOT["money"]
    @property
    def total_revenue(self): return _SNAPSHOT["total_revenue"]
    @property
    def shared(self): return _SHARED_DATA
    @property
    def recipes(self): return list(_SNAPSHOT["recipes"])
    @property
    def robots(self): return [RobotProxy(r["id"]) for r in _SNAPSHOT["robots"]]
    @property
    def facilities(self): return [FacilityProxy(f["id"]) for f in _SNAPSHOT["facilities"]]
    @property
    def mines(self): return [FacilityProxy(f["id"]) for f in _SNAPSHOT["facilities"] if f["type"] == "mine"]
    @property
    def warehouses(self): return [FacilityProxy(f["id"]) for f in _SNAPSHOT["facilities"] if f["type"] == "warehouse"]
    @property
    def smelters(self): return [FacilityProxy(f["id"]) for f in _SNAPSHOT["facilities"] if f["type"] == "smelter"]
    @property
    def assemblers(self): return [FacilityProxy(f["id"]) for f in _SNAPSHOT["facilities"] if f["type"] == "assembler"]
    @property
    def deliveries(self): return [FacilityProxy(f["id"]) for f in _SNAPSHOT["facilities"] if f["type"] == "delivery"]
    def get_facility(self, id_or_name):
        fid = _resolve_facility_id(id_or_name)
        return FacilityProxy(fid) if fid else None
    def get_group(self, name):
        if not isinstance(name, str):
            return []
        ids = _SNAPSHOT.get("groups", {}).get(name)
        if not ids:
            return []
        existing = {f["id"] for f in _SNAPSHOT["facilities"]}
        return [FacilityProxy(fid) for fid in ids if fid in existing]
    def distance(self, a, b):
        return math.hypot(a.x - b.x, a.y - b.y)
    def assign(self, robot, fn):
        rid = robot.id if isinstance(robot, RobotProxy) else str(robot)
        if not callable(fn):
            raise _SandboxError("factory.assign(robot, fn) の第2引数には関数を指定してください")
        mod = sys.modules.get(getattr(fn, "__module__", ""))
        file_name = mod.__dict__.get("_source_file", "main.py") if mod else "main.py"
        func_name = getattr(fn, "__name__", "worker")
        if self._pending_assignments is not None:
            self._pending_assignments[rid] = (file_name, func_name, fn)
        else:
            _launch_robot_task(rid, file_name, func_name, fn, assigned=True)

def _cancel_robot_task(robot_id):
    task = _ROBOT_TASKS.pop(robot_id, None)
    if task is not None and not task.done():
        task.cancel()
    for key in list(_PENDING_FUTURES.keys()):
        if key[0] == robot_id:
            fut = _PENDING_FUTURES.pop(key)
            if not fut.done():
                fut.cancel()

def _format_runtime_error(err):
    tb_list = traceback.extract_tb(err.__traceback__)
    player_frame = None
    for frame in reversed(tb_list):
        if frame.filename in _VIRTUAL_FILES:
            player_frame = frame
            break
    if player_frame is not None and player_frame.lineno:
        return f"{player_frame.filename}:{player_frame.lineno}行目 - {type(err).__name__}: {err}"
    return f"{type(err).__name__}: {err}"

def _launch_robot_task(robot_id, file_name, func_name, fn, assigned=False):
    run = _SNAPSHOT.get("tutorialRun")
    _cancel_robot_task(robot_id)
    _js_emit(json.dumps({
        "type": "robotAssigned",
        "robotId": robot_id,
        "assignment": {"file": file_name, "func": func_name},
    }, ensure_ascii=False))

    async def _runner():
        token = _CURRENT_ROBOT.set(robot_id)
        _ROLE_RUN.set((run, assigned, func_name) if run is not None else None)
        _reset_steps(robot_id)
        try:
            res = fn(RobotProxy(robot_id), FactoryProxy())
            if inspect.isawaitable(res):
                await res
            _js_emit(json.dumps({"type": "robotFinished", "robotId": robot_id}, ensure_ascii=False))
        except asyncio.CancelledError:
            pass
        except (_StepLimitError, _SandboxError) as err:
            _js_emit(json.dumps({"type": "robotError", "robotId": robot_id, "message": str(err)}, ensure_ascii=False))
        except Exception as err:
            _js_emit(json.dumps({"type": "robotError", "robotId": robot_id, "message": _format_runtime_error(err)}, ensure_ascii=False))
        finally:
            _CURRENT_ROBOT.reset(token)

    _ROBOT_TASKS[robot_id] = asyncio.ensure_future(_runner())

def _cmd_sync_snapshot(snap_json):
    global _SNAPSHOT
    _SNAPSHOT = json.loads(snap_json)

def _cmd_action_complete(robot_id, call_id, result_json, snap_json):
    global _SNAPSHOT
    _SNAPSHOT = json.loads(snap_json)
    fut = _PENDING_FUTURES.pop((robot_id, int(call_id)), None)
    if fut is not None and not fut.done():
        fut.set_result(json.loads(result_json))

def _cmd_stop_robot(robot_id):
    _cancel_robot_task(robot_id)

def _cmd_stop_all(clear_shared):
    for rid in list(_ROBOT_TASKS.keys()):
        _cancel_robot_task(rid)
    if clear_shared:
        _SHARED_DATA.clear()

def _cmd_start_robot(robot_id, file_name, func_name, files_json, snap_json):
    global _SNAPSHOT
    _SNAPSHOT = json.loads(snap_json)
    try:
        _reload_virtual_files(json.loads(files_json))
        mod_name = file_name[:-3] if file_name.endswith(".py") else file_name
        mod = importlib.import_module(mod_name)
        fn = getattr(mod, func_name, None)
        if not callable(fn):
            raise _SandboxError(f"{file_name} に関数 '{func_name}' が見つかりません")
        _launch_robot_task(robot_id, file_name, func_name, fn)
    except SyntaxError as err:
        _js_emit(json.dumps({"type": "robotError", "robotId": robot_id, "message": f"構文エラー ({err.filename}:{err.lineno}): {err.msg}"}, ensure_ascii=False))
    except Exception as err:
        _js_emit(json.dumps({"type": "robotError", "robotId": robot_id, "message": f"{type(err).__name__}: {err}"}, ensure_ascii=False))

def _cmd_start_all_assigned(assignments_json, files_json, snap_json):
    global _SNAPSHOT
    _SNAPSHOT = json.loads(snap_json)
    assignments = json.loads(assignments_json)
    try:
        _reload_virtual_files(json.loads(files_json))
    except SyntaxError as err:
        msg = f"構文エラー ({err.filename}:{err.lineno}): {err.msg}"
        for rid in assignments:
            _js_emit(json.dumps({"type": "robotError", "robotId": rid, "message": msg}, ensure_ascii=False))
        return
    except Exception as err:
        msg = f"{type(err).__name__}: {err}"
        for rid in assignments:
            _js_emit(json.dumps({"type": "robotError", "robotId": rid, "message": msg}, ensure_ascii=False))
        return
    for rid, info in assignments.items():
        try:
            file_name = info["file"]
            func_name = info["func"]
            mod_name = file_name[:-3] if file_name.endswith(".py") else file_name
            mod = importlib.import_module(mod_name)
            fn = getattr(mod, func_name, None)
            if not callable(fn):
                raise _SandboxError(f"{file_name} に関数 '{func_name}' が見つかりません")
            _launch_robot_task(rid, file_name, func_name, fn)
        except Exception as err:
            _js_emit(json.dumps({"type": "robotError", "robotId": rid, "message": f"{type(err).__name__}: {err}"}, ensure_ascii=False))

def _has_top_level_setup(tree):
    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name == "setup":
            return True
    return False

def _compile_script_entry(entry_file, code):
    tree = ast.parse(code, filename=entry_file, mode="exec")
    _validate_ast(tree, entry_file)
    wrapper = ast.AsyncFunctionDef(
        name="__script_entry__",
        args=ast.arguments(
            posonlyargs=[],
            args=[ast.arg(arg="robot"), ast.arg(arg="factory")],
            kwonlyargs=[],
            kw_defaults=[],
            defaults=[],
        ),
        body=tree.body if tree.body else [ast.Pass()],
        decorator_list=[],
    )
    module_tree = ast.Module(body=[wrapper], type_ignores=[])
    transformed = _RobotCodeTransformer(
        _ASYNC_FN_NAMES | {"__script_entry__"}, _player_import_aliases(tree, entry_file)
    ).visit(module_tree)
    ast.fix_missing_locations(transformed)
    ns = {
        "__builtins__": _SAFE_BUILTINS,
        "__name__": "__script__",
        "_source_file": entry_file,
        "_step_guard": _step_guard,
        "_maybe_await": _maybe_await,
        "__role_branch": _role_branch,
        "__role_condition": _role_condition,
    }
    exec(compile(transformed, entry_file, "exec"), ns, ns)
    raw_fn = ns["__script_entry__"]

    async def _entry(robot, factory):
        iron_mine = factory.get_facility("mine_iron")
        ns["mine"] = iron_mine
        ns["iron_mine"] = iron_mine
        ns["delivery"] = factory.deliveries[0] if factory.deliveries else None
        ns["warehouse"] = factory.warehouses[0] if factory.warehouses else None
        ns["smelter"] = factory.smelters[0] if factory.smelters else None
        ns["assembler"] = factory.assemblers[0] if factory.assemblers else None
        await raw_fn(robot, factory)

    return _entry

def _cmd_run_main(entry_file, files_json, snap_json):
    global _SNAPSHOT, _ACTIVE_ENTRY_FILE
    _SNAPSHOT = json.loads(snap_json)
    _ACTIVE_ENTRY_FILE = entry_file
    try:
        files_dict = json.loads(files_json)
        _reload_virtual_files(files_dict)
        code = files_dict.get(entry_file, "")
        parsed = ast.parse(code, filename=entry_file, mode="exec")
        _validate_ast(parsed, entry_file)

        if _has_top_level_setup(parsed):
            mod_name = entry_file[:-3] if entry_file.endswith(".py") else entry_file
            mod = importlib.import_module(mod_name)
            pending = {}
            setup_fn = getattr(mod, "setup", None)
            if callable(setup_fn):
                _reset_steps("__main__")
                token = _CURRENT_ROBOT.set("__main__")
                try:
                    setup_fn(FactoryProxy(pending))
                finally:
                    _CURRENT_ROBOT.reset(token)
            for rid, (file_name, func_name, fn) in pending.items():
                _launch_robot_task(rid, file_name, func_name, fn, assigned=True)
            _js_emit(json.dumps({"type": "mainResult", "ok": True, "assignedCount": len(pending), "error": None}, ensure_ascii=False))
        else:
            # 1-line / beginner script mode: execute top-level statements directly on R-1
            robots = _SNAPSHOT.get("robots") or []
            if not robots:
                raise _SandboxError("実行対象のロボットが見つかりません")
            target_rid = robots[0]["id"]
            script_fn = _compile_script_entry(entry_file, code)
            _launch_robot_task(target_rid, entry_file, "<script>", script_fn)
            _js_emit(json.dumps({"type": "mainResult", "ok": True, "assignedCount": 1, "error": None}, ensure_ascii=False))
    except SyntaxError as err:
        _js_emit(json.dumps({"type": "mainResult", "ok": False, "assignedCount": 0, "error": f"構文エラー ({err.filename}:{err.lineno}): {err.msg}"}, ensure_ascii=False))
    except Exception as err:
        _js_emit(json.dumps({"type": "mainResult", "ok": False, "assignedCount": 0, "error": f"{type(err).__name__}: {err}"}, ensure_ascii=False))
`

type PyodideInstance = Awaited<ReturnType<typeof loadPython>>

let pyodidePromise: Promise<PyodideInstance> | null = null

async function ensureReady(): Promise<PyodideInstance> {
  if (!pyodidePromise) {
    pyodidePromise = (async () => {
      const pyodide = await loadPython()
      pyodide.globals.set('_js_emit', (raw: string) => {
        const parsed = JSON.parse(raw) as RobotWorkerEvent
        send(parsed)
      })
      pyodide.runPython(ROBOT_PYTHON_BOOTSTRAP)
      return pyodide
    })()
  }
  return pyodidePromise
}

function callPy(pyodide: PyodideInstance, fnName: string, ...args: unknown[]): void {
  const fn = pyodide.globals.get(fnName) as ((...a: unknown[]) => unknown) & { destroy?: () => void }
  try {
    fn(...args)
  } finally {
    if (fn && typeof fn.destroy === 'function') fn.destroy()
  }
}

worker.onmessage = async ({ data }: MessageEvent<RobotWorkerCommand>) => {
  if (data.type === 'prepare') {
    try {
      await ensureReady()
      send({ type: 'ready' })
    } catch (error) {
      pyodidePromise = null
      send({ type: 'loadError', message: error instanceof Error ? error.message : String(error) })
    }
    return
  }

  try {
    const pyodide = await ensureReady()
    switch (data.type) {
      case 'syncSnapshot':
        callPy(pyodide, '_cmd_sync_snapshot', JSON.stringify(data.snapshot))
        break
      case 'actionComplete':
        callPy(
          pyodide,
          '_cmd_action_complete',
          data.robotId,
          data.callId,
          JSON.stringify(data.result),
          JSON.stringify(data.snapshot),
        )
        break
      case 'stopRobot':
        callPy(pyodide, '_cmd_stop_robot', data.robotId)
        break
      case 'stopAll':
        callPy(pyodide, '_cmd_stop_all', Boolean(data.clearShared))
        break
      case 'startRobot':
        callPy(
          pyodide,
          '_cmd_start_robot',
          data.robotId,
          data.assignment.file,
          data.assignment.func,
          JSON.stringify(data.files),
          JSON.stringify(data.snapshot),
        )
        break
      case 'startAllAssigned':
        callPy(
          pyodide,
          '_cmd_start_all_assigned',
          JSON.stringify(data.assignments),
          JSON.stringify(data.files),
          JSON.stringify(data.snapshot),
        )
        break
      case 'runMain':
        callPy(
          pyodide,
          '_cmd_run_main',
          data.entryFile,
          JSON.stringify(data.files),
          JSON.stringify(data.snapshot),
        )
        break
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (data.type === 'runMain') {
      send({ type: 'mainResult', ok: false, assignedCount: 0, error: msg.slice(0, 500) })
    } else if (data.type === 'startRobot') {
      send({ type: 'robotError', robotId: data.robotId, message: msg.slice(0, 500) })
    } else {
      send({ type: 'loadError', message: msg.slice(0, 500) })
    }
  }
}

export type { RobotActionCommand }
