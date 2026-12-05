-- Drop any legacy plaintext mobile subjects. New rows store HMAC digests only.
truncate table otp_events;
