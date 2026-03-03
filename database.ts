import initSqlJs, { Database } from "sql.js";

let db: Database;

export async function initDB(): Promise<Database> {
  const SQL = await initSqlJs();
  db = new SQL.Database();

  db.run(`
    CREATE TABLE IF NOT EXISTS Contact (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      phoneNumber TEXT,
      email TEXT,
      linkedId INTEGER,
      linkPrecedence TEXT NOT NULL CHECK(linkPrecedence IN ('primary', 'secondary')),
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now')),
      deletedAt TEXT,
      FOREIGN KEY (linkedId) REFERENCES Contact(id)
    )
  `);

  return db;
}

export function getDB(): Database {
  return db;
}

export interface Contact {
  id: number;
  phone_number: string | null;
  email: string | null;
  linked_id: number | null;
  link_precedence: "primary" | "secondary";
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

function rows_to_contacts(results: any[]): Contact[] {
  if (results.length === 0) return [];
  return results[0].values.map((row: any[]) => {
    return {
      id: row[0],
      phone_number: row[1],
      email: row[2],
      linked_id: row[3],
      link_precedence: row[4],
      created_at: row[5],
      updated_at: row[6],
      deleted_at: row[7],
    } as Contact;
  });
}

export function find_matching_contacts(
  email: string | null,
  phone_number: string | null
): Contact[] {
  const conditions: string[] = [];
  const params: any[] = [];

  if (email) {
    conditions.push("email = ?");
    params.push(email);
  }
  if (phone_number) {
    conditions.push("phoneNumber = ?");
    params.push(phone_number);
  }

  if (conditions.length === 0) return [];

  const query = `SELECT id, phoneNumber, email, linkedId, linkPrecedence, createdAt, updatedAt, deletedAt
    FROM Contact WHERE deletedAt IS NULL AND (${conditions.join(" OR ")}) ORDER BY createdAt ASC`;

  return rows_to_contacts(db.exec(query, params));
}

export function get_primary_contact(contact: Contact): Contact {
  if (contact.link_precedence === "primary") return contact;

  const results = db.exec(
    `SELECT id, phoneNumber, email, linkedId, linkPrecedence, createdAt, updatedAt, deletedAt
     FROM Contact WHERE id = ? AND deletedAt IS NULL`,
    [contact.linked_id!]
  );

  const contacts = rows_to_contacts(results);
  if (contacts.length === 0) return contact;
  return get_primary_contact(contacts[0]);
}

export function get_linked_contacts(primary_id: number): Contact[] {
  const results = db.exec(
    `SELECT id, phoneNumber, email, linkedId, linkPrecedence, createdAt, updatedAt, deletedAt
     FROM Contact WHERE (id = ? OR linkedId = ?) AND deletedAt IS NULL ORDER BY createdAt ASC`,
    [primary_id, primary_id]
  );
  return rows_to_contacts(results);
}

export function create_contact(
  email: string | null,
  phone_number: string | null,
  linked_id: number | null,
  link_precedence: "primary" | "secondary"
): Contact {
  const now = new Date().toISOString();
  db.run(
    `INSERT INTO Contact (phoneNumber, email, linkedId, linkPrecedence, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)`,
    [phone_number, email, linked_id, link_precedence, now, now]
  );

  const results = db.exec(`SELECT last_insert_rowid() as id`);
  const new_id = results[0].values[0][0] as number;

  return {
    id: new_id,
    phone_number,
    email,
    linked_id,
    link_precedence,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  };
}

export function update_to_secondary(contact_id: number, linked_id: number): void {
  const now = new Date().toISOString();
  db.run(
    `UPDATE Contact SET linkPrecedence = 'secondary', linkedId = ?, updatedAt = ? WHERE id = ?`,
    [linked_id, now, contact_id]
  );
}

export function re_point_secondaries(old_primary_id: number, new_primary_id: number): void {
  const now = new Date().toISOString();
  db.run(
    `UPDATE Contact SET linkedId = ?, updatedAt = ? WHERE linkedId = ?`,
    [new_primary_id, now, old_primary_id]
  );
}

