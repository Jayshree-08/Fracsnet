from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from ..agents.chat_agent import fracs_ai_agent
from ..auth import require_company_user
from ..database import get_db
from ..models import Assessment, ChatConversation, ChatMessage, User
from ..schemas import (
    ChatActionConfirmRequest,
    ChatConversationCreate,
    ChatConversationOut,
    ChatMessageCreate,
    ChatMessageOut,
)
from .companies import log_activity

router = APIRouter(prefix="/api/chat", tags=["FRACS AI Chatbot"])

WELCOME_MESSAGE = (
    "Hello! I'm FRACS AI, your corporate due diligence assistant. I understand your company's "
    "assessment, documents, and readiness progress. How can I help you today?"
)


@router.get("/conversations", response_model=List[ChatConversationOut])
def list_conversations(
    q: Optional[str] = Query(None),
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    query = db.query(ChatConversation).filter(ChatConversation.company_id == current_user.company_id)
    if q and q.strip():
        query = query.filter(ChatConversation.title.ilike(f"%{q.strip()}%"))
    convs = query.order_by(ChatConversation.updated_at.desc()).all()
    return [ChatConversationOut.model_validate(c) for c in convs]


@router.post("/conversations", response_model=ChatConversationOut, status_code=status.HTTP_201_CREATED)
def create_conversation(
    payload: ChatConversationCreate,
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    assessment = (
        db.query(Assessment)
        .filter(Assessment.company_id == current_user.company_id)
        .order_by(Assessment.id.desc())
        .first()
    )
    conv = ChatConversation(
        company_id=current_user.company_id,
        assessment_id=assessment.id if assessment else None,
        title=(payload.title or "New Due Diligence Chat").strip(),
    )
    db.add(conv)
    db.flush()

    welcome = ChatMessage(
        conversation_id=conv.id,
        role="assistant",
        content=WELCOME_MESSAGE,
        citations=[],
        action_links=[],
    )
    db.add(welcome)
    db.commit()
    db.refresh(conv)
    return ChatConversationOut.model_validate(conv)


@router.get("/conversations/{conv_id}", response_model=ChatConversationOut)
def get_conversation(
    conv_id: int,
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    conv = (
        db.query(ChatConversation)
        .filter(ChatConversation.id == conv_id, ChatConversation.company_id == current_user.company_id)
        .first()
    )
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    return ChatConversationOut.model_validate(conv)


@router.delete("/conversations/{conv_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_conversation(
    conv_id: int,
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    conv = (
        db.query(ChatConversation)
        .filter(ChatConversation.id == conv_id, ChatConversation.company_id == current_user.company_id)
        .first()
    )
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    db.delete(conv)
    db.commit()


@router.post("/conversations/{conv_id}/messages", response_model=List[ChatMessageOut])
def send_message(
    conv_id: int,
    payload: ChatMessageCreate,
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    conv = (
        db.query(ChatConversation)
        .filter(ChatConversation.id == conv_id, ChatConversation.company_id == current_user.company_id)
        .first()
    )
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found.")

    user_msg = ChatMessage(
        conversation_id=conv.id,
        role="user",
        content=payload.content.strip(),
    )
    db.add(user_msg)
    if conv.title == "New Due Diligence Chat":
        conv.title = payload.content.strip()[:55]
    db.commit()
    db.refresh(user_msg)

    history = [
        {"role": m.role, "content": m.content}
        for m in conv.messages[:-1]
    ]
    reply = fracs_ai_agent.generate_reply(db, current_user.company_id, payload.content.strip(), history)

    ai_msg = ChatMessage(
        conversation_id=conv.id,
        role="assistant",
        content=reply["content"],
        citations=reply.get("citations", []),
        action_links=reply.get("action_links", []),
        pending_action=reply.get("pending_action"),
        action_confirmed=False,
    )
    db.add(ai_msg)
    db.commit()
    db.refresh(ai_msg)

    return [ChatMessageOut.model_validate(user_msg), ChatMessageOut.model_validate(ai_msg)]


@router.post("/confirm", response_model=ChatMessageOut)
def confirm_pending_action(
    payload: ChatActionConfirmRequest,
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    msg = (
        db.query(ChatMessage)
        .join(ChatConversation)
        .filter(
            ChatMessage.id == payload.message_id,
            ChatConversation.company_id == current_user.company_id,
        )
        .first()
    )
    if not msg or not msg.pending_action:
        raise HTTPException(status_code=404, detail="Pending action message not found.")
    if msg.action_confirmed:
        raise HTTPException(status_code=400, detail="This action has already been processed.")

    msg.action_confirmed = True
    if payload.confirm:
        result_text = fracs_ai_agent.execute_confirmed_action(
            db, current_user.company_id, msg.pending_action
        )
        log_activity(
            db,
            company_id=current_user.company_id,
            event_type="chat_action_confirmed",
            description=f"User confirmed FRACS AI action: {msg.pending_action.get('label', 'Action')}.",
        )
    else:
        result_text = "Action cancelled. No changes were made to your assessment."

    followup = ChatMessage(
        conversation_id=msg.conversation_id,
        role="assistant",
        content=result_text,
        citations=[],
        action_links=[{"label": "View Dashboard", "path": "/dashboard"}],
    )
    db.add(followup)
    db.commit()
    db.refresh(followup)
    return ChatMessageOut.model_validate(followup)
