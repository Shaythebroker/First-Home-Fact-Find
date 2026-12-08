import { z } from "zod";

/** Shared browser/server validation; email is collected, not OTP-verified. */
export const bookingContactSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Enter your name.")
      .max(150, "Name must be 150 characters or fewer."),
    email: z.string().trim().max(254).pipe(z.email("Enter a valid email address.")),
  })
  .strict();
