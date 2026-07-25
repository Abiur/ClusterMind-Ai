"""
WebSocket connection manager — enables real-time push updates instead of
frontend polling. The telemetry simulator broadcasts a fresh snapshot
(dashboard stats, GPU fleet, jobs, decision logs) to every connected client
after each tick, so the UI updates live without waiting on a poll interval.
"""
import logging
from typing import Any, List

from fastapi import WebSocket, WebSocketDisconnect

logger = logging.getLogger("clustermind.ws")


class ConnectionManager:
    def __init__(self) -> None:
        self.active: List[WebSocket] = []

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self.active.append(websocket)
        logger.info("WebSocket connected (%d active)", len(self.active))

    def disconnect(self, websocket: WebSocket) -> None:
        if websocket in self.active:
            self.active.remove(websocket)
        logger.info("WebSocket disconnected (%d active)", len(self.active))

    async def broadcast(self, payload: Any) -> None:
        if not self.active:
            return
        dead: List[WebSocket] = []
        for connection in list(self.active):
            try:
                await connection.send_json(payload)
            except Exception:
                dead.append(connection)
        for d in dead:
            self.disconnect(d)


manager = ConnectionManager()

__all__ = ["manager", "ConnectionManager", "WebSocketDisconnect"]
