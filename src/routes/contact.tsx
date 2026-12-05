import { useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { advanceOnEnter } from "@/components/review-form";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [{ title: "Contact us" }],
  }),
  component: Contact,
});

type FormState = {
  name: string;
  mobile: string;
  email: string;
  message: string;
};

type Errors = Partial<Record<keyof FormState, string>>;

function Contact() {
  const [form, setForm] = useState<FormState>({ name: "", mobile: "", email: "", message: "" });
  const [errors, setErrors] = useState<Errors>({});
  const [sent, setSent] = useState<FormState | null>(null);

  function update(key: keyof FormState, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const next = validate(form);
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    setSent(form);
  }

  return (
    <main className="min-h-screen bg-paper text-ink">

      <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
        <Link to="/result" className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to your estimate
        </Link>
        <p className="mt-8 text-sm font-semibold text-muted">Simpli Finance</p>
        <h1 className="brand-text mt-2 w-fit font-display text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl">
          Contact us
        </h1>
        <div className="mt-8 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:gap-16">
          <div className="max-w-xl">
            <p className="font-display text-2xl font-extrabold tracking-tight">Shayan Breen</p>
            <p className="mt-1 text-sm font-medium text-muted">
              First home purchase mentor and broker
            </p>
            <p className="mt-4 text-lg leading-relaxed text-pretty text-muted">
              I help first home buyers work out what they can borrow, which scheme actually fits, and
              how much cash they need before they make an offer.
            </p>
            <p className="mt-4 text-sm leading-relaxed text-pretty text-muted">
              The calculators are a starting point. A conversation is where we look at the parts a
              calculator cannot see: whether the income is permanent, casual or made up of overtime
              and bonus, whether the savings will count, and which lender will do the loan.
            </p>
          </div>

          <div className="rounded-card border border-line bg-surface p-5 sm:p-6">
            <h2 className="font-display text-2xl font-extrabold tracking-tight">Send a message</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Tell me a little about where you are in the purchase. This form is a prompt for now.
              It is not sent anywhere yet.
            </p>
            {sent ? (
              <div className="mt-5 rounded-control border border-line bg-paper px-4 py-4">
                <p className="font-semibold">Thanks, {sent.name}.</p>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Your note is kept on this page only. It has not been emailed. We will connect this
                  form so a message comes through to me.
                </p>
                <button
                  type="button"
                  onClick={() => setSent(null)}
                  className="mt-4 text-sm font-semibold underline"
                >
                  Edit the message
                </button>
              </div>
            ) : (
              <form className="mt-5 grid gap-4" onSubmit={onSubmit} onKeyDown={advanceOnEnter} noValidate>
                <Field
                  id="contact-name"
                  label="Name"
                  autoComplete="name"
                  value={form.name}
                  error={errors.name}
                  onChange={(value) => update("name", value)}
                />
                <Field
                  id="contact-mobile"
                  label="Mobile"
                  autoComplete="tel"
                  inputMode="tel"
                  placeholder="0412 345 678"
                  value={form.mobile}
                  error={errors.mobile}
                  onChange={(value) => update("mobile", value)}
                />
                <Field
                  id="contact-email"
                  label="Email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  value={form.email}
                  error={errors.email}
                  onChange={(value) => update("email", value)}
                />
                <div data-field>
                  <label htmlFor="contact-message" className="text-sm font-medium">
                    Anything else we should know before the call? <span className="font-normal text-muted">(optional)</span>
                  </label>
                  <textarea
                    id="contact-message"
                    rows={4}
                    enterKeyHint="next"
                    value={form.message}
                    onChange={(event) => update("message", event.target.value)}
                    className="mt-1.5 w-full resize-y rounded-control border border-line bg-paper px-3 py-3 text-base outline-none focus:border-navy"
                  />
                  {errors.message ? <p className="mt-1.5 text-sm text-negative">{errors.message}</p> : null}
                </div>
                <p className="text-sm leading-relaxed text-muted">
                  Simpli Finance uses your name, mobile and email to reply to this message. It does not add you to a
                  marketing list.{" "}
                  <Link
                    to="/privacy"
                    className="font-semibold text-ink underline decoration-[#ee3d96]/40 underline-offset-2"
                  >
                    Privacy notice
                  </Link>
                </p>
                <button
                  type="submit"
                  className="min-h-12 rounded-control bg-navy px-4 py-3 text-base font-semibold text-on-navy transition-colors duration-200 hover:bg-navy/90 motion-reduce:transition-none"
                >
                  Send a message
                </button>
              </form>
            )}
          </div>
        </div>
        <p className="mt-8 text-sm text-muted">
          <Link to="/privacy" className="font-semibold text-ink underline decoration-[#ee3d96]/40 underline-offset-2">
            Privacy notice
          </Link>
        </p>
      </section>
    </main>
  );
}

function Field({
  id,
  label,
  value,
  onChange,
  error,
  type = "text",
  autoComplete,
  inputMode,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  type?: string;
  autoComplete?: string;
  inputMode?: "tel" | "email";
  placeholder?: string;
}) {
  return (
    <div data-field>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        type={type}
        autoComplete={autoComplete}
        inputMode={inputMode}
        enterKeyHint="next"
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1.5 w-full rounded-control border border-line bg-paper px-3 py-3 text-base outline-none focus:border-navy"
      />
      {error ? <p className="mt-1.5 text-sm text-negative">{error}</p> : null}
    </div>
  );
}

function validate(form: FormState): Errors {
  const errors: Errors = {};
  if (form.name.trim().length < 2) errors.name = "Enter your name.";
  const phone = form.mobile.replace(/[\s()-]/g, "");
  if (!/^(?:\+?61|0)4\d{8}$/.test(phone)) errors.mobile = "Enter an Australian mobile, like 0412 345 678.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errors.email = "Enter an email address.";
  return errors;
}