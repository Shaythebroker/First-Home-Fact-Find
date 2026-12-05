import { createFileRoute } from "@tanstack/react-router";
import { BorrowingCalculator } from "@/components/borrowing-calculator";

export const Route = createFileRoute("/borrow")({
  head: () => ({
    meta: [{ title: "How much can I borrow?" }],
  }),
  component: BorrowingCalculator,
});
