import { calculateFunding, schemeCap, type PropertyKind, type Scheme, type StateCode } from "@/lib/funding";
import { suburbOptions, type Locality } from "@/lib/localities";

type Dwelling = "Apartment" | "Townhouse" | "House";

export type ExampleHome = {
  id: string;
  dwelling: string;
  image: string;
  beds: number;
  baths: number;
  cars: number;
  suburb: string;
  state: StateCode;
  postcode: string;
  price: number;
  deposit: number;
  loan: number;
  upfront: number;
  lmi: number;
  schemeApplied: boolean;
  rea: string;
  domain: string;
};

const IMAGE: Record<Dwelling, string> = {
  Apartment: "/homes/apartment.jpg",
  Townhouse: "/homes/townhouse.jpg",
  House: "/homes/house.jpg",
};

/** Highest price this borrowing can support at the scheme loan-to-value ratio. */
export function qualifyingCeiling(capacity: number, scheme: Scheme, state: StateCode): number {
  if (capacity <= 0) return 0;
  const lvr = scheme === "two" ? 0.98 : 0.95;
  let ceiling = Math.floor(capacity / lvr / 5000) * 5000;
  if (scheme !== "none") ceiling = Math.min(ceiling, schemeCap(state));
  return Math.max(0, ceiling);
}

export function exampleHomes(input: {
  locality: Locality;
  budget: number;
  capacity: number;
  scheme: Scheme;
  property: PropertyKind;
}): { homes: ExampleHome[]; ceiling: number; budgetAbove: boolean } {
  const ceiling = qualifyingCeiling(input.capacity, input.scheme, input.locality.state);
  const budget = Math.max(0, Math.round(input.budget));
  const target = budget > 0 ? Math.min(budget, ceiling) : ceiling;
  const suburbs = suburbOptions(input.locality.postcode, input.locality);
  const prices = pricesFor(target, suburbs.length);
  const homes = suburbs.slice(0, prices.length).map((locality, index) => {
    const price = prices[index];
    const kind = dwellingFor(price, index, prices.length);
    const [beds, baths, cars] = rooms(kind, price);
    const funding = calculateFunding({
      capacity: input.capacity,
      price,
      state: locality.state,
      property: input.property,
      scheme: input.scheme,
    });
    return {
      id: `${locality.suburb}-${locality.postcode}-${price}`,
      dwelling: dwellingLabel(kind, input.property),
      image: IMAGE[kind],
      beds,
      baths,
      cars,
      suburb: locality.suburb,
      state: locality.state,
      postcode: locality.postcode,
      price,
      deposit: funding.deposit,
      loan: funding.loan,
      upfront: funding.fundsToComplete,
      lmi: funding.lmi,
      schemeApplied: funding.schemeApplied,
      ...listingLinks({
        dwelling: kind,
        beds,
        suburb: locality.suburb,
        state: locality.state,
        postcode: locality.postcode,
        price,
      }),
    };
  });
  return { homes, ceiling, budgetAbove: budget > ceiling && ceiling > 0 };
}

function listingLinks(home: {
  dwelling: Dwelling;
  beds: number;
  suburb: string;
  state: StateCode;
  postcode: string;
  price: number;
}): { rea: string; domain: string } {
  const reaType = home.dwelling === "Apartment" ? "unit+apartment" : home.dwelling === "Townhouse" ? "townhouse" : "house";
  const beds = home.beds === 1 ? "with-1-bedroom-" : `with-${home.beds}-bedrooms-`;
  const reaPlace = `${plusSlug(home.suburb)},+${home.state.toLowerCase()}+${home.postcode}`;
  const domainType = home.dwelling === "Apartment" ? "apartment" : home.dwelling === "Townhouse" ? "townhouse" : "house";
  const domainPlace = `${hyphenSlug(home.suburb)}-${home.state.toLowerCase()}-${home.postcode}`;
  return {
    rea: `https://www.realestate.com.au/buy/property-${reaType}-${beds}between-0-${home.price}-in-${reaPlace}/list-1`,
    domain: `https://www.domain.com.au/sale/${domainPlace}/${domainType}/?price=0-${home.price}`,
  };
}

/** Live portal searches for a suburb, capped at a price. These are not copied listings. */
export function portalSearches(locality: Locality, maxPrice: number): { rea: string; domain: string } {
  const price = Math.max(0, Math.round(maxPrice));
  const reaPlace = `${plusSlug(locality.suburb)},+${locality.state.toLowerCase()}+${locality.postcode}`;
  const domainPlace = `${hyphenSlug(locality.suburb)}-${locality.state.toLowerCase()}-${locality.postcode}`;
  return {
    rea: `https://www.realestate.com.au/buy/between-0-${price}-in-${reaPlace}/list-1`,
    domain: `https://www.domain.com.au/sale/${domainPlace}/?price=0-${price}`,
  };
}

function plusSlug(value: string): string {
  return value
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "+")
    .replace(/^\+|\+$/g, "");
}

function hyphenSlug(value: string): string {
  return value
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function pricesFor(target: number, available: number): number[] {
  if (target < 100_000 || available <= 0) return [];
  const count = Math.min(3, available);
  const top = Math.round(target / 5000) * 5000;
  if (top < 100_000) return [];
  if (count === 1) return [top];
  const mid = Math.min(top - 10_000, Math.round((target * 0.9) / 5000) * 5000);
  if (count === 2) return [Math.max(100_000, mid), top].filter((price, index, all) => all.indexOf(price) === index);
  const low = Math.min(mid - 10_000, Math.round((target * 0.78) / 5000) * 5000);
  return [low, mid, top].filter((price, index, all) => price >= 100_000 && all.indexOf(price) === index);
}

function dwellingFor(price: number, index: number, count: number): Dwelling {
  if (count === 1) return price < 900_000 ? "Apartment" : "House";
  if (index === count - 1) return "House";
  if (index === 0) return price < 950_000 ? "Apartment" : "Townhouse";
  return price < 750_000 ? "Townhouse" : "House";
}

function rooms(kind: Dwelling, price: number): [number, number, number] {
  if (kind === "Apartment") return price >= 800_000 ? [2, 2, 1] : [2, 1, 1];
  if (kind === "Townhouse") return price >= 900_000 ? [3, 2, 2] : [3, 2, 1];
  if (price >= 1_300_000) return [4, 3, 2];
  if (price >= 850_000) return [4, 2, 2];
  return [3, 2, 1];
}

function dwellingLabel(kind: Dwelling, property: PropertyKind): string {
  if (property === "construction" && kind === "House") return "House and land";
  if (property === "construction") return `Off-the-plan ${kind.toLowerCase()}`;
  if (property === "new") return `New ${kind.toLowerCase()}`;
  return kind;
}
