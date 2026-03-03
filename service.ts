import {
  Contact,
  find_matching_contacts,
  get_primary_contact,
  get_linked_contacts,
  create_contact,
  update_to_secondary,
  re_point_secondaries,
} from "./database";

export interface IdentifyRequest {
  email?: string | null;
  phone_number?: string | number | null;
}

export interface IdentifyResponse {
  contact: {
    primary_contatct_id: number;
    emails: string[];
    phone_numbers: string[];
    secondary_contact_ids: number[];
  };
}

export function identify(request: IdentifyRequest): IdentifyResponse {
  const email = request.email || null;
  const phone_number = request.phone_number != null ? String(request.phone_number) : null;

  if (!email && !phone_number) {
    throw new Error("At least one of email or phoneNumber must be provided");
  }

  // Step 1: Find all existing contacts that match email or phone
  const matching_contacts = find_matching_contacts(email, phone_number);

  // Step 2: No matches - create a new primary contact
  if (matching_contacts.length === 0) {
    const new_contact = create_contact(email, phone_number, null, "primary");
    return build_response(new_contact.id);
  }

  // Step 3: Find all unique primary contacts in the matched set
  const primary_contacts_map = new Map<number, Contact>();
  for (const contact of matching_contacts) {
    const primary = get_primary_contact(contact);
    primary_contacts_map.set(primary.id, primary);
  }

  const primary_contacts = Array.from(primary_contacts_map.values()).sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );

  // The oldest primary becomes/stays the primary
  const true_primary = primary_contacts[0];

  // Step 4: If multiple primary contacts found, merge them
  // The newer primary contacts become secondary
  for (let i = 1; i < primary_contacts.length; i++) {
    const older_primary = primary_contacts[i];
    // Re-point all secondaries of this primary to the true primary
    re_point_secondaries(older_primary.id, true_primary.id);
    // Turn this primary into a secondary
    update_to_secondary(older_primary.id, true_primary.id);
  }

  // Step 5: Check if we need to create a new secondary contact
  // Only if the incoming request has new information not already in the linked set
  const all_linked = get_linked_contacts(true_primary.id);

  const existing_emails = new Set(all_linked.map((c) => c.email).filter(Boolean));
  const existing_phones = new Set(all_linked.map((c) => c.phone_number).filter(Boolean));

  const has_new_email = email && !existing_emails.has(email);
  const has_new_phone = phone_number && !existing_phones.has(phone_number);

  // Check if exact combination already exists
  const exact_match = all_linked.some(
    (c) =>
      (email ? c.email === email : c.email === null) &&
      (phone_number ? c.phone_number === phone_number : c.phone_number === null)
  );

  if ((has_new_email || has_new_phone) && !exact_match) {
    create_contact(email, phone_number, true_primary.id, "secondary");
  }

  return build_response(true_primary.id);
}

function build_response(primary_id: number): IdentifyResponse {
  const all_contacts = get_linked_contacts(primary_id);

  const primary = all_contacts.find((c) => c.id === primary_id)!;
  const secondaries = all_contacts.filter((c) => c.id !== primary_id);

  // Collect unique emails - primary's email first
  const emails: string[] = [];
  if (primary.email) emails.push(primary.email);
  for (const c of secondaries) {
    if (c.email && !emails.includes(c.email)) {
      emails.push(c.email);
    }
  }

  // Collect unique phone numbers - primary's phone first
  const phone_numbers: string[] = [];
  if (primary.phone_number) phone_numbers.push(primary.phone_number);
  for (const c of secondaries) {
    if (c.phone_number && !phone_numbers.includes(c.phone_number)) {
      phone_numbers.push(c.phone_number);
    }
  }

  const secondary_contact_ids = secondaries.map((c) => c.id);

  return {
    contact: {
      primary_contatct_id: primary_id,
      emails,
      phone_numbers,
      secondary_contact_ids,
    },
  };
}

