import { checkout as reserve, preview } from "./checkout";
import type { Ticket } from "./pricing";
export function createOrder(ticket: Ticket) {
  return reserve(ticket);
}
export function quote(ticket: Ticket) {
  return { amount: preview(ticket) };
}
