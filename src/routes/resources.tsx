import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/resources")({
  head: () => ({
    meta: [{ title: "Resources" }],
  }),
  component: Resources,
});

const FEDERAL = [
  {
    title: "5% Deposit Scheme eligibility check",
    body: "Housing Australia’s short checker for the 5% deposit, and the 2% deposit for a single parent or legal guardian. The Home Buyer Declaration is the form a participating lender asks you to complete. A lender still confirms eligibility.",
    links: [
      {
        label: "Open the eligibility checker",
        href: "https://firsthomebuyers.gov.au/australian-government-5-percent-deposit-scheme/5-percent-tools-and-resources/5-percent-eligibility",
      },
      {
        label: "Home Buyer Declaration (PDF)",
        href: "https://firsthomebuyers.gov.au/sites/default/files/2025-09/Australian%20Government%205%25%20Deposit%20Scheme%20Home%20Buyer%20Declaration.pdf",
      },
      {
        label: "Scheme overview",
        href: "https://firsthomebuyers.gov.au/australian-government-5-percent-deposit-scheme",
      },
    ],
  },
  {
    title: "Guides, price caps and lenders",
    body: "The information guides, property price caps, frequently asked questions, and the lenders authorised to lodge the scheme.",
    links: [
      {
        label: "Tools and resources",
        href: "https://firsthomebuyers.gov.au/australian-government-5-percent-deposit-scheme/5-percent-tools-and-resources",
      },
      {
        label: "Participating lenders",
        href: "https://firsthomebuyers.gov.au/australian-government-5-percent-deposit-scheme/5-percent-participating-lenders",
      },
    ],
  },
  {
    title: "Help to Buy eligibility check",
    body: "The shared-equity checker. All applicants need to be Australian citizens, and last year’s taxable income has to sit under the cap.",
    links: [
      {
        label: "Open the eligibility tool",
        href: "https://firsthomebuyers.gov.au/australian-government-help-buy-scheme/help-buy-tools-and-resources/help-buy-eligibility-tool",
      },
      {
        label: "Fact sheet and guides",
        href: "https://firsthomebuyers.gov.au/australian-government-help-buy-scheme/help-buy-tools-and-resources",
      },
    ],
  },
  {
    title: "First Home Super Saver determination",
    body: "Request this in myGov, through ATO online services, before you sign a contract. The Tax Office will not release the amount without a determination.",
    links: [
      {
        label: "How to request a determination",
        href: "https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/super/withdrawing-and-using-your-super/early-access-to-super/first-home-super-saver-scheme/when-you-want-to-release-your-fhss-amount/step-1-request-a-fhss-determination",
      },
      {
        label: "Release steps",
        href: "https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/super/withdrawing-and-using-your-super/early-access-to-super/first-home-super-saver-scheme/when-you-want-to-release-your-fhss-amount",
      },
    ],
  },
] as const;

const STATES = [
  {
    state: "New South Wales",
    note: "Stamp duty exemption or concession, and the $10,000 grant for a new home.",
    links: [
      {
        label: "How to apply for duty relief",
        href: "https://www.nsw.gov.au/housing-and-construction/buying-and-selling-property/home-buying-assistance/first-home-buyers-assistance-scheme/how-to-apply",
      },
      {
        label: "First Home Owner Grant",
        href: "https://www.revenue.nsw.gov.au/grants-schemes/first-home-owner-new-homes-grant",
      },
    ],
  },
  {
    state: "Victoria",
    note: "The $10,000 grant for a new home, applied through the State Revenue Office or your lender.",
    links: [
      {
        label: "First Home Owner Grant",
        href: "https://www.sro.vic.gov.au/buying-property/first-home-owner-grant/understanding-first-home-owner-grant",
      },
    ],
  },
  {
    state: "Queensland",
    note: "The first home owner grant for a new home, and the transfer duty concession.",
    links: [
      {
        label: "Apply for the grant",
        href: "https://qro.qld.gov.au/property-concessions-grants/first-home-grant/apply/",
      },
      {
        label: "First home duty concession",
        href: "https://qro.qld.gov.au/duties/transfer-duty/concessions/homes/first-home/",
      },
    ],
  },
  {
    state: "Western Australia",
    note: "The first home owner grant for a new home. The value cap depends on where the home is.",
    links: [
      {
        label: "About the grant",
        href: "https://www.wa.gov.au/government/publications/about-the-first-home-owner-grant",
      },
    ],
  },
  {
    state: "South Australia",
    note: "A grant for a new home, with the duty treatment set out by RevenueSA.",
    links: [
      {
        label: "First home buyer support",
        href: "https://revenuesa.sa.gov.au/taxpayer-stories/first-home-buyer",
      },
    ],
  },
  {
    state: "Tasmania",
    note: "The first home owner grant, and any duty relief that is still open for the settlement date.",
    links: [
      {
        label: "First home buyers",
        href: "https://www.sro.tas.gov.au/first-home-owner",
      },
    ],
  },
  {
    state: "Australian Capital Territory",
    note: "No first home owner grant. The support is the Home Buyer Concession on conveyance duty.",
    links: [
      {
        label: "Home Buyer Concession Scheme",
        href: "https://www.revenue.act.gov.au/home-buyer-assistance/home-buyer-concession-scheme",
      },
    ],
  },
  {
    state: "Northern Territory",
    note: "The HomeGrown Territory grant. Check the contract dates on the Territory Revenue Office page before you rely on it.",
    links: [
      {
        label: "Grant guide",
        href: "https://treasury.nt.gov.au/dtf/territory-revenue-office/homegrown-territory-guide-grants",
      },
    ],
  },
] as const;

function Resources() {
  return (
    <main className="min-h-screen bg-paper text-ink">

      <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
        <p className="text-sm font-semibold text-muted">First home buyers</p>
        <h1 className="brand-text mt-2 w-fit font-display text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl">
          Resources
        </h1>
        <p className="mt-4 max-w-xl text-lg leading-relaxed text-pretty text-muted">
          The official checkers, guides and forms for the schemes a first home buyer is usually
          weighing up. Each one opens the government site.
        </p>

        <h2 className="mt-12 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">Federal</h2>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {FEDERAL.map((item) => (
            <article key={item.title} className="rounded-card border border-line bg-surface p-5 sm:p-6">
              <h3 className="font-display text-lg font-extrabold tracking-tight">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{item.body}</p>
              <div className="mt-4 flex flex-col items-start gap-2">
                {item.links.map((link) => (
                  <a key={link.href} href={link.href} target="_blank" rel="noreferrer" className="resource-link">
                    {link.label}
                  </a>
                ))}
              </div>
            </article>
          ))}
        </div>

        <h2 className="mt-14 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
          State grants and duty
        </h2>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">
          The grant and the stamp duty concession are state matters. Pick the state you are buying in.
        </p>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {STATES.map((item) => (
            <article key={item.state} className="rounded-card border border-line bg-surface p-5">
              <h3 className="font-display text-lg font-extrabold tracking-tight">{item.state}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{item.note}</p>
              <div className="mt-4 flex flex-col items-start gap-2">
                {item.links.map((link) => (
                  <a key={link.href} href={link.href} target="_blank" rel="noreferrer" className="resource-link">
                    {link.label}
                  </a>
                ))}
              </div>
            </article>
          ))}
        </div>

        <p className="mt-10 max-w-3xl text-xs leading-relaxed text-muted">
          These links go to the agency that runs the scheme. A checker is a guide. The lender, the Tax
          Office, or the state revenue office confirms eligibility, and the rules and forms change.
        </p>
      </section>
    </main>
  );
}