import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";

export const Route = createFileRoute("/education")({
  head: () => ({
    meta: [{ title: "Education" }],
  }),
  component: Education,
});

type CompareSide = { label: string; points: string[] };
type CapTable = {
  caption: string;
  columns: string[];
  rows: string[][];
};
type Topic = {
  title: string;
  body?: string;
  compare?: CompareSide[];
  caps?: CapTable;
  chart?: "lvr" | "guarantor" | "help" | "offset";
  example?: string;
  useful?: string;
  link?: { label: string; to: string };
};

const CATEGORIES: {
  title: string;
  intro: string;
  groups: { label?: string; items: Topic[] }[];
}[] = [
  {
    title: "Home loan basics",
    intro: "The terms that come up on almost every first home loan. Open one for a plain explanation.",
    groups: [
      {
        items: [
      {
        title: "Principal and interest",
        compare: [
          { label: "Principal", points: ["The amount you still owe", "Each repayment reduces it"] },
          { label: "Interest", points: ["The cost of borrowing", "Taken from the repayment first"] },
        ],
        body: "You pay both each month, usually over 30 years. This calculator estimates that repayment. It is not the higher test repayment a lender uses to check whether you could still pay if rates rose.",
      },
      {
        title: "Fixed and variable rates",
        compare: [
          {
            label: "Variable",
            points: ["The rate can move", "The repayment can rise or fall", "Extra repayments are usually allowed", "Often includes an offset or redraw"],
          },
          {
            label: "Fixed",
            points: ["The rate is locked, often for 1–5 years", "The repayment stays the same", "Extra repayments are often capped", "Leaving early can mean a break cost"],
          },
        ],
        body: "Lenders often move a variable rate after the Reserve Bank changes the cash rate, but they do not have to pass on every move. You can split the loan, fixing one part and leaving the rest variable. When a fixed period ends, the loan usually rolls to that lender’s variable rate unless you fix again.",
      },
      {
        title: "Loan-to-value ratio (LVR)",
        chart: "lvr",
        body: "LVR is the loan as a percentage of the property value. A $760,000 loan on an $800,000 purchase is 95%. Each column is the whole property. At 80% or under, lenders mortgage insurance is usually not charged. Above 80%, the extra slice is where LMI is usually charged. On the 5% deposit scheme that same slice is covered by a government guarantee, so the lender treats the loan as 80% and does not charge LMI. You still borrow 95%. The 2% scheme works the same way, with the guarantee covering 18%.",
      },
      {
        title: "What changes your interest rate",
        compare: [
          { label: "Owner-occupier", points: ["A home you will live in", "Usually a lower rate"] },
          { label: "Investment", points: ["A property you will rent out", "Usually a higher rate"] },
          { label: "Principal and interest", points: ["You pay the loan down", "The usual first home loan"] },
          { label: "Interest-only", points: ["You pay interest for a set time", "Usually priced higher"] },
        ],
        body: "The rate also depends on whether it is fixed or variable, the LVR, the loan size, your credit history, and any package or first home buyer special. This calculator starts from a first home buyer rate sitting around 6.75%. Treat that as a rough indicator. The rate you are offered is subject to a formal credit assessment.",
      },
      {
        title: "Offset and redraw",
        chart: "offset",
        compare: [
          { label: "Offset", points: ["A linked transaction account", "The balance cuts the interest", "The money stays yours"] },
          { label: "Redraw", points: ["Extra you have already repaid", "That also cuts the interest", "You may be able to take it back"] },
        ],
        body: "A $20,000 offset on a $500,000 loan means interest is charged as if you owed $480,000. Fees, limits, and whether a fixed loan allows either of these differ by lender.",
      },
      {
        title: "Loan term",
        compare: [
          { label: "30 years", points: ["Lowest monthly repayment", "Highest borrowing capacity", "More interest if you only pay the minimum"] },
          { label: "Shorter term", points: ["Higher monthly repayment", "Less you can borrow", "Less interest if you hold that term"] },
        ],
        body: "A 30-year term is the usual choice because the repayment is as low as it can be, and that is what sets the maximum a lender will let you borrow. Shorten the term and the repayment rises, so the same income supports a smaller loan. Most applicants take the 30 years, then pay extra when they can. Those extra repayments, or money in an offset, cut the interest and shorten the loan in practice, without locking in the higher repayment a shorter contract would require.",
      },
        ],
      },
    ],
  },
  {
    title: "Government schemes and grants",
    intro:
      "These are the schemes a first home buyer is usually choosing between. The federal ones are lodged with a participating lender. State grants and stamp duty are separate, and they can often be used as well. Figures below are the published settings for 2026–27. A lender still has to approve the loan.",
    groups: [
      {
        label: "Federal",
        items: [
          {
            title: "Australian Government 5% Deposit Scheme",
            compare: [
              {
                label: "5% deposit",
                points: ["First home buyers", "Singles or couples", "No LMI, no income cap", "Genuine savings are usually required"],
              },
              {
                label: "2% deposit",
                points: ["Single parent or legal guardian", "A dependant child", "No LMI", "Covered under Family Home Guarantee"],
              },
            ],
            body: "Housing Australia guarantees the lender for the gap between your deposit and 20%, so lenders mortgage insurance is not charged. You still borrow the rest, and the lender still assesses the loan in full. You generally have to live in the home. Most lenders also want genuine savings, usually at least 5% of the price, held in your name. A gift on its own often does not count. The 5% deposit is what used to be called the First Home Guarantee. It is this scheme, not a second one. A home outside the capital and the named major regional centres uses the lower cap.",
            link: { label: "What counts as genuine savings", to: "genuine-savings-and-gifts" },
            caps: {
              caption: "Price caps",
              columns: ["Where", "Capital and major regional centres", "Rest of state"],
              rows: [
                ["New South Wales", "$1,500,000 — Sydney, Newcastle, Lake Macquarie, Illawarra", "$800,000"],
                ["Victoria", "$950,000 — Melbourne and Geelong", "$650,000"],
                ["Queensland", "$1,000,000 — Brisbane, Gold Coast, Sunshine Coast", "$700,000"],
                ["Western Australia", "$850,000 — Perth", "$600,000"],
                ["South Australia", "$900,000 — Adelaide", "$500,000"],
                ["Tasmania", "$700,000 — Hobart", "$550,000"],
                ["ACT", "$1,000,000 everywhere", "$1,000,000"],
                ["Northern Territory", "$750,000 — Darwin", "$600,000"],
              ],
            },
            example:
              "A couple in Parramatta finds an apartment for $900,000. Sydney’s cap is $1,500,000, so the price fits. A 5% deposit is $45,000 and the loan is $855,000, with no LMI. They still need the lender to agree they can repay $855,000, and stamp duty and other costs sit on top of the $45,000. The same $900,000 price in a NSW town outside the major centres would not qualify, because that cap is $800,000.",
            useful:
              "Use it when you can service a loan of up to 95% of the price, but you do not have a 20% deposit, and the price is under the cap. It does not help if the lender will not approve the repayments, or if the price is over the cap. It is not a cash grant, and it does not remove stamp duty. A single parent who only has 2% should use the Family Home Guarantee instead.",
          },
          {
            title: "Family Home Guarantee",
            body: "The 2% stream, for a single parent or a single legal guardian who has at least one dependant. You do not have to be a first home buyer, but you cannot own a home now, and you cannot apply with a spouse or de facto partner. The price caps are the same as the 5% stream. The lender guarantees the loan up to 98% of the price and does not charge LMI. Income no longer restricts access, and places are not capped.",
            example:
              "A single parent in Melbourne, with one child under 18, buys a townhouse for $700,000. Melbourne’s cap is $950,000. A 2% deposit is $14,000. The loan is $686,000, which is 98%, with no LMI. If they still owned a half share of a previous home, they could not use this scheme until that interest was gone.",
            useful:
              "This is for a parent buying on one income, where a 5% or 20% deposit is unrealistic. It does not help a couple, even if one partner has a child from before, and it does not help if the lender’s assessment of that one income cannot cover the repayment.",
          },
          {
            title: "Help to Buy",
            chart: "help",
            body: "Help to Buy is shared equity, run by Housing Australia. It is not the 5% Deposit Scheme, and a purchase uses one or the other, not both. The government can contribute up to 40% of a new home or up to 30% of an existing home. You put in at least 2% and borrow the rest from a participating lender. There is no rent and no interest on the government’s share. When you sell, refinance out, or buy the share back, you repay the same percentage of the value at that time, which can be more or less than the dollars the government put in. All applicants must be Australian citizens aged 18 or over, and you must live in the home. Places are limited.",
            caps: {
              caption: "Price and income caps. Income is last year’s taxable income, and it is the same in every state.",
              columns: ["Where", "Capital and major regional centres", "Rest of state", "Single income", "Joint or single parent"],
              rows: [
                ["New South Wales", "$1,300,000 — Sydney and major regional centres", "$800,000", "$103,000", "$165,000"],
                ["Victoria", "$950,000 — Melbourne and Geelong", "$650,000", "$103,000", "$165,000"],
                ["Queensland", "$1,000,000 — Brisbane, Gold Coast, Sunshine Coast", "$700,000", "$103,000", "$165,000"],
                ["Western Australia", "$850,000 — Perth", "$600,000", "$103,000", "$165,000"],
                ["South Australia", "$900,000 — Adelaide", "$500,000", "$103,000", "$165,000"],
                ["Tasmania", "$700,000 — Hobart", "$550,000", "$103,000", "$165,000"],
                ["ACT", "$1,000,000 everywhere", "$1,000,000", "$103,000", "$165,000"],
                ["Northern Territory", "$600,000 everywhere", "$600,000", "$103,000", "$165,000"],
              ],
            },
            example:
              "A single buyer in Brisbane has a taxable income of $95,000, under the $103,000 limit, and buys a new apartment for $800,000. That is under Brisbane’s $1,000,000 Help to Buy cap. They pay a 2% deposit, $16,000. The government takes a 40% share of a new home, $320,000. The loan is about $464,000, so the repayment is far smaller than a 95% loan and LMI does not arise. If they later sell for $900,000, the government is paid 40% of the sale, $360,000, not the original $320,000. A $700,000 home in Darwin can fit the 5% scheme’s $750,000 Darwin cap and still miss Help to Buy, because Help to Buy’s Northern Territory cap is $600,000.",
            useful:
              "This is the scheme to look at when a 95% loan will not pass the bank’s servicing test, but a much smaller loan will, and income is under the cap. It is the wrong scheme if income is over the cap, if anyone on the application is not a citizen, if the home will be an investment, or if you do not want the government sharing in any later rise in value.",
          },
          {
            title: "First Home Super Saver Scheme",
            body: "The First Home Super Saver Scheme is run by the Australian Taxation Office. It is your own money, not a government gift. Voluntary super contributions of up to $15,000 in a financial year, and $50,000 over your lifetime, can be released with associated earnings to buy a first home. Compulsory employer super cannot be released. You ask the Tax Office for a determination, then a release, before you sign the contract. The released amount is added to your taxable income, with a 30% tax offset. It can be used with the 5% Deposit Scheme and with a state grant or duty concession.",
            example:
              "A buyer salary sacrifices $15,000 a year for three years, $45,000 of voluntary contributions, inside the $50,000 lifetime cap. Before signing, they request a determination. The Tax Office releases those contributions plus earnings, and the withdrawal is taxed with the 30% offset. That money can form most of a 5% deposit on a scheme purchase. Money their employer was already obliged to pay into super does not count, and a contribution made after the contract is signed is too late for that purchase.",
            useful:
              "It helps someone with a steady job who is one to five years away from buying and can lock extra savings inside super. It does not help a buyer who needs a deposit this month and has only compulsory super, and it is not a grant you receive on top of your own savings.",
          },
        ],
      },
      {
        label: "State",
        items: [
          {
            title: "First Home Owner Grant",
            body: "Each state and territory pays its own First Home Owner Grant. It is cash, usually at settlement, and it is not the federal 5% scheme. Where a grant is paid, you have to live in the home. An established home usually gets nothing. The ACT has not paid this grant since 2019.",
            caps: {
              caption: "First Home Owner Grant",
              columns: ["State", "Grant", "Price cap", "Eligible home"],
              rows: [
                ["New South Wales", "$10,000", "$600,000 completed, or $750,000 house and land", "New, or substantially renovated"],
                ["Victoria", "$10,000", "$750,000", "New, and never lived in"],
                ["Queensland", "$30,000", "Under $750,000", "New home"],
                ["Western Australia", "$10,000", "$800,000 south of the 26th parallel, $1,000,000 north", "New home"],
                ["South Australia", "$15,000", "No cap", "New home"],
                ["Tasmania", "$20,000", "No cap", "New home"],
                ["Northern Territory", "$50,000", "No cap", "New home, contract by 30 September 2027"],
                ["ACT", "None", "—", "No grant. Duty exemption instead"],
              ],
            },
            example:
              "A first home buyer in Brisbane signs a contract for a new house at $680,000. That is under Queensland’s $750,000 cap, so the $30,000 grant can be paid, and a new home can also be exempt from transfer duty. An established house at the same price in the next street does not get the $30,000. In Canberra there is no cheque either way. The support there is that an eligible first home buyer pays no stamp duty.",
            useful:
              "It helps when you are building, or buying a home that has not been lived in, and the price is under that state’s cap. It does not help an established-home purchase, except where a state has said otherwise, and it does not replace the deposit the lender wants to see.",
          },
          {
            title: "Stamp duty concessions",
            body: "Stamp duty, also called transfer duty, is a state tax on buying the property. A first home buyer concession can wipe it out or taper it. It is separate from the First Home Owner Grant, and in most states it is the valuable part of buying an established home. The funding page estimates this for the state and price you enter. It is a guide, not a duty assessment.",
            caps: {
              caption: "First home buyer duty",
              columns: ["State", "No duty up to", "Concession ends"],
              rows: [
                ["New South Wales", "$800,000, new or established", "$1,000,000"],
                ["New South Wales, vacant land", "$350,000", "$450,000"],
                ["Victoria", "$600,000, new or established", "$750,000"],
                ["Queensland, new home", "Any price", "No phase-out"],
                ["Queensland, established", "$700,000", "$800,000"],
                ["Western Australia", "$600,000, new or established", "$800,000"],
                ["South Australia", "Any price, new home or land", "Established pays full duty"],
                ["Tasmania", "No concession", "Exemption ended 30 June 2026"],
                ["ACT", "Any price", "No income test"],
                ["Northern Territory", "House and land package only", "Until 30 June 2027"],
              ],
            },
            example:
              "A first home buyer in Sydney buys an established apartment for $750,000. Duty is $0, because New South Wales exempts first home buyers up to $800,000. At $900,000 they would pay a reduced amount, and at $1,000,000 or more they would pay full duty. The same buyer in Adelaide, buying an established home, pays full South Australian duty. If they bought a new home in Adelaide instead, the duty concession can apply with no price cap, plus the $15,000 grant.",
            useful:
              "On an established home, this is usually the concession that changes the cash you need at settlement. Check the cap before you offer. A home $10,000 over a phase-out threshold can cost tens of thousands in duty, and a scheme price cap is a different number from the duty cap.",
          },
        ],
      },
    ],
  },
  {
    title: "Lender schemes",
    intro: "These are set by the lender, not by the government. They include lenders mortgage insurance, professional LMI waivers and guarantor programs. Two lenders can treat the same buyer differently, and a policy can change without notice.",
    groups: [
      {
        items: [
      {
        title: "Lenders mortgage insurance",
        body: "Lenders mortgage insurance is usually charged when the loan is more than 80% of the price, unless a scheme or a waiver removes it. It protects the lender if the loan is not repaid. It does not insure you, and it is not part of your deposit. The premium is often added to the loan. The funding page shows a rough guide only.",
      },
      {
        title: "Professional LMI waivers",
        body: "Some lenders waive lenders mortgage insurance for selected professions, or for a higher income, up to their own LVR cap. A waiver is the lender’s policy. It is not the government guarantee. Whether you qualify, and the cap, depends on the lender chosen for the purchase, and it is subject to a credit assessment.",
        caps: {
          caption: "Common professional waivers",
          columns: ["Who", "Usual LVR cap"],
          rows: [
            ["Doctors and dentists", "90%, and some lenders 95%"],
            ["Veterinarians, pharmacists and optometrists", "90%"],
            ["Solicitors and barristers", "90%"],
            ["Accountants", "90%"],
            ["Selected engineers and allied health", "85% or 90%"],
            ["Higher income, no listed profession", "85% or 90%"],
          ],
        },
      },
      {
        title: "Family guarantee (Guarantor)",
        chart: "guarantor",
        body: "A family member, usually a parent, offers a slice of equity in their own home as extra security. They do not hand over the cash, and they do not give you the house. The guarantee is often limited to 20% of the purchase, so you do not need a deposit of your own and lenders mortgage insurance is usually not charged. Some lenders will go to 105% of the price, which can cover stamp duty and other costs. The parent is responsible for the guaranteed amount if the loan is not repaid, and their own borrowing can be affected while it is in place. Many lenders release it once your loan is at or below 80% of the property value.",
      },
      {
        title: "Genuine savings and gifts",
        compare: [
          { label: "Genuine savings", points: ["Money you built up yourself", "Usually held for at least 3 months", "Often at least 5% of the price"] },
          { label: "Gifts", points: ["Money from family", "Usually needs a letter saying it is not repayable", "Often does not count until it has sat in your account"] },
        ],
        body: "On a low deposit, including the 5% scheme, most lenders still want to see genuine savings. These are the sources they most often accept. A gift can make up the rest of the deposit and the costs, but many lenders will not treat it as genuine savings on the day it arrives.",
        caps: {
          caption: "Common genuine savings",
          columns: ["Source", "How lenders usually treat it"],
          rows: [
            ["Savings in your own account", "Held for at least 3 months, with the balance building up"],
            ["Term deposit", "Counts when it is in your name"],
            ["Shares or managed funds", "Held for a set period. Often sold before settlement"],
            ["Equity in a property you own", "Real equity, after the loan on that property"],
            ["First Home Super Saver", "Voluntary super the Tax Office has released"],
            ["Sale of an asset you owned", "A car or shares you already owned, once the money is in your account"],
            ["Rent you have paid", "Some lenders accept a clean rental history instead of savings"],
          ],
        },
      },
        ],
      },
    ],
  },
];

