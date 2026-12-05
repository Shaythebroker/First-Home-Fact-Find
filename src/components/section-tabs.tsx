import { Link } from "@tanstack/react-router";

export type SectionId = "home" | "borrow" | "funding" | "education" | "resources" | "contact";

export function SectionTabs({ active, capacity }: { active: SectionId; capacity?: number }) {
  return (
    <nav aria-label="Sections" className="border-b border-line bg-paper">
      <div className="mx-auto flex max-w-6xl gap-6 overflow-x-auto px-4 sm:px-6">
        <Tab to="/" active={active === "home"} primary>
          Home
        </Tab>
        <Tab to="/borrow" active={active === "borrow"}>
          Borrowing capacity
        </Tab>
        <Tab
          to="/funding"
          search={capacity !== undefined ? { capacity: Math.round(capacity) } : undefined}
          active={active === "funding"}
        >
          Funding breakdown
        </Tab>
        <Tab to="/education" active={active === "education"}>
          Education
        </Tab>
        <Tab to="/resources" active={active === "resources"}>
          Resources
        </Tab>
        <Tab to="/contact" active={active === "contact"}>
          Contact us
        </Tab>
      </div>
    </nav>
  );
}

function Tab({
  to,
  search,
  active,
  primary = false,
  children,
}: {
  to: "/" | "/borrow" | "/funding" | "/education" | "/resources" | "/contact";
  search?: { capacity: number };
  active: boolean;
  primary?: boolean;
  children: string;
}) {
  return (
    <Link
      to={to}
      search={search}
      aria-current={active ? "page" : undefined}
      className={`section-tab${active ? " section-tab-active" : ""}${primary ? " section-tab-primary" : ""}`}
    >
      {children}
    </Link>
  );
}
