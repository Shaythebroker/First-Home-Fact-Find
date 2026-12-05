/** Re-export shared isolation helpers used by optional auth / connector code. */
export {
  CrossSiteRequestError,
  assertSameSiteRequest,
} from "@/lib/same-site.server";
