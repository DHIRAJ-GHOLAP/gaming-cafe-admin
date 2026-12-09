/** Find a known customer from a phone number the staff is typing.
 *
 *  A full phone number always wins. With 2 or more digits, a single prefix
 *  match is used, so the name fills before the whole number is typed.
 *  Two or more prefix matches return nothing, so the wrong name is never used.
 */
export function matchCustomerByPhone<T extends { phone: string }>(
  customers: readonly T[],
  input: string
): T | undefined {
  const digits = input.replace(/\D/g, '');
  if (digits.length < 2) return undefined;

  const exact = customers.find((customer) => customer.phone === digits);
  if (exact) return exact;

  const matches = customers.filter((customer) =>
    customer.phone.startsWith(digits)
  );
  return matches.length === 1 ? matches[0] : undefined;
}
