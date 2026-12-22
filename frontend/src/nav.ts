import { router, type Href } from "expo-router";

/** Go to `href` as the only screen: after logging in or out, the Android back button
 *  must not return to the welcome or login screens (or, logged out, to the account). */
export function resetTo(href: Href) {
  if (router.canDismiss()) router.dismissAll();
  router.replace(href);
}
