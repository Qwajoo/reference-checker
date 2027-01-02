import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage";
import PricingPage from "./PricingPage";
import ContactPage from "./ContactPage";
import PrivacyPage from "./PrivacyPage";
import TermsPage from "./TermsPage";
import CookiesPage from "./CookiesPage";
import RefundPage from "./RefundPage";
import CitationCheckerPage from "./CitationCheckerPage";
import ApaCitationCheckerPage from "./ApaCitationCheckerPage";
import FakeCitationCheckerPage from "./FakeCitationCheckerPage";
import GlobalReferenceDatabaseCheckerPage from "./GlobalReferenceDatabaseCheckerPage";
import HarvardReferenceCheckerPage from "./HarvardReferenceCheckerPage";

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": HomePage,
  "/pricing/": PricingPage,
  "/contact/": ContactPage,
  "/privacy/": PrivacyPage,
  "/terms/": TermsPage,
  "/cookies/": CookiesPage,
  "/refund/": RefundPage,
  "/citation-checker/": CitationCheckerPage,
  "/apa-citation-checker/": ApaCitationCheckerPage,
  "/fake-citation-checker/": FakeCitationCheckerPage,
  "/global-reference-database-checker/": GlobalReferenceDatabaseCheckerPage,
  "/harvard-reference-checker/": HarvardReferenceCheckerPage,
};

