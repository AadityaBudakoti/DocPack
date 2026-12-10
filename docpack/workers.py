"""Worker processes for everything that parses untrusted files.

A PDF that crashes, hangs or eats memory in the parser takes down one worker process, not
DocPack. Each task has a time limit; a worker that runs over is killed and replaced.
"""

from __future__ import annotations

import concurrent.futures as cf
import multiprocessing as mp
import os
import threading
from collections.abc import Callable
from typing import Any

from docpack.config import WORKER_TIMEOUT_SEC


class WorkerFailed(RuntimeError):
    """The task crashed its worker or ran out of time."""


def _ctx():
    # "spawn" everywhere: it's Windows' only option, so tests on Linux behave the same way.
    return mp.get_context("spawn")


class WorkerPool:
    def __init__(self, size: int | None = None) -> None:
        self.size = size or max(1, min(4, (os.cpu_count() or 2) - 1))
        self._lock = threading.Lock()
        self._pool: cf.ProcessPoolExecutor | None = None

    def _get(self) -> cf.ProcessPoolExecutor:
        with self._lock:
            if self._pool is None:
                self._pool = cf.ProcessPoolExecutor(max_workers=self.size, mp_context=_ctx())
            return self._pool

    def _reset(self) -> None:
        with self._lock:
            pool, self._pool = self._pool, None
        if pool is not None:
            procs = list(getattr(pool, "_processes", {}).values())
            pool.shutdown(wait=False, cancel_futures=True)
            for p in procs:  # a hung parser won't exit on its own
                try:
                    p.kill()
                except Exception:
                    pass

    def run(self, fn: Callable[..., Any], *args: Any, timeout: float = WORKER_TIMEOUT_SEC) -> Any:
        try:
            fut = self._get().submit(fn, *args)
        except (cf.process.BrokenProcessPool, RuntimeError):
            self._reset()
            fut = self._get().submit(fn, *args)
        try:
            return fut.result(timeout=timeout)
        except cf.TimeoutError as exc:
            self._reset()
            raise WorkerFailed("It took too long to process and was stopped.") from exc
        except cf.process.BrokenProcessPool as exc:
            self._reset()
            raise WorkerFailed("It crashed the reader (the file may be malformed).") from exc

    def map(self, fn: Callable[..., Any], arglists: list[tuple], timeout: float = WORKER_TIMEOUT_SEC) -> list[Any]:
        """Run several tasks in parallel; results in order. Any failure raises WorkerFailed."""
        pool = self._get()
        futs = [pool.submit(fn, *a) for a in arglists]
        out = []
        try:
            for f in futs:
                out.append(f.result(timeout=timeout))
        except cf.TimeoutError as exc:
            self._reset()
            raise WorkerFailed("Checking took too long and was stopped.") from exc
        except cf.process.BrokenProcessPool as exc:
            self._reset()
            raise WorkerFailed("A page crashed the checker (the file may be malformed).") from exc
        return out

    def shutdown(self) -> None:
        self._reset()
