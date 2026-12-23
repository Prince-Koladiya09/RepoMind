export type Ticket = { seat: string; price: number };
export function bookingFee(price: number) {
  return Math.round(price * 0.05);
}
export function totalCost(ticket: Ticket) {
  return ticket.price + bookingFee(ticket.price);
}
