# Architecture

The React application uses shared context for authenticated state and an API client for server calls. The frontend sends relative /api/v1 requests by default. The backend owns authorization, business validation and persisted state.

FastAPI routes delegate to SQLAlchemy models and PostgreSQL. Login uses password and OTP verification, with JWT-backed HttpOnly cookies, server-side session handling and CSRF checks for protected writes. Production configuration requires HTTPS origins, secure cookies, independent signing and OTP secrets, and Twilio OTP delivery.

The seven roles have different administrative and operational scopes. Backend checks combine role permissions with branch ownership, reporting hierarchy, assignments and request routing. A submitter cannot approve their own request.

Draft submission creates a review request. Workflow publication and approval-policy versions preserve historical references and routing. Application lifecycle decisions, targets, campus activity and incentive processing persist in PostgreSQL. Foreign keys, unique constraints, checks, functions and triggers protect relational and financial invariants. Incentive accrual has lifetime uniqueness and ledger corrections require separately approved authority.
