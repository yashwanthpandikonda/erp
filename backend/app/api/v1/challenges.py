import datetime
from decimal import Decimal
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import or_, and_, false, func
from pydantic import BaseModel, Field

from backend.app.core.database import get_db
from backend.app.api.deps import get_current_user, RoleChecker
from backend.app.models.all_models import (
    User, Branch, Challenge, ChallengeParticipant, ChallengeAdmissionLog,
    Application, WorkflowStage, AuditLog, utc_now
)

router = APIRouter(prefix="/challenges", tags=["Challenge Mode"])


def qualifying_challenge_application_filter(user_id, start_time, end_time, final_stage_ids):
    """Return a mapped-column filter for an approved, non-cancelled final admission."""
    if not final_stage_ids:
        return false()
    return and_(
        or_(Application.assigned_referrer_id == user_id, Application.created_by_id == user_id),
        Application.review_status == "APPROVED",
        Application.lifecycle_status != "CANCELLED",
        Application.created_at >= start_time,
        Application.created_at <= end_time,
        Application.furthest_approved_stage_id.in_(final_stage_ids),
    )

# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------

class CreateChallengeRequest(BaseModel):
    title: str = Field(..., min_length=3, max_length=255)
    description: Optional[str] = None
    required_admissions: int = Field(..., ge=1)
    reward_amount: float = Field(..., gt=0)
    start_time: Optional[datetime.datetime] = None
    duration_hours: int = Field(24, ge=1, le=720)
    end_time: Optional[datetime.datetime] = None
    scope_type: Optional[str] = "COMPANY"  # "COMPANY" or "BRANCH"
    branch_id: Optional[int] = None
    eligibility_criteria: Optional[str] = "ALL_CALLERS"
    status: Optional[str] = "PUBLISHED"


class ChallengeResponse(BaseModel):
    id: int
    title: str
    description: Optional[str] = None
    scope_type: str
    branch_id: Optional[int] = None
    branch_name: Optional[str] = None
    required_admissions: int
    reward_amount: float
    start_time: str
    duration_hours: int
    end_time: str
    eligibility_criteria: str
    status: str
    created_by: int
    creator_name: Optional[str] = None
    created_at: str
    participant_count: int = 0
    completed_count: int = 0
    # Current user's participation status (if applicable)
    my_participation: Optional[Dict[str, Any]] = None


class ParticipantResponse(BaseModel):
    id: int
    challenge_id: int
    user_id: int
    user_name: str
    user_phone: str
    branch_id: Optional[int] = None
    branch_name: Optional[str] = None
    response_status: str
    responded_at: str
    completed_admissions: int
    required_admissions: int
    is_completed: bool
    completed_at: Optional[str] = None
    reward_status: str
    reward_amount: float
    reward_approved_by: Optional[int] = None
    reward_approved_name: Optional[str] = None
    reward_approved_at: Optional[str] = None
    reward_notes: Optional[str] = None


class RespondChallengeRequest(BaseModel):
    action: str = Field(..., pattern="^(ACCEPT|DECLINE)$")


class ApproveRewardRequest(BaseModel):
    action: str = Field(..., pattern="^(APPROVE|REJECT)$")
    notes: Optional[str] = None


# ---------------------------------------------------------------------------
# Helper: Verify and Update Participant Progress
# ---------------------------------------------------------------------------

