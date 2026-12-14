import { connect } from "../../../src/db/client";

// Даже при ручном запуске Playwright служебные записи возможны лишь в одноразовой БД.
export function temporaryDb() {
  const url = process.env.DATABASE_URL;
  if (!url || !/^postgresql:\/\/northern:[a-f0-9]{64}@127\.0\.0\.1:\d{4,5}\/test_[a-f0-9]{16}$/.test(url)) {
    throw new Error("Нужна отдельная тестовая PostgreSQL.");
  }
  return connect(url);
}

export async function fillPage(flightId: string) {
  const db = temporaryDb();
  try {
    await db.$client.query(`
      WITH added AS (
        INSERT INTO orders (id, flight_id, number, name, contact_kind, contact, weight_g, volume_cm3,
          goods_kop, by_weight_kop, by_volume_kop, shipping_kop, total_kop, key, fingerprint, demo)
        SELECT gen_random_uuid(), $1, 'Т-' || i, 'Проверка', 'email', 'test@example.invalid', 1000, 1000,
          0, 10000, 2500, 10000, 10000, gen_random_uuid(), gen_random_uuid(), true
        FROM generate_series(1, 11) i RETURNING id
      ), items AS (
        INSERT INTO order_items (id, order_id, kind, quantity, name, unit, inside, inside_unit, price_kop, weight_g, volume_cm3)
        SELECT gen_random_uuid(), id, 'custom', 1, 'Книги', 'упаковка', 1, 'упаковка', 0, 1000, 1000 FROM added
      ), events AS (
        INSERT INTO status_events (id, order_id, status)
        SELECT gen_random_uuid(), id, 'confirmed' FROM added
      )
      UPDATE flights SET remaining_g = remaining_g - 11000, remaining_cm3 = remaining_cm3 - 11000 WHERE id = $1
    `, [flightId]);
  } finally {
    await db.$client.end();
  }
}

// В общей одноразовой базе тесты могут исчерпать лимит на логин диспетчера.
// Завершаем окно только этого счётчика между сценариями, не трогаем сессии.
export async function resetDispatcherAttempts() {
  const db = temporaryDb();
  try {
    const { createHmac } = await import("node:crypto");
    const key = createHmac("sha256", process.env.AUTH_SECRET!)
      .update(JSON.stringify(["auth-login", process.env.DISPATCHER_LOGIN!.trim().toLowerCase()])).digest("hex");
    await db.$client.query("UPDATE rate_limits SET expires_at = now() WHERE key_hash = $1", [key]);
  } finally {
    await db.$client.end();
  }
}
