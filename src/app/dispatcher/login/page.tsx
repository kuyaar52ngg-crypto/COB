import { redirect } from "next/navigation";

export default async function DispatcherLogin({ searchParams }: { searchParams: Promise<{ expired?: string }> }) {
  redirect((await searchParams).expired === "1" ? "/login?expired=1" : "/login");
}