def compute_challenge_progress(
    db: Session,
    participant: ChallengeParticipant,
    challenge: Challenge
) -> int:
    """
    Computes verified final admissions for participant during challenge window.
    Applies existing approved final-admission definition:
    - review_status == 'APPROVED'
    - not cancelled
    - furthest_approved_stage indicates final enrollment/payment
    - admission approved/created within [challenge.start_time, challenge.end_time]
    Uses challenge_admission_logs to avoid duplicate counts.
    """
    final_stages = db.query(WorkflowStage).filter(
        or_(
            WorkflowStage.is_final_payment == True,
            WorkflowStage.name.ilike("%final%"),
            WorkflowStage.name.ilike("%enroll%"),
        )
    ).all()
    final_stage_ids = [s.id for s in final_stages]

    # Query matching applications assigned to or created by participant
    matching_apps = db.query(Application).filter(
        qualifying_challenge_application_filter(
            participant.user_id,
            challenge.start_time,
            challenge.end_time,
            final_stage_ids,
        )
    ).all()

    # Log counted admissions
    for app in matching_apps:
        existing_log = db.query(ChallengeAdmissionLog).filter(
            ChallengeAdmissionLog.challenge_id == challenge.id,
            ChallengeAdmissionLog.application_id == app.id
        ).first()
        if not existing_log:
            db.add(ChallengeAdmissionLog(
                challenge_id=challenge.id,
                participant_id=participant.id,
                application_id=app.id,
                counted_at=utc_now()
            ))

    db.flush()

    # Total unique counted admissions for this participant
    total_counted = db.query(func.count(ChallengeAdmissionLog.id)).filter(
        ChallengeAdmissionLog.participant_id == participant.id
    ).scalar() or 0

    participant.completed_admissions = total_counted
    now = utc_now()

    if total_counted >= challenge.required_admissions:
        if not participant.is_completed:
            participant.is_completed = True
            participant.completed_at = now
            participant.reward_status = "PENDING_APPROVAL"
    else:
        if now > challenge.end_time and not participant.is_completed:
            participant.reward_status = "NOT_ELIGIBLE"

    participant.updated_at = now
    db.commit()
    db.refresh(participant)
    return total_counted


# ---------------------------------------------------------------------------
# API Endpoints
# ---------------------------------------------------------------------------

