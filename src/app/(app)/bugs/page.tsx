import { redirect } from "next/navigation";
import { Suspense } from "react";
import { BugsExplorer } from "@/components/bugs/bugs-explorer";
import { SimplePageSkeleton } from "@/components/skeleton";
import { getCurrentUser } from "@/lib/auth/runtime";
import { listBugs } from "@/lib/bugs/store";

async function BugsContent() {
  const user = await getCurrentUser();
  // The layout sends signed-out visitors to sign-in, but it renders at the same time as this page, so check here too.
  if (!user) redirect("/login");
  return <BugsExplorer initial={listBugs(user.id)} />;
}

export default function BugsPage() {
  return (
    <Suspense fallback={<SimplePageSkeleton label="Loading saved bugs" rows={5} />}>
      <BugsContent />
    </Suspense>
  );
}

/** Signed-in only: the layout reads the session and may redirect, so this page cannot be validated as instant. See the layout. */
export const instant = false;
