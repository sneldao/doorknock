import { signOut } from "@workos-inc/authkit-nextjs";
import { redirect } from "next/navigation";

// signOut clears the session cookie and redirects to WorkOS (throwing a
// NEXT_REDIRECT); if it returns normally, land back on the desk.
export async function GET() {
  await signOut();
  redirect("/");
}
