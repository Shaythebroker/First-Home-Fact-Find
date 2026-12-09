import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Link } from "@tanstack/react-router";
import { CalendlyEmbed, CalendlyWarmup, preloadCalendly } from "@/components/calendly-embed";
import { bookingContactSchema } from "@/lib/booking-contact";
import { readFlow } from "@/lib/flow";
import { OTP_LENGTH, OtpInput } from "@/components/otp-input";
import { beginBookingVerification, checkMobileCode, sendMobileCode } from "@/lib/otp";

export function advanceOnEnter(event: KeyboardEvent<HTMLFormElement>) {
  if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
  const target = event.target;
  if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
  if (target instanceof HTMLInputElement && target.type === "submit") return;
  const fields = [
    ...event.currentTarget.querySelectorAll<HTMLElement>(
      "input:not([type=hidden]), textarea, button[type=submit]",
    ),
  ];
  const next = fields[fields.indexOf(target) + 1];
  if (!next) return;
  event.preventDefault();
  next.focus();
  const field = next.closest("[data-field]");
  (field instanceof HTMLElement ? field : next).scrollIntoView({
    behavior: "smooth",
    block: "center",
  });
}

const RESEND_COOLDOWN_SEC = 60;
const MFA_STORAGE_KEY = "simpli-booking-mfa-v3";

type SavedMfa = {
  name: string;
  email: string;
  mobile: string;
  codeSent: boolean;
  verified: string;
  /** Epoch ms when another code may be sent. */
  resendUntil: number;
};

type OtpCredentialLike = { code?: string };

