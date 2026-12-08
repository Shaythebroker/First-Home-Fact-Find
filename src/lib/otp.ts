import { createServerFn } from "@tanstack/react-start";

function readField(input: unknown, key: string): string {
  if (!input || typeof input !== "object" || !(key in input)) return "";
  const value = (input as Record<string, unknown>)[key];
  return typeof value === "string" ? value : "";
}

/** Open a short-lived booking challenge cookie before SMS (not a user login). */
export const beginBookingVerification = createServerFn({ method: "POST" }).handler(async () => {
  const { issueBookingChallenge } = await import("./otp.server.ts");
  return issueBookingChallenge();
});

export const sendMobileCode = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => ({ mobile: readField(input, "mobile") }))
  .handler(async ({ data }) => {
    const { sendVerification } = await import("./otp.server.ts");
    return sendVerification(data.mobile);
  });

export const checkMobileCode = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => ({
    mobile: readField(input, "mobile"),
    code: readField(input, "code"),
    answers: input && typeof input === "object" && "answers" in input ? input.answers : undefined,
  }))
  .handler(async ({ data }) => {
    const { checkVerification } = await import("./otp.server.ts");
    return checkVerification(data.mobile, data.code, data.answers);
  });