function LvrChart() {
  const columns: {
    title: string;
    note: string;
    parts: { pct: number; name: string; tone: "equity" | "loan" | "lmi" | "scheme" }[];
  }[] = [
    {
      title: "Under 80%",
      note: "No LMI",
      parts: [
        { pct: 20, name: "Your equity", tone: "equity" },
        { pct: 80, name: "Loan", tone: "loan" },
      ],
    },
    {
      title: "Above 80%",
      note: "LMI on the top slice",
      parts: [
        { pct: 5, name: "Your deposit", tone: "equity" },
        { pct: 15, name: "(LMI Charged)", tone: "lmi" },
        { pct: 80, name: "Loan", tone: "loan" },
      ],
    },
    {
      title: "5% scheme",
      note: "Guarantee covers 15%",
      parts: [
        { pct: 5, name: "Your deposit", tone: "equity" },
        { pct: 15, name: "(government secured, no LMI)", tone: "scheme" },
        { pct: 80, name: "Loan", tone: "loan" },
      ],
    },
  ];

  return (
    <figure aria-label="How much of the property is loan, deposit, LMI or a government guarantee">
      <div className="grid grid-cols-3 gap-2 sm:gap-4">
        {columns.map((column) => (
          <div key={column.title} className="min-w-0">
            <p className="text-center font-display text-xs font-extrabold tracking-tight sm:text-sm">{column.title}</p>
            <div className="mt-2 flex h-72 flex-col overflow-hidden rounded-2xl border border-line">
              {column.parts.map((part) => (
                <div
                  key={part.name}
                  style={{ height: `${part.pct}%` }}
                  className={`flex items-center justify-center px-1 text-center font-semibold ${
                    part.tone === "scheme" ? "min-h-14 text-[9px] leading-tight" : "text-[10px] leading-tight sm:text-xs"
                  } ${
                    part.tone === "loan"
                      ? "bg-[#ee3d96] text-white"
                      : part.tone === "lmi" || part.tone === "scheme"
                        ? "bg-[#ff9a2e] text-ink"
                        : "bg-paper text-ink"
                  }`}
                >
                  {part.tone === "lmi"
                    ? "15% (LMI Charged)"
                    : part.tone === "scheme"
                      ? "(government secured, no LMI)"
                      : part.pct >= 15
                        ? `${part.pct}%`
                        : null}
                </div>
              ))}
            </div>
            <ul className="mt-2 space-y-1 text-[11px] leading-snug text-muted sm:text-xs">
              {column.parts.map((part) => (
                <li key={part.name}>
                  {part.pct}% {part.name}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-center text-xs font-semibold text-ink">{column.note}</p>
          </div>
        ))}
      </div>
    </figure>
  );
}

function GuarantorChart() {
  return (
    <figure aria-label="A slice of a parent's home used as security for the buyer's purchase">
      <div className="relative">
        <div
          className="pointer-events-none absolute top-[3.1rem] left-1/2 z-10 flex size-11 -translate-x-1/2 items-center justify-center rounded-full bg-[#ff9a2e] text-xl font-extrabold text-ink shadow-md ring-4 ring-white"
          aria-hidden="true"
        >
          →
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-8">
        <div className="min-w-0">
          <p className="text-center font-display text-xs font-extrabold tracking-tight sm:text-sm">Parent’s home</p>
          <div className="mt-2 flex h-52 flex-col overflow-hidden rounded-2xl border border-line">
            <div className="flex items-center justify-center bg-[#ff9a2e] px-2 text-center text-[10px] font-semibold text-ink sm:text-xs" style={{ height: "20%" }}>
              20%
            </div>
            <div className="flex items-center justify-center bg-paper px-2 text-center text-[10px] font-semibold text-ink sm:text-xs" style={{ height: "80%" }}>
              Equity they keep
            </div>
          </div>
          <ul className="mt-2 space-y-1 text-[11px] leading-snug text-muted sm:text-xs">
            <li>20% offered as the guarantee</li>
            <li>80% equity they keep</li>
          </ul>
        </div>
        <div className="min-w-0">
          <p className="text-center font-display text-xs font-extrabold tracking-tight sm:text-sm">Your purchase</p>
          <div className="mt-2 flex h-52 flex-col overflow-hidden rounded-2xl border border-line">
            <div className="flex items-center justify-center bg-[#ff9a2e] px-2 text-center text-[10px] font-semibold text-ink sm:text-xs" style={{ height: "20%" }}>
              20%
            </div>
            <div className="flex items-center justify-center bg-[#ee3d96] px-2 text-center text-[10px] font-semibold text-white sm:text-xs" style={{ height: "80%" }}>
              Your loan 80%
            </div>
          </div>
          <ul className="mt-2 space-y-1 text-[11px] leading-snug text-muted sm:text-xs">
            <li>20% covered by the parent’s equity</li>
            <li>80% your loan, usually no LMI</li>
            <li>No deposit of your own</li>
          </ul>
        </div>
        </div>
      </div>
      <p className="mt-3 text-center text-xs leading-relaxed text-muted">
        The coloured 20% is the same security. It stays the parent’s property and stands in for the whole deposit. If they still owe a mortgage on that home, it can affect whether they are eligible to give the guarantee. Some lenders will lend up to 105% of the price, so stamp duty and other costs can be included.
      </p>
    </figure>
  );
}

function HelpToBuyChart() {
  const columns: {
    title: string;
    own: string;
    parts: { pct: number; label: string; tone: "government" | "deposit" | "loan" }[];
  }[] = [
    {
      title: "New home",
      own: "60% (Your loan)",
      parts: [
        { pct: 40, label: "40% (Government owned)", tone: "government" },
        { pct: 2, label: "", tone: "deposit" },
        { pct: 58, label: "60% (Your loan)", tone: "loan" },
      ],
    },
    {
      title: "Existing home",
      own: "70% (Your loan)",
      parts: [
        { pct: 30, label: "30% (Government owned)", tone: "government" },
        { pct: 2, label: "", tone: "deposit" },
        { pct: 68, label: "70% (Your loan)", tone: "loan" },
      ],
    },
  ];

  return (
    <figure aria-label="Government share and your share of a Help to Buy property">
      <div className="grid grid-cols-2 gap-3 sm:gap-8">
        {columns.map((column) => (
          <div key={column.title} className="min-w-0">
            <p className="text-center font-display text-xs font-extrabold tracking-tight sm:text-sm">{column.title}</p>
            <div className="mt-2 flex h-52 flex-col overflow-hidden rounded-2xl border border-line">
              {column.parts.map((part) => (
                <div
                  key={part.tone}
                  style={{ height: `${part.pct}%`, minHeight: part.tone === "deposit" ? "8px" : undefined }}
                  className={`flex items-center justify-center px-2 text-center text-[10px] font-semibold sm:text-xs ${
                    part.tone === "government"
                      ? "bg-[#ff9a2e] text-ink"
                      : part.tone === "loan"
                        ? "bg-[#ee3d96] text-white"
                        : "bg-paper text-ink"
                  }`}
                >
                  {part.label}
                </div>
              ))}
            </div>
            <ul className="mt-2 space-y-1 text-[11px] leading-snug text-muted sm:text-xs">
              <li>{column.parts[0].label}</li>
              <li>{column.parts[2].label}</li>
              <li>Includes a 2% deposit</li>
            </ul>
            <p className="mt-2 text-center text-xs font-semibold text-ink">{column.own}</p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-center text-xs leading-relaxed text-muted">
        Orange is the share the government owns. Pink is your loan and the thin band is your deposit: together, that is the share you own. There is no rent and no interest on their share. If you sell, you repay that same percentage of the value at the time.
      </p>
    </figure>
  );
}

function OffsetChart() {
  const rows: { label: string; amount: string; width: string; saved?: boolean }[] = [
    { label: "No offset", amount: "$620,000 interest", width: "100%" },
    { label: "$20,000 kept in offset", amount: "$519,000 interest", width: "84%" },
    { label: "Interest you do not pay", amount: "$101,000", width: "16%", saved: true },
  ];

  return (
    <figure aria-label="Interest on a loan with and without an offset" className="mb-4">
      <div className="space-y-3">
        {rows.map((row) => (
          <div key={row.label}>
            <div className="mb-1 flex items-baseline justify-between gap-3 text-xs">
              <span className="font-semibold text-ink">{row.label}</span>
              <span className="shrink-0 font-semibold text-ink">{row.amount}</span>
            </div>
            <div className="h-8 overflow-hidden rounded-full bg-paper">
              <div
                style={{ width: row.width }}
                className={`h-full rounded-full ${row.saved ? "bg-[#ff9a2e]" : "bg-[#ee3d96]"}`}
              />
            </div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-center text-xs leading-relaxed text-muted">
        Example only. A $500,000 loan at 6.35% over 30 years, with the repayment left the same and $20,000 kept in the offset the whole way. About $101,000 less interest is charged, and the loan is paid off about 2 years and 8 months sooner.
      </p>
    </figure>
  );
}

function TopicBody({ item, onJump }: { item: Topic; onJump: (id: string) => void }) {
  return (
    <div className="px-5 pb-5">
      {item.chart === "lvr" ? <LvrChart /> : null}
      {item.chart === "guarantor" ? <GuarantorChart /> : null}
      {item.chart === "help" ? <HelpToBuyChart /> : null}
      {item.chart === "offset" ? <OffsetChart /> : null}
      {item.compare ? (
        <div className="grid grid-cols-2 gap-3">
          {item.compare.map((side) => (
            <div key={side.label} className="min-w-0 rounded-2xl bg-paper px-3 py-3 sm:px-4">
              <p className="font-display text-sm font-extrabold tracking-tight">{side.label}</p>
              <ul className="mt-2 space-y-1.5 text-sm leading-snug text-muted">
                {side.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : null}
      {item.body ? (
        <p className={`text-sm leading-relaxed text-muted ${item.compare || item.chart ? "mt-4" : ""}`}>{item.body}</p>
      ) : null}
      {item.caps ? (
        <div className="mt-4 overflow-x-auto">
          <table className={`w-full border-collapse text-left text-sm ${item.caps.columns.length > 4 ? "min-w-[52rem]" : item.caps.columns.length > 3 ? "min-w-[40rem]" : "min-w-[28rem]"}`}>
            <caption className="mb-2 text-left text-sm font-semibold text-ink">{item.caps.caption}</caption>
            <thead>
              <tr className="border-b border-line">
                {item.caps.columns.map((column) => (
                  <th key={column} scope="col" className="px-2 py-2 font-semibold text-ink">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {item.caps.rows.map((row) => (
                <tr key={row[0]} className="border-b border-line">
                  {row.map((cell, index) => (
                    <td key={`${row[0]}-${index}`} className={`px-2 py-2 align-top text-muted ${index === 0 ? "font-medium text-ink" : "tabular-nums"}`}>
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {item.example ? (
        <div className="mt-4 rounded-2xl bg-paper px-4 py-3">
          <p className="text-sm font-semibold text-ink">Example</p>
          <p className="mt-1 text-sm leading-relaxed text-muted">{item.example}</p>
        </div>
      ) : null}
      {item.useful ? (
        <p className="mt-4 text-sm leading-relaxed text-muted">
          <span className="font-semibold text-ink">Where it helps. </span>
          {item.useful}
        </p>
      ) : null}
      {item.link ? (
        <button
          type="button"
          onClick={() => onJump(item.link?.to ?? "")}
          className="mt-4 text-sm font-semibold text-ink underline decoration-[#ee3d96] underline-offset-4"
        >
          {item.link.label}
        </button>
      ) : null}
    </div>
  );
}

function schemeId(title: string) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

function Education() {
  const [active, setActive] = useState("principal-and-interest");

  function jumpTo(id: string, openDetails = true) {
    setActive(id);
    const el = document.getElementById(id);
    if (!el) return;
    if (openDetails && el instanceof HTMLDetailsElement) el.open = true;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }

  return (
    <main className="min-h-screen bg-paper text-ink">

      <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
        <p className="text-sm font-semibold text-muted">First home buyers</p>
        <h1 className="brand-text mt-2 w-fit font-display text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl">
          Education
        </h1>
        <p className="mt-4 max-w-xl text-lg leading-relaxed text-pretty text-muted">
          Three groups: home loan basics, government schemes and grants, and lender schemes. Open a topic for the short explanation.
        </p>

        <div className="mt-10 grid items-start gap-8 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-12">
          <nav aria-label="Topics" className="min-w-0 lg:sticky lg:top-28 lg:max-h-[calc(100vh-8rem)] lg:overflow-y-auto">
            <p className="text-sm font-semibold lg:sr-only">Shortcuts</p>
            <div className="mt-3 flex min-w-0 gap-2 overflow-x-auto pb-1 lg:mt-0 lg:block lg:overflow-visible lg:pb-0">
              {CATEGORIES.map((category) => {
                const categoryId = schemeId(category.title);
                const categoryOn = active === categoryId;
                return (
                  <div key={category.title} className="contents lg:mb-7 lg:block lg:last:mb-0">
                    <button
                      type="button"
                      onClick={() => jumpTo(categoryId, false)}
                      aria-current={categoryOn ? "true" : undefined}
                      className="shrink-0 self-center px-1 text-left font-display text-sm font-extrabold tracking-tight text-ink lg:mb-2 lg:block lg:w-full lg:px-3 lg:text-base"
                    >
                      <span className={categoryOn ? "brand-text" : ""}>{category.title}</span>
                    </button>
                    {category.groups.map((group) => (
                      <div key={group.label ?? category.title} className="contents lg:block">
                        {group.label ? (
                          <p className="shrink-0 self-center px-1 text-xs font-semibold text-muted lg:px-3 lg:pt-1 lg:pb-1">
                            {group.label}
                          </p>
                        ) : null}
                        {group.items.map((item) => {
                          const id = schemeId(item.title);
                          const on = active === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => jumpTo(id)}
                              aria-current={on ? "true" : undefined}
                              className={`shrink-0 rounded-full border px-3 py-2 text-left text-sm lg:block lg:w-full lg:rounded-none lg:border-0 lg:border-l-2 lg:px-3 lg:py-1.5 ${
                                on
                                  ? "border-navy bg-navy font-semibold text-on-navy lg:border-[#ee3d96] lg:bg-transparent lg:text-ink"
                                  : "border-line bg-surface text-muted hover:text-ink lg:border-transparent lg:bg-transparent"
                              }`}
                            >
                              {item.title}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </nav>

          <div className="flex flex-col gap-16">
            {CATEGORIES.map((category) => (
              <section key={category.title} aria-labelledby={schemeId(category.title)}>
                <h2
                  id={schemeId(category.title)}
                  className="scroll-mt-32 font-display text-3xl font-extrabold tracking-tight brand-text sm:text-4xl"
                >
                  {category.title}
                </h2>
                <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">{category.intro}</p>
                <div className="mt-6 flex flex-col gap-8">
                  {category.groups.map((group) => (
                    <div key={group.label ?? category.title}>
                      {group.label ? (
                        <h3 className="mb-3 font-display text-xl font-extrabold tracking-tight text-ink">{group.label}</h3>
                      ) : null}
                      <div className="flex flex-col gap-3">
                        {group.items.map((item) => {
                          const id = schemeId(item.title);
                          return (
                            <details
                              key={id}
                              id={id}
                              className="topic group scroll-mt-32 rounded-card border border-line bg-surface"
                              onToggle={(event) => {
                                if (event.currentTarget.open) setActive(id);
                              }}
                            >
                              <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-3 px-5 py-4 font-display text-lg font-extrabold tracking-tight">
                                <span>{item.title}</span>
                                <ChevronDown
                                  className="size-4 shrink-0 text-muted transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
                                  aria-hidden="true"
                                />
                              </summary>
                              <TopicBody item={item} onJump={jumpTo} />
                            </details>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))}

            <p className="text-xs leading-relaxed text-muted">
              This is general information, not a scheme approval, duty assessment or loan offer. Caps,
              income tests and lender policies change. Eligibility is decided by the scheme, the state
              and the lender.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