function readSavedMfa(): SavedMfa | null {
  try {
    const raw = sessionStorage.getItem(MFA_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedMfa>;
    if (
      typeof parsed.mobile !== "string" ||
      typeof parsed.name !== "string" ||
      typeof parsed.email !== "string"
    )
      return null;
    return {
      name: parsed.name,
      email: parsed.email,
      mobile: parsed.mobile,
      codeSent: Boolean(parsed.codeSent),
      verified: typeof parsed.verified === "string" ? parsed.verified : "",
      resendUntil: typeof parsed.resendUntil === "number" ? parsed.resendUntil : 0,
    };
  } catch {
    return null;
  }
}

function writeSavedMfa(value: SavedMfa): void {
  try {
    sessionStorage.setItem(MFA_STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Ignore quota / private-mode failures — in-memory state still works.
  }
}

function clearSavedMfa(): void {
  try {
    sessionStorage.removeItem(MFA_STORAGE_KEY);
  } catch {
    // ignore
  }
}

function secondsUntil(resendUntil: number): number {
  return Math.max(0, Math.ceil((resendUntil - Date.now()) / 1000));
}

function digitsOnly(value: string): string {
  return value.replace(/\D/g, "");
}

/** Chrome/Android WebOTP — needs an origin-bound SMS (`@host #code` on the last line). */
function listenForSmsOtp(signal: AbortSignal): Promise<string | null> {
  const credentials = navigator.credentials;
  if (!credentials || typeof credentials.get !== "function") return Promise.resolve(null);
  return credentials
    .get({
      // Not in every TypeScript DOM lib yet.
      otp: { transport: ["sms"] },
      signal,
    } as CredentialRequestOptions)
    .then((credential) => {
      const code = (credential as OtpCredentialLike | null)?.code;
      return typeof code === "string" && code.trim() ? digitsOnly(code) : null;
    })
    .catch(() => null);
}

export function ReviewForm({ onBooked }: { onBooked: () => void }) {
  const [name, setName] = useState(() => readSavedMfa()?.name ?? "");
  const [email, setEmail] = useState(() => readSavedMfa()?.email ?? "");
  const [mobile, setMobile] = useState(() => readSavedMfa()?.mobile ?? "");
  const [code, setCode] = useState("");
  const [verified, setVerified] = useState(() => readSavedMfa()?.verified ?? "");
  const [codeSent, setCodeSent] = useState(() => {
    const saved = readSavedMfa();
    return Boolean(saved?.codeSent || saved?.verified);
  });
  const [error, setError] = useState("");
  const [pending, setPending] = useState<"send" | "check" | null>(null);
  const [resendIn, setResendIn] = useState(() => secondsUntil(readSavedMfa()?.resendUntil ?? 0));
  const [challengeReady, setChallengeReady] = useState(false);
  const calendlySectionRef = useRef<HTMLDivElement>(null);
  const codeInputRef = useRef<HTMLInputElement>(null);
  const nextButtonRef = useRef<HTMLButtonElement>(null);
  const pendingRef = useRef(pending);
  const otpAbortRef = useRef<AbortController | null>(null);
  const autoSubmitLockRef = useRef(false);

  pendingRef.current = pending;

  useEffect(() => {
    let cancelled = false;
    let retryTimer: number | undefined;
    void preloadCalendly();

    async function openChallenge(attempt = 0) {
      const result = await beginBookingVerification();
      if (cancelled) return;
      if (!result.ok) {
        setChallengeReady(false);
        setError(result.error);
        if (attempt < 2) {
          retryTimer = window.setTimeout(
            () => {
              void openChallenge(attempt + 1);
            },
            600 * (attempt + 1),
          );
        }
        return;
      }
      setError("");
      setChallengeReady(true);
    }

    void openChallenge();
    return () => {
      cancelled = true;
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
    };
  }, []);

  useEffect(() => {
    if (!verified) return;
    const node = calendlySectionRef.current;
    if (!node) return;
    let nudge: number | undefined;
    const frame = window.requestAnimationFrame(() => {
      node.scrollIntoView({ behavior: "smooth", block: "start" });
      // Calendly iframe mounts async — nudge again once the widget has height.
      nudge = window.setTimeout(() => {
        node.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 450);
    });
    return () => {
      window.cancelAnimationFrame(frame);
      if (nudge !== undefined) window.clearTimeout(nudge);
    };
  }, [verified]);

  useEffect(() => {
    writeSavedMfa({
      name,
      email,
      mobile,
      codeSent,
      verified,
      resendUntil: resendIn > 0 ? Date.now() + resendIn * 1000 : 0,
    });
  }, [name, email, mobile, codeSent, verified, resendIn]);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setTimeout(() => setResendIn((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  useEffect(() => {
    if (!codeSent || verified) return;
    let secondPass: number | undefined;
    const frame = window.requestAnimationFrame(() => {
      codeInputRef.current?.focus({ preventScroll: true });
      nextButtonRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      // Layout settles after the code step replaces the send form.
      secondPass = window.setTimeout(() => {
        nextButtonRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 120);
    });
    return () => {
      window.cancelAnimationFrame(frame);
      if (secondPass !== undefined) window.clearTimeout(secondPass);
    };
  }, [codeSent, verified]);

  async function submitCode(pin: string) {
    const cleaned = digitsOnly(pin);
    if (!cleaned || pendingRef.current || autoSubmitLockRef.current) return;
    autoSubmitLockRef.current = true;
    setPending("check");
    setError("");
    try {
      const result = await checkMobileCode({
        data: { name, email, mobile, code: cleaned, answers: readFlow() },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      otpAbortRef.current?.abort();
      otpAbortRef.current = null;
      setVerified(result.mobile);
    } catch {
      setError("We couldn’t finish verification. Check your connection and select Next to retry.");
    } finally {
      setPending(null);
      autoSubmitLockRef.current = false;
    }
  }

  function startSmsOtpListen() {
    otpAbortRef.current?.abort();
    const abort = new AbortController();
    otpAbortRef.current = abort;
    void listenForSmsOtp(abort.signal).then((pin) => {
      if (!pin || abort.signal.aborted) return;
      setCode(pin);
      void submitCode(pin);
    });
  }

  async function sendCode(event?: FormEvent) {
    event?.preventDefault();
    if (resendIn > 0 || pending) return;
    const contact = bookingContactSchema.safeParse({ name, email });
    if (!contact.success) {
      setError(contact.error.issues[0]?.message ?? "Enter your name and a valid email address.");
      return;
    }
    setName(contact.data.name);
    setEmail(contact.data.email);
    setPending("send");
    setError("");
    startSmsOtpListen();
    try {
      const result = await sendMobileCode({ data: { mobile, ...contact.data } });
      if (!result.ok) {
        otpAbortRef.current?.abort();
        setError(result.error);
        return;
      }
      setCode("");
      setCodeSent(true);
      setResendIn(RESEND_COOLDOWN_SEC);
    } catch {
      otpAbortRef.current?.abort();
      setError("We couldn’t send the code. Check your connection and try again.");
    } finally {
      setPending(null);
    }
  }

  async function verifyCode(event: FormEvent) {
    event.preventDefault();
    await submitCode(code);
  }

  function onCodeChange(value: string) {
    setCode(digitsOnly(value).slice(0, OTP_LENGTH));
  }

  function onCodeComplete(value: string) {
    const cleaned = digitsOnly(value).slice(0, OTP_LENGTH);
    setCode(cleaned);
    if (cleaned.length >= OTP_LENGTH) {
      void submitCode(cleaned);
    }
  }

  function resetToMobileStep() {
    otpAbortRef.current?.abort();
    otpAbortRef.current = null;
    autoSubmitLockRef.current = false;
    setCodeSent(false);
    setVerified("");
    setCode("");
    setError("");
    setResendIn(0);
    clearSavedMfa();
  }

  useEffect(() => {
    return () => {
      otpAbortRef.current?.abort();
      otpAbortRef.current = null;
    };
  }, []);

  if (verified) {
    return (
      <div ref={calendlySectionRef} id="calendly-booking" className="scroll-mt-4">
        <p className="text-sm leading-relaxed text-muted">
          Mobile checked. Your contact details and calculator answers have been sent to Simpli
          Finance’s submission service. We’ll prefill your name, email and mobile in Calendly.{" "}
          <Link
            to="/privacy"
            className="font-semibold text-ink underline decoration-[#ee3d96]/40 underline-offset-2"
          >
            Privacy notice
          </Link>
        </p>
        <CalendlyEmbed
          name={name}
          email={email}
          mobile={verified}
          onBooked={() => {
            clearSavedMfa();
            onBooked();
          }}
        />
      </div>
    );
  }

  if (!codeSent) {
    return (
      <form className="grid gap-4" onSubmit={sendCode} noValidate>
        <CalendlyWarmup />
        <div>
          <label htmlFor="verify-name" className="text-sm font-medium">
            Name
          </label>
          <input
            id="verify-name"
            type="text"
            autoComplete="name"
            required
            maxLength={150}
            value={name}
            onChange={(event) => setName(event.target.value)}
            disabled={pending !== null}
            className="mt-1.5 w-full rounded-control border border-line bg-paper px-3 py-3 text-base outline-none focus:border-navy"
          />
        </div>
        <div>
          <label htmlFor="verify-email" className="text-sm font-medium">
            Email
          </label>
          <input
            id="verify-email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={pending !== null}
            className="mt-1.5 w-full rounded-control border border-line bg-paper px-3 py-3 text-base outline-none focus:border-navy"
          />
        </div>
        <div>
          <label htmlFor="verify-mobile" className="text-sm font-medium">
            Mobile
          </label>
          <input
            id="verify-mobile"
            disabled={pending !== null}
            inputMode="tel"
            autoComplete="tel"
            placeholder="0412 345 678"
            value={mobile}
            onChange={(event) => setMobile(event.target.value)}
            className="mt-1.5 w-full rounded-control border border-line bg-paper px-3 py-3 text-base outline-none focus:border-navy"
          />
        </div>
        {error ? <p className="text-sm text-negative">{error}</p> : null}
        <p className="text-sm leading-relaxed text-muted">
          We’ll text a code to check this mobile. After successful verification, your name, email,
          calculator answers, maximum purchase price and mobile will be saved by Simpli Finance and sent
          through Webhook.site before the calendar opens. Booking does not add you to a marketing
          list.{" "}
          <Link
            to="/privacy"
            className="font-semibold text-ink underline decoration-[#ee3d96]/40 underline-offset-2"
          >
            Privacy notice
          </Link>
        </p>
        <button
          type="submit"
          className="step-next"
          disabled={
            pending !== null || !name.trim() || !email.trim() || !mobile.trim() || !challengeReady
          }
        >
          {pending === "send" ? "Sending…" : challengeReady ? "Send code" : "Preparing…"}
        </button>
      </form>
    );
  }

  return (
    <form className="grid gap-4" onSubmit={verifyCode} autoComplete="on" noValidate>
      <CalendlyWarmup />
      <div>
        <label htmlFor="verify-mobile-locked" className="text-sm font-medium">
          Mobile
        </label>
        <input
          id="verify-mobile-locked"
          value={mobile}
          readOnly
          autoComplete="tel"
          className="mt-1.5 w-full rounded-control border border-line bg-paper px-3 py-3 text-base opacity-70"
        />
        <button
          type="button"
          onClick={resetToMobileStep}
          disabled={pending !== null}
          className="mt-2 text-sm font-semibold underline"
        >
          Change details
        </button>
      </div>
      <div>
        <label htmlFor="verify-code" className="text-sm font-medium">
          Code from the text
        </label>
        <div className="mt-2">
          <OtpInput
            ref={codeInputRef}
            id="verify-code"
            value={code}
            onChange={onCodeChange}
            onComplete={onCodeComplete}
            disabled={pending !== null}
            aria-label="Six-digit code from the text"
          />
        </div>
      </div>
      {error ? <p className="text-sm text-negative">{error}</p> : null}
      <p className="text-sm leading-relaxed text-muted" aria-live="polite">
        {resendIn > 0
          ? `You can request another code in ${resendIn}s.`
          : "Didn’t get it? You can send another code now."}
      </p>
      <button
        ref={nextButtonRef}
        type="submit"
        className="step-next"
        disabled={pending !== null || !code.trim()}
      >
        {pending === "check" ? "Checking…" : "Next"}
      </button>
      <button
        type="button"
        onClick={() => sendCode()}
        disabled={pending !== null || resendIn > 0}
        aria-disabled={pending !== null || resendIn > 0}
        className="step-next step-next-secondary"
      >
        {pending === "send"
          ? "Sending…"
          : resendIn > 0
            ? `Send another code in ${resendIn}s`
            : "Send another code"}
      </button>
    </form>
  );
}
