import { totalCost, Ticket } from "./pricing";
export function checkout(ticket: Ticket) {
  if (ticket.price < 0) throw Error("Invalid price");
  return { seat: ticket.seat, amount: totalCost(ticket) };
}
export function preview(ticket: Ticket) {
  return totalCost(ticket);
}