@router.get("", response_model=List[ChallengeResponse])
def list_challenges(
    scope: Optional[str] = None,
    status_filter: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Lists challenges visible to the authenticated user.
    - Super Admin: sees all company and branch challenges.
    - Branch Admin: sees all company challenges and their branch's challenges.
    - Other roles: sees all published company challenges and published branch challenges for their branch.
    """
    user_branch_id = current_user.home_branch_id

    query = db.query(Challenge)

    if current_user.role == "SUPER_ADMIN":
        # Super admin sees all
        pass
    elif current_user.role == "BRANCH_ADMIN":
        # Branch admin sees company-wide or their branch
        query = query.filter(
            or_(
                Challenge.scope_type == "COMPANY",
                Challenge.branch_id == user_branch_id
            )
        )
    else:
        # Callers, TLs, Managers see published challenges for company or their branch
        query = query.filter(
            Challenge.status == "PUBLISHED",
            or_(
                Challenge.scope_type == "COMPANY",
                Challenge.branch_id == user_branch_id
            )
        )

    if scope:
        query = query.filter(Challenge.scope_type == scope.upper())
    if status_filter:
        query = query.filter(Challenge.status == status_filter.upper())

    challenges = query.order_by(Challenge.created_at.desc()).all()

    now = utc_now()
    results = []

    for c in challenges:
        # Check automatic expiration
        if c.status == "PUBLISHED" and now > c.end_time:
            c.status = "EXPIRED"
            db.commit()

        # Fetch participant count
        p_count = db.query(func.count(ChallengeParticipant.id)).filter(
            ChallengeParticipant.challenge_id == c.id,
            ChallengeParticipant.response_status == "ACCEPTED"
        ).scalar() or 0

        # Fetch completed count
        comp_count = db.query(func.count(ChallengeParticipant.id)).filter(
            ChallengeParticipant.challenge_id == c.id,
            ChallengeParticipant.is_completed == True
        ).scalar() or 0

        # Check user's participation
        my_p = db.query(ChallengeParticipant).filter(
            ChallengeParticipant.challenge_id == c.id,
            ChallengeParticipant.user_id == current_user.id
        ).first()

        my_part_data = None
        if my_p:
            if my_p.response_status == "ACCEPTED":
                compute_challenge_progress(db, my_p, c)
            my_part_data = {
                "id": my_p.id,
                "response_status": my_p.response_status,
                "completed_admissions": my_p.completed_admissions,
                "is_completed": my_p.is_completed,
                "completed_at": my_p.completed_at.isoformat() if my_p.completed_at else None,
                "reward_status": my_p.reward_status,
                "time_remaining_seconds": max(0, int((c.end_time - now).total_seconds())) if now < c.end_time else 0
            }

        creator = db.query(User).filter(User.id == c.created_by).first()
        branch = db.query(Branch).filter(Branch.id == c.branch_id).first() if c.branch_id else None

        results.append(ChallengeResponse(
            id=c.id,
            title=c.title,
            description=c.description,
            scope_type=c.scope_type,
            branch_id=c.branch_id,
            branch_name=branch.name if branch else ("All Branches" if c.scope_type == "COMPANY" else None),
            required_admissions=c.required_admissions,
            reward_amount=float(c.reward_amount),
            start_time=c.start_time.isoformat(),
            duration_hours=c.duration_hours,
            end_time=c.end_time.isoformat(),
            eligibility_criteria=c.eligibility_criteria,
            status=c.status,
            created_by=c.created_by,
            creator_name=creator.full_name if creator else "Admin",
            created_at=c.created_at.isoformat(),
            participant_count=p_count,
            completed_count=comp_count,
            my_participation=my_part_data
        ))

    return results


@router.post("", response_model=ChallengeResponse, status_code=status.HTTP_201_CREATED)
def create_challenge(
    req: CreateChallengeRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["SUPER_ADMIN", "BRANCH_ADMIN"])),
):
    """
    Creates a new Global or Branch-specific Challenge.
    - Super Admin: can create company-wide challenges (default) or branch-specific challenges.
    - Branch Admin: can ONLY create challenges for their authorized home branch.
    Cross-branch creation attempts by Branch Admin are strictly forbidden.
    """
    now = utc_now()
    start_time = req.start_time or now
    if start_time.tzinfo is None:
        start_time = start_time.replace(tzinfo=datetime.timezone.utc)

    duration = req.duration_hours or 24
    end_time = req.end_time or (start_time + datetime.timedelta(hours=duration))
    if end_time.tzinfo is None:
        end_time = end_time.replace(tzinfo=datetime.timezone.utc)

    if end_time <= start_time:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Validation error: Challenge end time must be after start time."
        )

    scope_type = (req.scope_type or "COMPANY").upper()
    branch_id = req.branch_id

    # Strict authorization enforcement
    if current_user.role == "BRANCH_ADMIN":
        scope_type = "BRANCH"
        branch_id = current_user.home_branch_id
        if req.branch_id and req.branch_id != current_user.home_branch_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Security policy: Branch Admins can only create challenges for their own branch ({current_user.home_branch_id}). Cross-branch challenge creation is forbidden."
            )
    elif current_user.role == "SUPER_ADMIN":
        if scope_type == "BRANCH" and not branch_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Validation error: Branch ID is required for BRANCH scope challenges."
            )
        if scope_type == "COMPANY":
            branch_id = None

    new_challenge = Challenge(
        scope_type=scope_type,
        branch_id=branch_id,
        title=req.title.strip(),
        description=req.description.strip() if req.description else None,
        required_admissions=req.required_admissions,
        reward_amount=Decimal(str(req.reward_amount)),
        start_time=start_time,
        duration_hours=duration,
        end_time=end_time,
        eligibility_criteria=req.eligibility_criteria or "ALL_CALLERS",
        status=req.status or "PUBLISHED",
        created_by=current_user.id,
        created_at=now,
        updated_at=now,
    )
    db.add(new_challenge)
    db.flush()

    # Audit trail
    audit = AuditLog(
        action="CHALLENGE_CREATED",
        entity_type="CHALLENGE",
        entity_id=str(new_challenge.id),
        actor_user_id=current_user.id,
        actor_role=current_user.role_code,
        branch_id=branch_id or current_user.home_branch_id,
        after_values={
            "title": new_challenge.title,
            "scope_type": scope_type,
            "branch_id": branch_id,
            "required_admissions": req.required_admissions,
            "reward_amount": float(req.reward_amount)
        }
    )
    db.add(audit)
    db.commit()
    db.refresh(new_challenge)

    branch = db.query(Branch).filter(Branch.id == branch_id).first() if branch_id else None

    return ChallengeResponse(
        id=new_challenge.id,
        title=new_challenge.title,
        description=new_challenge.description,
        scope_type=new_challenge.scope_type,
        branch_id=new_challenge.branch_id,
        branch_name=branch.name if branch else ("All Branches" if scope_type == "COMPANY" else None),
        required_admissions=new_challenge.required_admissions,
        reward_amount=float(new_challenge.reward_amount),
        start_time=new_challenge.start_time.isoformat(),
        duration_hours=new_challenge.duration_hours,
        end_time=new_challenge.end_time.isoformat(),
        eligibility_criteria=new_challenge.eligibility_criteria,
        status=new_challenge.status,
        created_by=new_challenge.created_by,
        creator_name=current_user.full_name,
        created_at=new_challenge.created_at.isoformat(),
        participant_count=0,
        completed_count=0,
        my_participation=None
    )


@router.post("/{challenge_id}/respond")
def respond_to_challenge(
    challenge_id: int,
    req: RespondChallengeRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Employee accepts or declines a challenge.
    Enforces eligibility:
    - Challenge must be PUBLISHED.
    - If BRANCH scoped, employee must belong to that branch.
    - Prevents duplicate response.
    """
    challenge = db.query(Challenge).filter(Challenge.id == challenge_id).first()
    if not challenge:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Challenge not found.")

    if challenge.status != "PUBLISHED":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Challenge is currently {challenge.status} and cannot be joined."
        )

    now = utc_now()
    if now > challenge.end_time:
        challenge.status = "EXPIRED"
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Challenge has already expired."
        )

    # Branch eligibility check
    if challenge.scope_type == "BRANCH":
        if str(challenge.branch_id) != str(current_user.home_branch_id):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not eligible for this branch-specific challenge."
            )

    # Check existing participant record
    existing = db.query(ChallengeParticipant).filter(
        ChallengeParticipant.challenge_id == challenge_id,
        ChallengeParticipant.user_id == current_user.id
    ).first()

    status_choice = "ACCEPTED" if req.action == "ACCEPT" else "DECLINED"

    if existing:
        if existing.response_status == status_choice:
            return {
                "success": True,
                "message": f"You have already {status_choice.lower()} this challenge.",
                "participant_id": existing.id,
                "response_status": existing.response_status
            }
        existing.response_status = status_choice
        existing.responded_at = now
        existing.updated_at = now
        db.commit()
        return {
            "success": True,
            "message": f"Challenge status updated to {status_choice.lower()}.",
            "participant_id": existing.id,
            "response_status": existing.response_status
        }

    participant = ChallengeParticipant(
        challenge_id=challenge_id,
        user_id=current_user.id,
        response_status=status_choice,
        responded_at=now,
        completed_admissions=0,
        is_completed=False,
        reward_status="PENDING_APPROVAL" if status_choice == "ACCEPTED" else "NOT_ELIGIBLE",
        created_at=now,
        updated_at=now,
    )
    db.add(participant)
    db.commit()
    db.refresh(participant)

    if status_choice == "ACCEPTED":
        compute_challenge_progress(db, participant, challenge)

    return {
        "success": True,
        "message": f"Successfully {status_choice.lower()} challenge: {challenge.title}",
        "participant_id": participant.id,
        "response_status": participant.response_status
    }


