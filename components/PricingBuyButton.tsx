"use client";

import type { CSSProperties } from "react";
import { useAccount } from "./AccountArea";

/**
 * A pack's buy control. A signed-out visitor first signs in, with this pack's
 * checkout as the sign-in's return address, so the purchase continues on its
 * own once the sign-in lands; a signed-in visitor goes straight to checkout.
 */
export function PricingBuyButton({ tier, name }: { tier: string; name: string }) {
  const account = useAccount();
  const checkout = `/api/pay/checkout?plan=${tier}`;
  const href =
    account.status === "signed-out" && account.signInReady
      ? `/api/auth/google/start?returnTo=${encodeURIComponent(checkout)}`
      : checkout;
  const style: CSSProperties = { justifySelf: "center" };
  return (
    <a className="ss-primary rc-plan-cta" style={style} href={href} data-shipsite-checkout data-product={tier} rel="nofollow">
      {account.status === "signed-out" && account.signInReady ? `Sign in to buy the ${name} pack` : `Buy ${name} pack`}
    </a>
  );
}
