import type { ButtonVariant } from "@/components/ui/Button";
import {
  ButtonAnchor,
  type ButtonAnchorProps,
} from "@/components/ui/ButtonAnchor";
import { Icon } from "@/components/ui/Icon";
import googleG from "./google-g.png";

/**
 * Google's "G", cut from the button Google distributes, white ground included.
 * A bitmap, because the distributed SVG paints its gradient with a CSS
 * `conic-gradient` inside a `foreignObject`, which not every browser draws.
 */
function GoogleLogo() {
  return (
    <img
      src={googleG}
      alt=""
      width={20}
      height={20}
      className="size-icon-lg shrink-0"
    />
  );
}

/**
 * The button that starts `provider`'s sign-in, linking included: an anchor,
 * because the round trip is a redirect chain the request Worker's bare handler
 * owns — neither a server function nor a route the router serves.
 *
 * Google's has the look Google requires wherever it stands, with its logo
 * before the words; every other provider's has the screen's own `variant`.
 * `busy` puts a spinner where the logo is.
 */
export function ProviderButton({
  provider,
  variant,
  busy = false,
  children,
  ...rest
}: Omit<ButtonAnchorProps, "variant"> &
  Readonly<{
    provider: string;
    variant: Exclude<ButtonVariant, "google">;
    busy?: boolean;
  }>) {
  const google = provider === "google";
  return (
    <ButtonAnchor {...rest} variant={google ? "google" : variant}>
      {busy ? (
        <Icon name="spinner" size="sm" />
      ) : google ? (
        <GoogleLogo />
      ) : null}
      {children}
    </ButtonAnchor>
  );
}