@router.get("/active-my-challenge")
def get_active_my_challenge(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Returns the user's current accepted active challenge with countdown and admission progress.
    Used for prominent Home Dashboard countdown & progress banner.
    """
    now = utc_now()
    participants = db.query(ChallengeParticipant).join(
        Challenge, ChallengeParticipant.challenge_id == Challenge.id
    ).filter(
        ChallengeParticipant.user_id == current_user.id,
        ChallengeParticipant.response_status == "ACCEPTED",
        Challenge.status == "PUBLISHED",
        Challenge.end_time > now
    ).order_by(ChallengeParticipant.responded_at.desc()).all()

    if not participants:
        return {"has_active_challenge": False, "challenge": None, "active_challenges": []}

    active_list = []
    for participant in participants:
        challenge = participant.challenge
        compute_challenge_progress(db, participant, challenge)
        time_remaining_sec = max(0, int((challenge.end_time - now).total_seconds()))

        creator = db.query(User).filter(User.id == challenge.created_by).first()
        creator_name = "Super Admin" if (creator and creator.role_code == "SUPER_ADMIN") else (creator.full_name if creator else "Admin")

        item = {
            "id": challenge.id,
            "title": challenge.title,
            "description": challenge.description,
            "creator_name": creator_name,
            "scope_type": challenge.scope_type,
            "required_admissions": challenge.required_admissions,
            "completed_admissions": participant.completed_admissions,
            "remaining_admissions": max(0, challenge.required_admissions - participant.completed_admissions),
            "progress_percentage": min(100, round((participant.completed_admissions / max(1, challenge.required_admissions)) * 100, 1)),
            "reward_amount": float(challenge.reward_amount),
            "is_completed": participant.is_completed,
            "time_remaining_seconds": time_remaining_sec,
            "end_time": challenge.end_time.isoformat(),
            "reward_status": participant.reward_status,
        }
        active_list.append(item)

    return {
        "has_active_challenge": True,
        "challenge": active_list[0],
        "active_challenges": active_list,
    }


@router.get("/{challenge_id}/participants", response_model=List[ParticipantResponse])
def get_challenge_participants(
    challenge_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["SUPER_ADMIN", "BRANCH_ADMIN", "MANAGER"])),
):
    """
    Lists participants and their progress for a given challenge.
    Cross-branch access blocked for Branch Admin if challenge belongs to another branch.
    """
    challenge = db.query(Challenge).filter(Challenge.id == challenge_id).first()
    if not challenge:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Challenge not found.")

    if current_user.role == "BRANCH_ADMIN":
        if challenge.scope_type == "BRANCH" and str(challenge.branch_id) != str(current_user.home_branch_id):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: Cannot view participants of another branch's challenge."
            )

    participants = db.query(ChallengeParticipant).filter(
        ChallengeParticipant.challenge_id == challenge_id
    ).all()

    results = []
    for p in participants:
        compute_challenge_progress(db, p, challenge)
        user = db.query(User).filter(User.id == p.user_id).first()
        branch = db.query(Branch).filter(Branch.id == user.home_branch_id).first() if user and user.home_branch_id else None
        approver = db.query(User).filter(User.id == p.reward_approved_by).first() if p.reward_approved_by else None

        results.append(ParticipantResponse(
            id=p.id,
            challenge_id=p.challenge_id,
            user_id=p.user_id,
            user_name=user.full_name if user else "Employee",
            user_phone=user.phone if user else "",
            branch_id=user.home_branch_id if user else None,
            branch_name=branch.name if branch else None,
            response_status=p.response_status,
            responded_at=p.responded_at.isoformat(),
            completed_admissions=p.completed_admissions,
            required_admissions=challenge.required_admissions,
            is_completed=p.is_completed,
            completed_at=p.completed_at.isoformat() if p.completed_at else None,
            reward_status=p.reward_status,
            reward_amount=float(challenge.reward_amount),
            reward_approved_by=p.reward_approved_by,
            reward_approved_name=approver.full_name if approver else None,
            reward_approved_at=p.reward_approved_at.isoformat() if p.reward_approved_at else None,
            reward_notes=p.reward_notes
        ))

    return results


@router.post("/participants/{participant_id}/reward")
def approve_or_reject_reward(
    participant_id: int,
    req: ApproveRewardRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["SUPER_ADMIN", "BRANCH_ADMIN"])),
):
    """
    Approves or rejects a challenge completion reward.
    Maintains complete audit trail without automatically releasing ledger payments.
    """
    participant = db.query(ChallengeParticipant).filter(
        ChallengeParticipant.id == participant_id
    ).first()
    if not participant:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Participant record not found.")

    challenge = participant.challenge
    if current_user.role == "BRANCH_ADMIN":
        if challenge.scope_type == "BRANCH" and str(challenge.branch_id) != str(current_user.home_branch_id):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Permission denied: Cannot approve rewards for participants in another branch."
            )

    now = utc_now()
    if req.action == "APPROVE":
        if not participant.is_completed:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot approve reward: Participant has not completed required admissions."
            )
        participant.reward_status = "APPROVED"
        participant.reward_approved_by = current_user.id
        participant.reward_approved_at = now
        participant.reward_notes = req.notes or "Reward verified and approved by admin."
    else:
        participant.reward_status = "REJECTED"
        participant.reward_approved_by = current_user.id
        participant.reward_approved_at = now
        participant.reward_notes = req.notes or "Reward rejected by admin."

    participant.updated_at = now

    audit = AuditLog(
        action=f"CHALLENGE_REWARD_{req.action}D",
        entity_type="CHALLENGE_PARTICIPANT",
        entity_id=str(participant.id),
        actor_user_id=current_user.id,
        actor_role=current_user.role_code,
        branch_id=current_user.home_branch_id,
        after_values={
            "action": req.action,
            "participant_id": participant.id,
            "reward_status": participant.reward_status,
            "notes": req.notes
        }
    )
    db.add(audit)
    db.commit()

    return {
        "success": True,
        "participant_id": participant.id,
        "reward_status": participant.reward_status,
        "message": f"Reward status updated to {participant.reward_status}."
    }
