from fastapi import APIRouter, WebSocket, Depends
from sqlalchemy.orm import Session
from fastapi.encoders import jsonable_encoder

from ..database import get_db
from .. import models, schemas
from ..ws_manager import manager, WebSocketDisconnect
from .dashboard import build_dashboard_payload

router = APIRouter(tags=["Realtime"])


def _snapshot(db: Session) -> dict:
    dashboard = build_dashboard_payload(db)
    jobs = db.query(models.Job).order_by(models.Job.id.desc()).limit(50).all()
    logs = db.query(models.DecisionLog).order_by(models.DecisionLog.id.desc()).limit(20).all()
    return {
        "type": "tick",
        "dashboard": jsonable_encoder(dashboard),
        "jobs": jsonable_encoder([schemas.JobOut.model_validate(j) for j in jobs]),
        "logs": jsonable_encoder([schemas.DecisionLogOut.model_validate(log) for log in logs]),
    }


@router.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket, db: Session = Depends(get_db)):
    """Real-time push channel. On connect, sends an immediate snapshot so the
    UI paints instantly; after that, the telemetry simulator broadcasts a
    fresh snapshot to every connected client on each 2s tick — no polling
    needed."""
    await manager.connect(websocket)
    try:
        await websocket.send_json(_snapshot(db))
        while True:
            # We don't expect client -> server messages, but awaiting
            # receive() is how we detect a disconnect.
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception:
        manager.disconnect(websocket)
