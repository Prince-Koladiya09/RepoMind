import { createOrder } from "./routes";
export function receipt(seat: string, price: number) {
  const order = createOrder({ seat, price });
  return "Seat " + order.seat + " — ₹" + order.amount;
}
