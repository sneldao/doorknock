import { getSignInUrl } from "@workos-inc/authkit-nextjs";
import { redirect } from "next/navigation";

// Initiate-login route (also set as the WorkOS Initiate login URI).
export async function GET() {
  const signInUrl = await getSignInUrl();
  redirect(signInUrl);
}
