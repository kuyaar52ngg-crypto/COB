import { auth } from "@/auth";
import { Timetable } from "./timetable";
import { Shop } from "./shop";
import { getCatalog } from "@/server/orders";

export async function Store({ page }: { page: "home" | "products" | "schedule" }) {
  let catalog;
  try {
    catalog = await getCatalog();
  } catch {
    catalog = null;
  }
  if (!catalog) return (
    <main className="mx-auto max-w-xl px-5 py-20">
      <h1 className="text-3xl font-extrabold">Северный рейс</h1>
      <p role="alert" className="my-5">Каталог временно недоступен.</p>
      <form><button className="min-h-11 rounded-xl bg-primary px-5 font-bold text-white">Повторить</button></form>
    </main>
  );
  if (page === "schedule") return <Timetable catalog={catalog} />;
  return <Shop catalog={catalog} products={page === "products"} role={(await auth())?.user?.role} />;
}
