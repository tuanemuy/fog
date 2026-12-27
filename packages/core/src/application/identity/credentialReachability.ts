import type { IdentityGateway, LoginCredentialDto } from "./gateway";

/**
 * The login reachability check: the account's own reverse index must still
 * hold the credential, at the version its mapping row carries. A mapping the
 * index no longer knows is one whose unlink or registration stopped halfway,
 * and it must not log anyone in.
 */
export async function isCredentialReachable(
  gateway: Pick<IdentityGateway, "findCredentialLocator">,
  userId: string,
  resolved: Pick<LoginCredentialDto, "coordinate" | "credentialVersion">,
): Promise<boolean> {
  const locator = await gateway.findCredentialLocator(
    userId,
    resolved.coordinate.credentialId,
  );
  return (
    locator !== null && locator.credentialVersion === resolved.credentialVersion
  );
}
