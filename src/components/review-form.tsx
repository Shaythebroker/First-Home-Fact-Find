import { useEffect, useState, type FormEvent, type KeyboardEvent } from "react";
import { Link } from "@tanstack/react-router";
import { CalendlyEmbed } from "@/components/calendly-embed";
import { checkMobileCode, sendMobileCode } from "@/lib/otp";

export function advanceOnEnter(event: KeyboardEvent<HTMLFormElement>) {
  if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
  const target = event.target;
  if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
  if (target instanceof HTMLInputElement && target.type === "submit") return;
  const fields = [
    ...event.currentTarget.querySelectorAll<HTMLElement>("input:not([type=hidden]), textarea, button[type=submit]"),
  ];
  const next = fields[fields.indexOf(target) + 1];
  if (!next) return;
  event.preventDefault();
  next.focus();
  const field = next.closest("[data-field]");
  (field instanceof HTMLElement ? field : next).scrollIntoView({ behavior: "smooth", block: "center" });
}

const RESEND_COOLDOWN_SEC = 60;

export function ReviewForm({ onBooked }: { onBooked: () => void }) {
  const [mobile, setMobile] = useState("");
  const [code, setCode] = useState("");
  const [verified, setVerified] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<"send" | "check" | null>(null);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setTimeout(() => setResendIn((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  async function sendCode(event?: FormEvent) {
    event?.preventDefault();
    if (resendIn > 0 || pending) return;
    setPending("send");
    setError("");
    const result = await sendMobileCode({ data: { mobile } });
    setPending(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setCodeSent(true);
    setResendIn(RESEND_COOLDOWN_SEC);
  }

  async function verifyCode(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending("check");
    setError("");
    const result = await checkMobileCode({ data: { mobile, code } });
    setPending(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setVerified(result.mobile);
  }

  if (verified) {
    return (
      <div>
        <p className="text-sm leading-relaxed text-muted">
          Mobile checked. We’ll pass that number into the calendar invite; Calendly will still ask for your name and
          email. The calculator figures stay in this browser.{" "}
          <Link to="/privacy" className="font-semibold text-ink underline decoration-[#ee3d96]/40 underline-offset-2">
            Privacy notice
          </Link>
        </p>
        <CalendlyEmbed mobile={verified} onBooked={onBooked} />
      </div>
    );
  }

  if (!codeSent) {
    return (
      <form className="grid gap-4" onSubmit={sendCode} noValidate>
        <div>
          <label htmlFor="verify-mobile" className="text-sm font-medium">
            Mobile
          </label>
          <input
            id="verify-mobile"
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
          We’ll text a code to check this mobile before the calendar opens. Booking does not add you to a marketing
          list.{" "}
          <Link to="/privacy" className="font-semibold text-ink underline decoration-[#ee3d96]/40 underline-offset-2">
            Privacy notice
          </Link>
        </p>
        <button type="submit" className="step-next" disabled={pending !== null || !mobile.trim()}>
          {pending === "send" ? "Sending…" : "Send code"}
        </button>
      </form>
    );
  }

  return (
    <form className="grid gap-4" onSubmit={verifyCode} noValidate>
      <div>
        <label htmlFor="verify-mobile-locked" className="text-sm font-medium">
          Mobile
        </label>
        <input
          id="verify-mobile-locked"
          value={mobile}
          readOnly
          className="mt-1.5 w-full rounded-control border border-line bg-paper px-3 py-3 text-base opacity-70"
        />
        <button
          type="button"
          onClick={() => {
            setCodeSent(false);
            setCode("");
            setError("");
            setResendIn(0);
          }}
          className="mt-2 text-sm font-semibold underline"
        >
          Change mobile
        </button>
      </div>
      <div>
        <label htmlFor="verify-code" className="text-sm font-medium">
          Code from the text
        </label>
        <input
          id="verify-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={8}
          placeholder="Enter the code we text you"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          className="mt-1.5 w-full rounded-control border border-line bg-paper px-3 py-3 text-base outline-none focus:border-navy"
        />
      </div>
      {error ? <p className="text-sm text-negative">{error}</p> : null}
      <p className="text-sm leading-relaxed text-muted" aria-live="polite">
        {resendIn > 0
          ? `You can request another code in ${resendIn}s.`
          : "Didn’t get it? You can send another code now."}
      </p>
      <button type="submit" className="step-next" disabled={pending !== null || !code.trim()}>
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
