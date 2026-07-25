"""
Chat Assistant route — a local, rule-based conversational front-end over
the scheduler (see agents/chat_agent.py for the actual NLU + logic). No
external LLM API key is used or required.
"""
import logging

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..database import get_db
from .. import schemas
from ..agents import chat_agent

logger = logging.getLogger("clustermind")
router = APIRouter(tags=["Chat Assistant"])


@router.post("/chat", response_model=schemas.ChatResponse)
def chat(payload: schemas.ChatRequest, db: Session = Depends(get_db)):
    try:
        return chat_agent.handle_message(db, payload.message)
    except Exception:
        db.rollback()
        # Never let an unexpected internal error surface as a raw 500 to the
        # chat widget — always hand back a normal, friendly ChatResponse so
        # the conversation can continue.
        logger.exception("Chat assistant failed to handle message: %r", payload.message)
        return schemas.ChatResponse(
            reply="Sorry, I hit a snag processing that. Could you try rephrasing it?",
            intent="fallback",
            suggestions=["What GPUs are idle?", "Show queue status", "Submit a job"],
        )
