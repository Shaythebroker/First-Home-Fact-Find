import { createServerFn } from "@tanstack/react-start";
export const adminRequest = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => data)
  .handler(async ({ data }) => {
    const { handleAdmin } = await import("./api.server");
    const result = await handleAdmin(data);
    return result.ok ? { ok: true as const, json: JSON.stringify(result.data) } : result;
  });
