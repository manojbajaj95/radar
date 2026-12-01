import { personStatusSchema } from "@boldcap/domain/person";
import { identifierOwnerQuery, publicPersonIdentifier } from "./person-identifiers.ts";

export function peopleSearchStatement(query: string, limit: number) {
  const identifier = publicPersonIdentifier(query);
  if (identifier) {
    return { sql: identifierOwnerQuery, params: [identifier.kind, identifier.value] };
  }
  return {
    sql: `
      SELECT id, name, status FROM people
      WHERE instr(lower(name), lower(?)) > 0
      ORDER BY name = ? COLLATE NOCASE DESC, instr(lower(name), lower(?)), name COLLATE NOCASE, id
      LIMIT ?
    `,
    params: [query, query, query, limit],
  };
}

export function readPeopleSearchResult({ id, name, status }: Record<string, unknown>) {
  return { id: String(id), name: String(name), status: personStatusSchema.parse(status) };
}
