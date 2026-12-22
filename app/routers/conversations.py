from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Form,
    UploadFile,
    File,
)
from sqlalchemy.orm import Session
from pathlib import Path
import os

from ..database import get_db
from .. import models
from ..services.transcription_service import transcribe_audio

router = APIRouter(
    prefix="/api/conversations",
    tags=["Conversations"],
)

UPLOAD_DIR = Path(__file__).resolve().parent.parent / "uploads" / "conversations"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_EXTENSIONS = {".mp3", ".wav", ".m4a", ".flac"}
MAX_FILE_SIZE = 25 * 1024 * 1024



#allows the upload the audio
@router.post("/upload")
def upload_conversation(
    lead_id: int = Form(...),
    meeting_title: str = Form(...),
    audio: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    lead = db.get(models.Lead, lead_id)

    if not lead:
        raise HTTPException(
            status_code=404,
            detail="Lead not found",
        )

    extension = Path(audio.filename).suffix.lower()

    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid file type. Allowed types: {', '.join(ALLOWED_EXTENSIONS)}",
        )

    filename = f"{lead_id}_{os.urandom(8).hex()}{extension}"
    file_path = UPLOAD_DIR / filename

    try:
        size = 0

        with open(file_path, "wb") as buffer:
            while True:
                chunk = audio.file.read(1024 * 1024)
                if not chunk:
                    break
                size += len(chunk)
                if size > MAX_FILE_SIZE:
                    raise HTTPException(
                        status_code=400,
                        detail=(
                            f"File size exceeds the maximum limit of "
                            f"{MAX_FILE_SIZE / (1024 * 1024)} MB"
                        ),
                    )
                buffer.write(chunk)

    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"File upload failed: {str(exc)}",
        )

    conversation = models.Conversation(
        lead_id=lead_id,
        meeting_title=meeting_title,
        message="",
        sender="system",
        audio_file_path=str(file_path),
        status="uploaded",
    )

    db.add(conversation)
    db.commit()
    db.refresh(conversation)

    return {
        "message": "File uploaded successfully",
        "conversation_id": conversation.id,
        "lead_id": lead_id,
        "meeting_title": meeting_title,
        "status": "uploaded",
    }



# create End Point for transcibing the audio
@router.post("/{conversation_id}/transcribe")
def transcribe_conversation(
    conversation_id: int,
    db: Session = Depends(get_db),
):
    conversation = db.get(models.Conversation, conversation_id)

    if not conversation:
        raise HTTPException(
            status_code=404,
            detail="Conversation not found",
        )

    transcript = transcribe_audio(conversation.audio_file_path)

    conversation.transcript = transcript
    conversation.status = "transcribed"
    db.commit()

    return {
        "message": "Transcription completed successfully",
        "conversation_id": conversation_id,
        "transcript": transcript,
        "status": "transcribed",
    }