import { forwardRef } from "react";
import { OTPInput, REGEXP_ONLY_DIGITS, type SlotProps } from "input-otp";

export const OTP_LENGTH = 6;

function DigitSlot({ char, hasFakeCaret, isActive }: SlotProps) {
  return (
    <div
      className={`relative flex h-14 min-w-0 flex-1 items-center justify-center rounded-control border bg-surface text-2xl font-semibold tabular-nums sm:h-16 sm:text-3xl ${
        isActive ? "border-navy shadow-[0_0_0_3px_rgb(238_61_150_/_18%)]" : "border-line"
      }`}
    >
      {char ? <span>{char}</span> : <span className="text-muted/35">·</span>}
      {hasFakeCaret ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-7 w-px animate-pulse bg-navy sm:h-8" />
        </div>
      ) : null}
    </div>
  );
}

type OtpInputProps = {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  onComplete?: (value: string) => void;
  disabled?: boolean;
  "aria-label"?: string;
};

export const OtpInput = forwardRef<HTMLInputElement, OtpInputProps>(function OtpInput(
  {
    id,
    value,
    onChange,
    onComplete,
    disabled,
    "aria-label": ariaLabel = "Verification code",
  },
  ref,
) {
  return (
    <OTPInput
      ref={ref}
      id={id}
      value={value}
      onChange={onChange}
      onComplete={onComplete}
      maxLength={OTP_LENGTH}
      disabled={disabled}
      autoComplete="one-time-code"
      inputMode="numeric"
      pattern={REGEXP_ONLY_DIGITS}
      textAlign="center"
      aria-label={ariaLabel}
      containerClassName="flex w-full gap-2 sm:gap-2.5"
      className="disabled:cursor-not-allowed"
      render={({ slots }) => (
        <>
          {slots.map((slot, index) => (
            <DigitSlot key={index} {...slot} />
          ))}
        </>
      )}
    />
  );
});
