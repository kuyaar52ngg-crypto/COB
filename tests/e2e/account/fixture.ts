import { initialDirections } from "../../../src/db/directions";
import { cart, customer } from "../../integration/order/fixture";

// Отменённые заявки остаются в истории. Для сценария А нужен отдельный рейс.
export const shipment = { ...cart, directionId: initialDirections.find(d => d.name === "Хонуу")!.id };
export const order = (offer: string) => customer(offer, shipment);
