import { test, expect } from "@playwright/test";
import { addDays, weekStart, yakutskDate } from "../../../src/lib/format";
import type { Direction } from "../../../src/lib/contracts";

test("скрытие и возврат направления, гонка недели, фильтры и последняя страница", async ({ request, baseURL }) => {
  const { csrfToken } = await (await request.get("/api/auth/csrf")).json();
  const headers = { origin: baseURL! };
  await request.post("/api/auth/callback/credentials", {
    headers: { ...headers, "X-Auth-Return-Redirect": "1" },
    form: { login: process.env.DISPATCHER_LOGIN!, password: process.env.DISPATCHER_PASSWORD!, csrfToken },
  });
  const routes = "/api/dispatcher/directions";
  const flights = "/api/dispatcher/flights";
  const post = (url: string, data: object) => request.post(url, { headers, data });
  const original: Direction[] = (await (await request.get(routes)).json()).data;
  expect(original.length).toBeGreaterThanOrEqual(34);
  const route = { name: "Пробный посёлок", district: "Учебный район", lat: 65.5, lng: -180 };
  for (const bad of [{ lat: 91 }, { lng: 180.2 }, { lat: "" }, { name: "  " }]) {
    expect((await post(routes, { ...route, ...bad })).status()).toBe(422);
  }
  const { data } = await (await post(routes, route)).json();
  expect(data).toMatchObject({ ...route, active: true });
  expect((await post(routes, { ...route, name: " ПРОБНЫЙ   поселок " })).status()).toBe(409);
  const directionId = data.id;
  const toggle = (active: boolean) => request.patch(routes + "/" + directionId, { headers, data: { active } });
  const monday = addDays(weekStart(yakutskDate(new Date())), 42);
  const create = (date: string, time = "00:00") => post(flights, { directionId, date, time });
  expect((await create("2022-02-29")).status()).toBe(422);
  expect((await create("2022-02-28")).status()).toBe(422);
  expect((await create(monday, "24:00")).status()).toBe(422);
  const sunday = await create(addDays(monday, -1), "18:00");
  expect(sunday.ok()).toBeTruthy();
  expect((await sunday.json()).data.departureAt).toBe(addDays(monday, -1) + "T09:00:00.000Z");
  expect((await create(monday)).ok()).toBeTruthy();
  const race = await Promise.all([create(addDays(monday, 7)), create(addDays(monday, 13))]);
  expect(race.map(response => response.status()).sort()).toEqual([200, 409]);
  expect((await toggle(false)).ok()).toBeTruthy();
  expect((await create(addDays(monday, 21))).status()).toBe(409);
  const browse = async (filters: string) => (await (await request.get(flights + "?" + filters)).json()).data;
  const byId = "directionId=" + directionId;
  expect((await browse(byId)).flights).toHaveLength(3);
  expect((await browse("date=" + monday)).flights[0].active).toBe(false);
  expect((await toggle(true)).ok()).toBeTruthy();
  const matching = (await browse(byId + "&date=" + monday)).flights;
  expect(matching).toMatchObject([{ active: true, remainingG: 4_000_000, remainingCm3: 16_000_000 }]);
  expect((await browse(byId + "&date=" + addDays(monday, 4))).flights).toEqual([]);
  const first = await browse("page=1");
  expect(first.pages).toBeGreaterThan(1);
  expect((await browse("page=" + first.pages)).flights.length).toBeGreaterThan(0);
  expect((await toggle(false)).ok()).toBeTruthy();
});
