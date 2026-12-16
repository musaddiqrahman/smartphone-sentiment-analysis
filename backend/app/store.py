"""Keeps analyses in memory and on disk, so a server restart does not lose them."""
from __future__ import annotations

import logging
import pickle
import threading
from collections import OrderedDict

from . import config
from .analysis import Analysis

log = logging.getLogger("smartinsight.store")

MEMORY_LIMIT = 8
DISK_LIMIT = 20


class AnalysisStore:
    def __init__(self) -> None:
        self._memory: "OrderedDict[str, Analysis]" = OrderedDict()
        self._lock = threading.Lock()
        self._dir = config.CACHE_DIR / "analyses"

    def _path(self, analysis_id: str):
        return self._dir / f"{analysis_id}.pkl"

    def put(self, analysis: Analysis) -> None:
        with self._lock:
            self._memory[analysis.id] = analysis
            self._memory.move_to_end(analysis.id)
            while len(self._memory) > MEMORY_LIMIT:
                self._memory.popitem(last=False)
        try:
            self._dir.mkdir(parents=True, exist_ok=True)
            with open(self._path(analysis.id), "wb") as handle:
                pickle.dump(analysis, handle, protocol=pickle.HIGHEST_PROTOCOL)
            files = sorted(self._dir.glob("*.pkl"), key=lambda p: p.stat().st_mtime)
            for old in files[:-DISK_LIMIT]:
                old.unlink(missing_ok=True)
        except OSError as error:  # the app still works from memory
            log.warning("Could not persist analysis: %s", error)

    def get(self, analysis_id: str) -> Analysis | None:
        if not analysis_id.isalnum():  # also blocks path tricks such as ../
            return None
        with self._lock:
            if analysis_id in self._memory:
                self._memory.move_to_end(analysis_id)
                return self._memory[analysis_id]
        path = self._path(analysis_id)
        if path.exists():
            try:
                with open(path, "rb") as handle:
                    analysis = pickle.load(handle)  # files written only by this server
            except Exception as error:  # noqa: BLE001
                log.warning("Could not read cached analysis %s: %s", analysis_id, error)
                return None
            with self._lock:
                self._memory[analysis_id] = analysis
            return analysis
        return None

    def delete(self, analysis_id: str) -> bool:
        if not analysis_id.isalnum():
            return False
        with self._lock:
            existed = self._memory.pop(analysis_id, None) is not None
        path = self._path(analysis_id)
        if path.exists():
            path.unlink(missing_ok=True)
            existed = True
        return existed


store = AnalysisStore()
