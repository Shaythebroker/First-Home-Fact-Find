import { createServerFn } from "@tanstack/react-start";

export type ConnectorReadiness = { ready: boolean };

/** Connector readiness is unused in this app — always ready, no outbound calls. */
export const getConnectorReadiness = createServerFn({ method: "POST" }).handler(
  async (): Promise<ConnectorReadiness> => ({ ready: true }),
);
