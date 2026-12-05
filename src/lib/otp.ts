import { createServerFn } from "@tanstack/react-start";

function readField(input: unknown, key: string): string {
  if (!input || typeof input !== "object" || !(key in input)) return "";
  const value = (input as Record<string, unknown>)[key];
  return typeof value === "string" ? value : "";
}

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
  }))
  .handler(async ({ data }) => {
    const { checkVerification } = await import("./otp.server.ts");
    return checkVerification(data.mobile, data.code);
  });
