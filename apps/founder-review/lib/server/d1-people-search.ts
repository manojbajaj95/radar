import type { D1Database } from "@cloudflare/workers-types";
import { peopleSearchStatement, readPeopleSearchResult } from "@boldcap/ingestion/people-search";

export async function searchD1People(db: D1Database, query: string) {
  const { sql, params } = peopleSearchStatement(query, 20);
  const { results } = await db.prepare(sql).bind(...params).all();
  return results.map(readPeopleSearchResult);
}
