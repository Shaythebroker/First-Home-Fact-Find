import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [{ title: "Privacy notice" }],
  }),
  component: PrivacyNotice,
});

function PrivacyNotice() {
  return (
    <main className="min-h-screen bg-paper text-ink">
      <article className="mx-auto max-w-lg px-4 py-8 sm:px-6 sm:py-12">
        <Link to="/" className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back
        </Link>
        <p className="mt-8 text-sm font-medium text-muted">Simpli Finance</p>
        <h1 className="mt-2 font-display text-4xl font-extrabold leading-[1.05] tracking-tight">Privacy notice</h1>
        <p className="mt-4 text-lg leading-relaxed text-pretty text-muted">
          This notice covers this calculator and booking page only. It is not the full privacy consent used if you
          later apply for a loan.
        </p>

        <Section title="Who we are">
          This page is run by Simpli Finance Pty Ltd, Credit Representative 524520 of Finsure Finance and Insurance Pty
          Ltd, Australian Credit Licence 384704. The review is with Shayan Breen. Phone 1300 322 866. Email
          info@simplifinance.com.au. Office: 8 Australia Ave, Sydney Olympic Park NSW 2127.
        </Section>

        <Section title="What this page holds">
          The income, debts, dependants, deposit and state you enter stay in this browser so the estimate can update.
          After you submit a valid text verification code, we send your income, employment, partner details, debts,
          dependants, deposit, state and maximum purchase price, together with your name, email and verified mobile, to Simpli Finance’s
          submission endpoint hosted by Webhook.site. We also save these details and your calculator answers in our database so authorised staff can review your enquiry. This happens before you choose an appointment.
          Before the calendar opens, we text a one-time code to the mobile you
          enter, using Twilio, to check that number can receive texts. We do not send the code to Webhook.site or store it in our database. To stop abuse of that
          text check, we store a one-way hash of the mobile (not the number itself) with the time of each send or check
          attempt, and we delete those records within 48 hours. After the check, we prefill your name, email and verified mobile in the
          Calendly booking form. Calendly sends that booking, with the time you pick, to you and to Simpli Finance.
        </Section>

        <Section title="Why we ask">
          The calculator gives a rough price range. The booking details are so we can contact you about that 15-minute
          review, re-check the figures, and talk through a next step. You can use the calculator without booking. If
          you don’t leave contact details, we can’t call you.
        </Section>

        <Section title="Advertising">
          If you arrive from a Meta or YouTube ad, that platform may know the page was opened. We don’t send your
          income, debts, deposit or estimate to the ad platform. Ads for this page should be run as housing and credit
          ads, which limits how tightly you can be targeted.
        </Section>

        <Section title="Who else might see it">
          We don’t sell your details. Webhook.site receives your name, email, submitted calculator answers, maximum purchase price and verified mobile on
          behalf of Simpli Finance. Authorised staff may transfer your contact details and relevant financial answers to Pipedrive, our customer relationship management service, to manage your enquiry. Calendly collects your name, mobile and email for the appointment. We may share
          what we need with Finsure, our aggregator, and with a lender if you ask us to go further. Those parties have
          their own privacy obligations. An ad platform or the host of this website may process a page visit, including
          on servers outside Australia. This page turns off the Grok app-builder extensions script; the host may still
          serve ordinary page and PWA chrome for the published app.
        </Section>

        <Section title="Marketing">
          Booking a review is not permission to join a marketing list. We won’t email or text you about other offers
          unless you agree separately. You can say no and still book the call.
        </Section>

        <Section title="Access, correction and complaints">
          Ask us for a copy of the contact details you have given us, or to correct them, on 1300 322 866 or
          info@simplifinance.com.au. If we can’t resolve a complaint, you can go to the Australian Financial Complaints
          Authority at afca.org.au or 1800 931 678. A credit guide is available before we provide credit assistance.
        </Section>

        <p className="mt-8 text-sm leading-relaxed text-muted">
          The figures on this site are an estimate only. They are not a loan offer, pre-approval or credit assessment.
        </p>
      </article>
    </main>
  );
}

function Section({ title, children }: { title: string; children: string }) {
  return (
    <section className="mt-8">
      <h2 className="font-display text-xl font-extrabold tracking-tight">{title}</h2>
      <p className="mt-2 text-base leading-relaxed text-pretty">{children}</p>
    </section>
  );
}
