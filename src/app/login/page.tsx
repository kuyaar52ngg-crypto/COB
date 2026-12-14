import { cabinet } from "@/lib/roles";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { Login } from "@/components/account/login";

export const metadata = { title: "Вход | Северный рейс" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; expired?: string }> }) {
  const { next, expired } = await searchParams;
  const target = typeof next === "string" && ["/", "/account", "/products", "/schedule", "/track"].includes(next)
    ? next : "/account";
  const configured = Boolean(process.env.AUTH_SECRET);
  const session = configured && await auth();
  if (session) redirect(cabinet(session.user.role, target));
  return <Login target={target} configured={configured} expired={expired === "1"} />;
}
