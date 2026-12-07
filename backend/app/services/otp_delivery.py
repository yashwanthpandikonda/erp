"""Bounded OTP delivery through the configured SMS channel."""

import httpx

from backend.app.core.config import settings


class OtpDeliveryError(Exception):
    """An OTP submission was unavailable or not confirmed."""


def deliver_otp(phone: str, code: str) -> str:
    if settings.OTP_DELIVERY != "twilio":
        if not settings.is_production and settings.allow_dev_otp:
            return "Test verification code is ready."
        raise OtpDeliveryError("OTP delivery unavailable.")

    url = (
        "https://api.twilio.com/2010-04-01/Accounts/"
        f"{settings.TWILIO_ACCOUNT_SID}/Messages.json"
    )
    try:
        # Retry only failed connections. A response/read timeout may follow
        # acceptance, so retrying a submitted POST could send another message.
        with httpx.Client(
            transport=httpx.HTTPTransport(retries=1, trust_env=False),
            timeout=httpx.Timeout(5.0, connect=2.0),
            trust_env=False,
        ) as client:
            response = client.post(
                url,
                auth=(settings.TWILIO_API_KEY_SID, settings.TWILIO_API_KEY_SECRET.get_secret_value()),
                data={
                    "To": f"+91{phone}",
                    "MessagingServiceSid": settings.TWILIO_MESSAGING_SERVICE_SID,
                    "Body": settings.TWILIO_OTP_TEMPLATE.replace("{code}", code),
                    "ValidityPeriod": "300",
                },
            )
            response.raise_for_status()
            payload = response.json()
        if (
            isinstance(payload, dict)
            and payload.get("sid")
            and payload.get("status") in {"accepted", "queued", "sending", "sent", "delivered"}
        ):
            return "Verification code accepted for SMS delivery."
    except (httpx.HTTPError, ValueError):
        pass
    raise OtpDeliveryError("OTP delivery unavailable.")

